# DSL Reference

<div class="rack-dsl-version-picker" data-dsl-version-picker data-dsl-version="2.2.0"><span>DSL Schema: <code>v2.2.0</code> (latest)</span></div>

Rack diagrams are authored inside ` ```rack ` fenced blocks in Markdown or passed directly to `renderRack(yamlSource, options)`.

## Schema Versioning (`schemaVersion`)

Rack YAML documents use **Semantic Versioning (SemVer)** via top-level `schemaVersion` (aliases: `schema_version`, `version`). The current canonical schema version is `"2.2.0"`.

```yaml
schemaVersion: "2.2.0"
name: Core Lab 12U (800mm)
model: generic-open-cabinet
uTotal: 12
widthMm: 800
depthMm: 1000
```

- **Graceful Omission Fallback**: When `schemaVersion` is omitted, the parser silently defaults to `"2.2.0"` with **0 errors and 0 warnings**, while applying v2.x standardized physical port dimensions and validation.
- **Short Form Normalization**: `"2.2"` is normalized to `"2.2.0"`, `"2.1"` is normalized to `"2.1.0"`, and `"2.0"` is normalized to `"2.0.0"`.
- **Major Compatibility (`2.x`)**: Major version `2` is dispatched to the v2 parser. Explicit `1.x` documents (`"1.0.0"`, `"1.1.0"`) or other unsupported major versions fail with `UNSUPPORTED_SCHEMA_MAJOR` and a migration hint pointing to `v2.2.0` and the archived [v1.1.0 reference](dsl/v1.1.md).
- **Minor & Patch Compatibility**: Matching and earlier minor versions on the same major (`"2.0.0"`, `"2.1.0"`, `"2.2.0"`) and patch releases (`"2.2.1"`) pass with **0 diagnostics**. Newer minor versions on the same major (such as `"2.3.0"`) emit a non-blocking `NEWER_SCHEMA_MINOR` warning while continuing to render.
- **Strict Format & Bounds**: Values must be `major.minor` or `major.minor.patch` non-negative integers (`<= 32` characters, no `v` prefix, no control characters).

| Code | Severity | Meaning |
| :--- | :--- | :--- |
| `INVALID_SCHEMA_VERSION` | `error` | Malformed non-SemVer value (e.g. `"v2"`, `"abc"`, `"2.2.0.1"`, negative numbers, non-string/non-number, or `> 32` chars) |
| `UNSUPPORTED_SCHEMA_MAJOR` | `error` | Breaking major schema version mismatch (e.g. `"1.0.0"`, `"1.1.0"`, or `"3.0.0"` when only `2.x` is supported) |
| `NEWER_SCHEMA_MINOR` | `warning` | Same supported major (`2`), but minor exceeds supported minor (`2.2.x`); newer optional features may be ignored |

## Migrating from v1.x to v2.0.0

`v2.0.0` is a breaking major release that establishes real-world mechanical dimensions (`PORT_STANDARDS`) as the single source of truth for all 50 port connectors. Archived `1.x` specs remain available at [DSL Reference (v1.1.0)](dsl/v1.1.md) and [DSL Reference (v1.0.0)](dsl/v1.0.md).

1. **Bump `schemaVersion: "2.0.0"`**: Explicit `schemaVersion: "1.0.0"` and `"1.1.0"` documents are now rejected at parse time with `UNSUPPORTED_SCHEMA_MAJOR`.
2. **Replace removed D-series keystones**: `keystone-xlr-3` and `keystone-ethercon` (`26.0 × 31.0 mm` Neutrik D-series) cannot physically fit inside `15 × 22 mm` keystone bays and have been removed. Use `generic-dseries-panel-16` (`d-1`–`d-16`) with `dseries-xlr-3`, `dseries-ethercon`, `dseries-speakon`, `dseries-powercon-20a`, or `dseries-blank` instead.
3. **Check compact 0U PDU heights**: Placing a tall 42U `generic-pdu-0u-24p` (`1485 mm`) into a short 12U rack compresses outlet spacing and triggers `PORT_OVERLAP`. Use the new compact `generic-pdu-0u-8p` (`460 mm`, 8 outlets) for 12U racks, or mount `generic-pdu-0u-24p` in a 36U/42U cabinet.
4. **Review custom port coordinates & rotation**: All 50 connectors now validate against their real-world `PORT_STANDARDS` envelope (`PORT_OVERLAP` / `PORT_OUT_OF_BOUNDS`). Add `rotationDeg: 90` (or `180` / `270`) where receptacles mount rotated (e.g. `keystone-hdmi`, narrow vertical PCIe brackets, or 0U PDU strips).
5. **TypeScript API (`@rack-design/core`)**: `portHitBox()` has been removed; call `getPortEffectiveDimensions(connector, rotationDeg)` from `@rack-design/core` or `@rack-design/core/port-standards` instead.

## Top-Level Schema

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `schemaVersion` | `string` | No | SemVer DSL schema version (default: `"2.2.0"`; `"2.0.0"` and `"2.1.0"` fully compatible; aliases: `schema_version`, `version`) |
| `name` | `string` | No | Rack title rendered as `<title>` and `aria-label` |
| `model` | `string` | No | Built-in or registered rack model slug (e.g. `generic-42u-solid-rack`, `generic-open-cabinet`) |
| `uTotal` | `number` | Yes* | Total rack units (`1`–`60`; aliases: `u_total`, `units`, `uHeight`, `u_height`). Optional when `model` is set (inherits model default) |
| `widthMm` | `600 \| 800` | Yes | Cabinet width in millimeters |
| `depthMm` | `number` | No | Outer cabinet depth in millimeters (`<= 2500`, default `1000` or model default) |
| `usableDepthMm` | `number` | No | Clear mounting depth in millimeters (`<= depthMm`, default `max(100, depthMm - 150)` or model default) |
| `sideCableClearanceMm` | `number` | No | Symmetric per-side cable clearance in millimeters (`<= 500`); overridden by `leftCableClearanceMm` / `rightCableClearanceMm` |
| `color` | `string` | No | Cabinet frame color override (hex, CSS named color, or CSS variable) |
| `finish` | `RackFinish` | No | Cabinet surface finish (`matte-black`, `powder-coated`, `anodized-silver`, `brushed-aluminum`, `raw-steel`, `white`) |
| `enclosure` | `RackEnclosureSpec` | No | Per-face door/panel overrides (`frontDoor`, `rearDoor`, `leftPanel`, `rightPanel`, `topPanel`) and `cableEntries` |
| `view` | `ViewMode` | No | Default initial view mode (`front`, `rear`, `left`, `right`, `side-by-side`, `4-wide`, `2x2`) |
| `cableLengthUnit` | `"metric" \| "imperial"` | No | Commercial cable length ladder unit (`cable_length_unit`, default `"metric"`) |
| `autoSnapStandardLength` | `boolean` | No | Snap standard-mode cables up to the next commercial ladder length (`auto_snap_standard_length`, default `true`) |
| `serviceLoopPolicy` | `{ factoryMm?, fieldMm? }` | No | Rack-wide default service loop allowance in millimeters (`service_loop_policy`) |
| `devices` | `DevicePlacement[]` | Yes | Front/rear mounted devices (each supports optional `depthMm` `<= 2500`, `power` metadata, `driveBays`, `pcieSlots`, `moduleBays`, `shelf`) |
| `hardware` | `CableManagementItem[]` | No | Brush passthroughs, ducts, PDUs, lacing bars, slack spools, velcro, CMA, lighting |
| `cables` | `CableSpec[]` | No | Typed cable runs between `deviceId:portId` or external off-rack endpoints |

## Rack Models & Enclosure (`model`, `enclosure`)

Built-in generic rack models supply realistic defaults for outer depth, usable mounting depth, side cable clearance, finish, and enclosure panels. Any inline top-level field overrides the model default, and `enclosure` merges per face.

| Slug | `uHeight` | `widthMm` | `depthMm` | `usableDepthMm` | `sideCableClearanceMm` | `finish` | Doors | Side & Top Panels |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| `generic-42u-solid-rack` | `42` | `600` | `1000` | `850` | `58.7` | `matte-black` | `open` | `solid` (no fans) |
| `generic-open-cabinet` | `18` | `600` | `800` | `720` | `58.7` | `matte-black` | `open` | `open` (no fans) |

### Enclosure Panels, Doors, Materials & Fans

Each face in `enclosure` (`frontDoor`, `rearDoor`, `leftPanel`, `rightPanel`, `topPanel`) accepts either a material shorthand string (e.g. `leftPanel: solid`, `frontDoor: mesh`, `rearDoor: none`) or a mapping:

| Field | Type | Description |
| :--- | :--- | :--- |
| `material` | `"open" \| "solid" \| "mesh" \| "perforated" \| "glass" \| "acrylic"` | Panel/door material (`"none"` normalized to `"open"`) |
| `color` | `string` | Optional panel/frame color override |
| `opacity` | `number` | Optional `(0, 1]` opacity override |
| `lockable` | `boolean` | Renders lock handle/keyhole detail on doors |
| `hingeSide` | `"left" \| "right" \| "split"` | Single-leaf or split French-door hinge detail |
| `fans` | `{ count, diameterMm?, placement?, airflow? }` | Fan cutouts (`count: 1..12`, `diameterMm: 20..250`, `placement: top \| bottom \| center \| front \| rear \| distributed`, `airflow: intake \| exhaust`) |
| `label` | `string` | Optional safe tooltip label |

```yaml
schemaVersion: "2.0.0"
name: Enclosed 42U Rack
model: generic-42u-solid-rack
widthMm: 800
view: 2x2
enclosure:
  frontDoor:
    material: mesh
    lockable: true
  rearDoor:
    material: perforated
    hingeSide: split
  leftPanel: solid
  rightPanel: solid
  topPanel:
    material: solid
    fans:
      count: 4
      diameterMm: 120
      airflow: exhaust
```

In the rendered SVG, `enclosure-panels` and `enclosure-doors` sit above all interior device, cable, label, and port hit-target layers so solid/mesh/glass panels and doors realistically occlude interior gear when visible. Toggling **Panels** or **Doors** off in the toolbar reveals the full interior and restores interior port hover targets.

### Cabinet Cable Entries (`enclosure.cableEntries`)

`enclosure.cableEntries` (introduced in `v2.1.0`, max `16` per rack) declares roof, floor, side, or rear cable ingress/egress openings so external trunks route cleanly through physical collars with TIA-569 fill accounting and power/data separation. Enclosed models such as `generic-42u-solid-rack` ship four default separated entries (`entry-top-data`, `entry-top-power`, `entry-bottom-data`, `entry-bottom-power`).

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `id` | `string` | Yes | Unique cabinet entry identifier (referenced by `external.entryId`) |
| `edge` | `"top" \| "bottom" \| "left" \| "right" \| "rear"` | Yes | Cabinet edge where the opening sits |
| `kind` | `"brush" \| "grommet" \| "knockout" \| "conduit"` | No | Collar style (default `"brush"` for top/bottom, `"grommet"` for left/right/rear) |
| `side` | `"left" \| "right"` | No | Side-channel alignment (defaults to data/power side by `purpose`) |
| `face` | `"front" \| "rear" \| "both"` | No | Eligible elevation face (default `"rear"` for `power`, `"both"` otherwise) |
| `uStart` | `number` | No | Optional U anchor (`1..uTotal`) for `left`, `right`, or `rear` entries |
| `widthMm` | `number` | No | Opening width in mm (clamped to side channel width) |
| `areaMm2` | `number` | No | TIA-569 cross-sectional area in mm² for `CHANNEL_OVERFILL` checks (default `2400`) |
| `purpose` | `"any" \| "data" \| "power"` | No | Enforces power vs. data separation (`POWER_DATA_ENTRY_MISMATCH` on conflict) |
| `label` | `string` | No | Optional tooltip label |

```yaml
enclosure:
  cableEntries:
    - id: roof-data-brush
      edge: top
      side: left
      kind: brush
      purpose: data
      areaMm2: 3200
      label: Roof Data Brush Entry
    - id: floor-power-grommet
      edge: bottom
      side: right
      kind: grommet
      purpose: power
      face: rear
      areaMm2: 2400
      label: Floor Power Grommet
```

### Device Depth (`device.depthMm`) & Depth Diagnostics

Every built-in device carries a realistic default `depthMm` (for example, `generic-server-1u`: `710 mm`, `generic-server-2u`: `740 mm`, `generic-server-4u`: `760 mm`, `generic-switch-24p-poe`: `280 mm`, `generic-ups-2u`: `680 mm`), which can be overridden per placement with `depthMm` (`<= 2500`).

| Code | Severity | Meaning |
| :--- | :--- | :--- |
| `UNKNOWN_RACK_MODEL` | `warning` | `rack.model` slug is not registered in `DeviceRegistry` |
| `DEVICE_DEPTH_EXCEEDS_RACK` | `error` | Resolved device `depthMm` exceeds resolved `usableDepthMm` |
| `CABLE_DEPTH_CLEARANCE_EXCEEDED` | `warning` | Device fits physically, but `depthMm + maxBootClearanceMm` for opposite-face cables exceeds `usableDepthMm` |
| `DEVICE_DEPTH_COLLISION` | `error` | Front- and rear-mounted devices sharing a U exceed `usableDepthMm` combined (`frontDepthMm + rearDepthMm > usableDepthMm`) |
| `SHELF_ITEM_DEPTH_EXCEEDS_RACK` | `error` | Shelf item resolved `depthMm` exceeds `usableDepthMm` |
| `INVALID_USABLE_DEPTH` | `error` | Parse error when `usableDepthMm` exceeds outer `depthMm` |

## Built-In Device Slugs

| Slug | U Height | Key Ports |
| :--- | :--- | :--- |
| `generic-switch-24p-poe` | 1U | Front: `eth1`–`eth24`, `sfp1`–`sfp4`, `console`; Rear: `psu1` |
| `generic-switch-48p` | 1U | Front: `eth1`–`eth48`, `sfp1`–`sfp4`; Rear: `psu1`, `psu2` |
| `generic-patch-panel-24p` | 1U | Front: `p1`–`p24`; Rear: `rear-p1`–`rear-p24` |
| `generic-keystone-patch-panel-24` | 1U | 24 dual-face (`face: "both"`) keystone bays `ks-1`–`ks-24` |
| `generic-dseries-panel-16` | 1U | 16 dual-face (`face: "both"`) Neutrik D-series bays `d-1`–`d-16` (`26 × 31 mm`, `27.5 mm` pitch) |
| `ubiquiti-uacc-rack-panel-patch-blank-24` | 1U | Ubiquiti 24-bay blank keystone panel (`ks-1`–`ks-24`, `face: "both"`) |
| `generic-server-1u` | 1U | Front: 10x 2.5" (2x5) NVMe bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic2`, `sfp1`–`sfp2`, `vga-rear`, `usb-rear`, `psu1`–`psu2`, 2x LP PCIe (`slot-1`–`slot-2`) |
| `generic-server-2u` | 2U | Front: 12x 3.5" (3x4) HDD bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic4`, `sfp1`–`sfp2`, `sas1`–`sas2`, `vga-rear`, `usb-rear`, `psu1`–`psu2`, 3x PCIe (`slot-1`–`slot-2` FH, `slot-3` LP) |
| `generic-server-4u` | 4U | Front: 16x 3.5" (4x4) HDD bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic2`, `psu1`–`psu2`, 6x vertical FH PCIe (`slot-1`–`slot-6`) |
| `generic-pdu-1u` | 1U | `out1`–`out8`, `inlet` |
| `generic-kvm-1u` | 1U | `hdmi1`–`hdmi8`, `usb1`–`usb8`, `usb-front`, `vga-console`, `mgmt`, `psu1` |
| `generic-ups-2u` | 2U | `out1`–`out6`, `mgmt`, `usb`, `inlet` |
| `generic-av-video-switcher-2u` | 2U | Rear: `sdi-in-1`–`sdi-in-8`, `sdi-out-1`–`sdi-out-4` (75Ω `12g-sdi`), `hdmi-out-1`–`hdmi-out-2`, `ref-in`, `audio-in-1`–`audio-in-2` (`xlr-3`), `ctrl`, `psu1`–`psu2` |
| `generic-av-video-router-1u` | 1U | Rear: `sdi-in-1`–`sdi-in-12`, `sdi-out-1`–`sdi-out-12` (75Ω `12g-sdi`), `ref-in`, `ctrl`, `serial` (`db9`), `psu1` |
| `generic-av-audio-mixer-3u` | 3U | Rear: `in-1`–`in-16` (`xlr-3` mic, 48V phantom), `out-1`–`out-8` (`xlr-3` line), `aes50-a`–`aes50-b` (`ethercon`), `aux-1`–`aux-2` (`trs`), `aes-ebu-out` (110Ω), `psu1` |
| `generic-av-wireless-rx-1u` | 1U | Rear: `ch-1`–`ch-4` (`xlr-3` balanced), `rf-a`–`rf-b` (50Ω `bnc`), `dante` (`rj45`), `psu1` |
| `generic-av-dmx-node-1u` | 1U | Rear: `dmx-1`–`dmx-4` (`xlr-5` 120Ω DMX universes 1–4), `sacn` (`ethercon` PoE), `pwr-in` (`powercon-20a`) |
| `generic-av-power-conditioner-1u` | 1U | Rear: `out-1`–`out-8` (`nema-5-15` switched/surge), `inlet` (`powercon-20a`), `c14-in` (`c14`) |

## Server Drive Bays (`driveBays`)

Any device or shelf item can declare front or rear HDD/SSD/NVMe drive bays via `driveBays` (or `drive_bays`). `driveBays` accepts either a single mapping or a YAML sequence of up to **8** drive bay arrays (for example, front combo `3.5"`/`2.5"` hot-swap bays paired with rear `m.2` NVMe bays, or asymmetric multi-row chassis). Built-in server slugs (`generic-server-1u`, `generic-server-2u`) include default drive bay arrays that can be overridden per device.

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `formFactor` | `"2.5" \| "3.5" \| "m.2"` | Yes | SFF (`"2.5"`), LFF (`"3.5"`), or M.2 (`"m.2"`) drive bay form factor |
| `acceptedFormFactors` | `("2.5" \| "3.5" \| "m.2")[]` | No | Combo bay allow-list (`accepted_form_factors`), e.g. `["3.5", "2.5"]` accepts both natively without a caddy |
| `hotSwap` | `boolean` | No | Whether bays support hot-swap removal (`hot_swap`; shown in bay tooltips) |
| `count` | `number` | Yes | Total number of bays (`1`–`64`) |
| `rows` | `number` | No | Grid row count (positive integer; `rows * cols >= count`) |
| `cols` | `number` | No | Grid column count (positive integer; `rows * cols >= count`) |
| `orientation` | `"horizontal" \| "vertical"` | No | Caddy orientation (auto-inferred from form factor, count, and U height) |
| `face` | `"front" \| "rear"` | No | Face on which bays are rendered (default: `"front"`) |
| `dxMm` / `dyMm` | `number` | No | Optional explicit array top-left offset in millimeters (`dx_mm`, `dy_mm`) relative to chassis clear area |
| `widthMm` / `heightMm` | `number` | No | Optional explicit array bounding box dimensions in millimeters (`width_mm`, `height_mm`) |
| `media` | `"hdd" \| "ssd" \| "nvme" \| "sas" \| "sata" \| "empty"` | No | Default media type for all bays |
| `supportedInterfaces` | `("sata" \| "sas" \| "nvme")[]` | No | Optional backplane interface allow-list (enables interface validation) |
| `maxSpeedGbps` | `number` | No | Optional backplane max link speed in Gbps |
| `pcieGen` | `number` | No | Optional backplane NVMe PCIe generation (`1`–`7`) |
| `pcieLanes` | `number` | No | Optional backplane NVMe PCIe lane width (`1 \| 2 \| 4 \| 8 \| 16`) |
| `slots` | `DriveBaySlotSpec[]` | No | Per-bay overrides (`bay`, `populated`, `media`, `label`, `capacity`, `drive`, `adapter`) |

### Built-In Generic Storage Drives

Each bay in `driveBays.slots[]` accepts an optional `drive` slug (or inline object `{ formFactor, interface, speedGbps, pcieGen, pcieLanes, adapter }`). When `drive` is omitted, bays fall back gracefully to the simple `media`/`capacity` spec with zero validation errors or warnings.

| Slug | Form Factor | Interface | Rating |
| :--- | :---: | :---: | :--- |
| `generic-hdd-3.5-sata` | `3.5"` | `sata` | 6 Gbps |
| `generic-hdd-3.5-sas` | `3.5"` | `sas` | 12 Gbps |
| `generic-ssd-2.5-sata` | `2.5"` | `sata` | 6 Gbps |
| `generic-ssd-2.5-sas` | `2.5"` | `sas` | 12 Gbps |
| `generic-ssd-2.5-nvme` | `2.5"` | `nvme` | 64 Gbps (PCIe Gen4 x4) |
| `generic-ssd-m2-nvme` | `M.2` | `nvme` | 64 Gbps (PCIe Gen4 x4) |

Mounting a `2.5"` drive in a `3.5"`-only bay requires `adapter: 2.5-to-3.5-caddy`; combo bays with `acceptedFormFactors: ["3.5", "2.5"]` accept both form factors natively.

## PCIe, M.2 & Mini PCIe Expansion Slots & Add-In Cards (`pcieSlots` / `cards`)

Devices can declare rear (or front) PCIe, M.2, or Mini PCIe expansion slots via `pcieSlots` (or inherit built-in server slots) and install add-in cards via `cards`. When `pcieSlots`/`cards` are omitted, rendering falls back cleanly with zero diagnostics.

| `pcieSlots[]` Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `id` | `string` | Yes | Unique slot ID on the device (e.g. `slot-1`, `m2-1`, `mpcie-1`) |
| `formFactor` | `"pcie" \| "m.2" \| "mini-pcie"` | No | Expansion form factor (`form_factor`, default `"pcie"`). M.2 slots use M.2 2280 sizing (`22 × 80 mm`, `24 mm` pitch, single-slot) and Mini PCIe slots use full-height Mini PCIe sizing (`50.8 × 30.0 mm`, `32 mm` pitch, single-slot) with no rear PCIe I/O bracket assumed (supporting front-face / top-PCB connector placement) |
| `height` | `"full-height" \| "low-profile"` | Yes* | Bracket height (`"half-height"` accepted as YAML alias for `"low-profile"`). Required when `formFactor` is `"pcie"` or omitted; optional when `formFactor` is `"m.2"` or `"mini-pcie"` |
| `orientation` | `"horizontal" \| "vertical"` | No | Slot orientation (auto-inferred from chassis height: M.2 renders `80 × 22 mm` horizontal in 1U and `22 × 80 mm` vertical in `>= 2U`; Mini PCIe renders `50.8 × 30.0 mm` horizontal in 1U and `30.0 × 50.8 mm` vertical in `>= 2U` unless overridden) |
| `maxSlotWidth` | `1 \| 2 \| 3 \| 4` | No | Maximum contiguous card width in slots (`20.32 mm` pitch for PCIe; M.2 and Mini PCIe slots are single-slot) |
| `lanes` / `pcieGen` | `number` | No | Electrical lane count (`1..16`) and PCIe generation (`1..7`) |
| `maxPowerWatts` | `number` | No | Slot power delivery budget in Watts |
| `face` | `"front" \| "rear"` | No | Face where slot is rendered (default: `"rear"`) |

`cards[]` entries (and catalog `AddInCardSpec`) also accept optional `formFactor` (`form_factor`: `"pcie" | "m.2" | "mini-pcie"`, default `"pcie"`). When `formFactor` is `"m.2"` or `"mini-pcie"`, both `height` and `slotWidth` are optional; installing a card into a slot with a different `formFactor` emits `PCIE_FORM_FACTOR_INCOMPATIBLE`, and invalid `formFactor` values emit `INVALID_CARD_FORM_FACTOR`. Each card may declare up to `16` ports (`MAX_CARD_PORTS`).

### Built-In Generic Add-In Cards

| Slug | Height | Width | PCIe / Power | Ports |
| :--- | :---: | :---: | :--- | :--- |
| `generic-nic-2x10g-sfp+` | `low-profile` | 1-slot | Gen3 x8, 12W | `sfp1`, `sfp2` (SFP+ 10G) |
| `generic-nic-4x1g-rj45` | `low-profile` | 1-slot | Gen2 x4, 8W | `eth1`–`eth4` (RJ45 1G) |
| `generic-nic-2x25g-sfp28` | `low-profile` | 1-slot | Gen3 x8, 15W | `sfp1`, `sfp2` (SFP28 25G) |
| `generic-hba-2x-minisas` | `low-profile` | 1-slot | Gen3 x8, 14W | `sas1`, `sas2` (Mini-SAS 12G) |
| `generic-gpu-2slot` | `full-height` | 2-slot | Gen4 x16, 300W | `hdmi1`, `hdmi2` (HDMI 48 Gbps) |
| `generic-gpu-3slot` | `full-height` | 3-slot | Gen5 x16, 450W | `hdmi1`, `hdmi2` (HDMI 48 Gbps) |

Installed card ports resolve automatically inside the card bracket and can be cabled via `deviceId:slotId/portId` (e.g. `srv-gpu:slot-3/sfp1`) or unqualified `deviceId:portId` when unambiguous, running through full connector, performance, and adapter validation.

- **Custom faceplate images (`imageHref`, `rearImageHref`)**: Each `cards[]` entry (and catalog `AddInCardSpec`) accepts optional `imageHref` (`image_href`, `image`) and `rearImageHref` (`rear_image_href`, `rearImage`) raster paths (`.png`, `.jpg`, `.jpeg`, `.webp`; `https:` requires `allowHttpsImages`). Per-instance values override catalog defaults. When a validated image matches the rendered face, the renderer clips it to the card bracket bounds, suppresses the generic bracket accent/vent overlay, and draws ports on top.
- **Per-port alignment (`dxMm` / `dyMm`, `nx` / `ny`)**: Card `ports[]` entries accept optional millimeter offsets (`dxMm`, `dyMm`) or normalized `[0..1]` coordinates (`nx`, `ny`) relative to the card bracket so ports align over custom faceplates; omitted coordinates fall back to auto-grid placement.

Example (1U 10x 2.5" NVMe + 2U 12x 3.5" storage):

```yaml
devices:
  - id: srv-app
    name: App Server 01 (1U)
    slug: generic-server-1u
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
    driveBays:
      formFactor: "2.5"
      count: 10
      media: nvme
      slots:
        - bay: 1
          capacity: 3.84TB
        - bay: 9
          populated: false
        - bay: 10
          media: empty
  - id: srv-storage
    name: Storage Node 01 (2U)
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
    driveBays:
      formFactor: "3.5"
      count: 12
      rows: 3
      cols: 4
      media: hdd
```

## Device Power & Thermal Metadata (`power`)

Devices, shelf items, and 0U vertical PDUs can declare optional power, PoE, redundancy, thermal, and UPS/PDU electrical metadata via `power`. Both `camelCase` and `snake_case` field names are accepted. When set, the renderer displays a compact power/thermal summary in hover tooltips on front, rear, and side views.

| Field | YAML Alias | Type | Bounds | Description |
| :--- | :--- | :--- | :---: | :--- |
| `maxPowerWatts` | `max_power_watts` | `number` | `(0, 100000]` | Maximum device power draw or PDU rating in Watts |
| `poeBudgetWatts` | `poe_budget_watts` | `number` | `[0, 100000]` | Total PoE output power budget in Watts (`0` for non-PoE) |
| `psuCount` | `psu_count` | `integer` | `[1, 16]` | Number of power supply units |
| `psuRedundant` | `psu_redundant` | `boolean` | — | Whether power supplies are N+1 / redundant |
| `psuHotSwap` | `psu_hot_swap` | `boolean` | — | Whether power supplies are hot-swappable |
| `heatDissipationBtuHr` | `heat_dissipation_btu_hr` | `number` | `[0, 500000]` | Maximum heat dissipation in BTU/hr |
| `upsBatteryBackup` | `ups_battery_backup` | `boolean` | — | Whether the device provides internal UPS battery backup |
| `upsCapacityVa` | `ups_capacity_va` | `number` | `(0, 500000]` | UPS apparent power capacity in VA |
| `upsBatteryWh` | `ups_battery_wh` | `number` | `(0, 500000]` | UPS battery energy capacity in Watt-hours |
| `upsRuntimeFullLoadMin` | `ups_runtime_full_load_min` | `number` | `(0, 10000]` | Estimated UPS runtime at 100% load in minutes |
| `upsRuntimeHalfLoadMin` | `ups_runtime_half_load_min` | `number` | `(0, 10000]` | Estimated UPS runtime at 50% load in minutes |
| `nominalVoltageV` | `nominal_voltage_v` | `number` | `(0, 1000]` | Nominal AC/DC operating voltage in Volts (e.g. `120`, `208`, `240`) |
| `maxInputAmps` | `max_input_amps` | `number` | `(0, 1000]` | Maximum input current rating in Amperes (e.g. `15`, `20`, `24`, `30`) |

```yaml
devices:
  - id: ups-1
    name: 2U Online UPS (3000 VA)
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
    power:
      maxPowerWatts: 2700
      upsCapacityVa: 3000
      upsBatteryWh: 864
      upsRuntimeFullLoadMin: 11
      upsRuntimeHalfLoadMin: 28
      nominalVoltageV: 120
      maxInputAmps: 30
      upsBatteryBackup: true
      heatDissipationBtuHr: 680
```

Out-of-range numeric values emit `INVALID_POWER_SPEC`; non-mapping `power` blocks or non-boolean flags emit `INVALID_TYPE`.

### Rack Power Rollup (`computeRackPowerSummary`)

Programmatic consumers can call `computeRackPowerSummary(rack, options?)` from `@rack-design/core` to aggregate power, PoE, thermal, and UPS capacity across all rack `devices`, nested `shelfItems`, and `pdu-0u` hardware items (merging catalog defaults with inline overrides).

| `RackPowerSummary` Field | Type | Description |
| :--- | :--- | :--- |
| `totalMaxPowerWatts` | `number` | Sum of `maxPowerWatts` across devices, shelf items, and 0U PDUs |
| `totalPoeBudgetWatts` | `number` | Sum of `poeBudgetWatts` across all sources |
| `totalHeatDissipationBtuHr` | `number` | Sum of `heatDissipationBtuHr` across all sources |
| `totalUpsCapacityVa` | `number` | Sum of `upsCapacityVa` across all sources |
| `totalUpsBatteryWh` | `number` | Sum of `upsBatteryWh` across all sources |
| `hasUpsBackup` | `boolean` | `true` if any source has `upsBatteryBackup: true`, `upsCapacityVa > 0`, or `upsBatteryWh > 0` |
| `deviceCount` | `number` | Number of top-level rack devices evaluated |
| `shelfItemCount` | `number` | Number of shelf items evaluated |
| `zeroUPduCount` | `number` | Number of `pdu-0u` hardware items evaluated |

## Port Performance & Cable Specs

Custom device ports (`devices[].ports[]`), 0U PDU ports (`hardware[].ports[]`), and built-in templates support optional connector, direction, cable-compatibility, performance, and AC outlet metadata fields:

| Field | YAML Alias | Type | Description |
| :--- | :--- | :--- | :--- |
| `connector` | — | `PortConnector` | Physical port connector type (see `PORT_STANDARDS` table below) |
| `rotationDeg` | `rotation_deg` | `0 \| 90 \| 180 \| 270` | Optional clockwise port rotation in degrees (default `0`; swaps effective width/height at `90` / `270`; invalid values emit `INVALID_PORT_ROTATION`) |
| `direction` | — | `"input" \| "output" \| "bidirectional"` | Optional signal or power flow direction (shown in port tooltips; invalid values emit `INVALID_PORT_DIRECTION`) |
| `gender` | — | `"male" \| "female"` | Optional physical connector gender on gendered connectors (`v2.2.0`; overrides smart direction defaults; invalid values emit `INVALID_PORT_GENDER`) |
| `supportedCables` | `supported_cables` | `CableType[]` | Explicit allow-list of compatible cable types for this port |
| `maxSpeedGbps` | `max_speed_gbps` | `number` | Maximum data link speed in Gbps (e.g. `1`, `10`, `25`, `100`, `400`) |
| `maxPowerWatts` | `max_power_watts` | `number` | Maximum electrical power rating in Watts (e.g. `750`, `1800`) |
| `poeWatts` | `poe_watts` | `number` | PoE power budget in Watts (e.g. `30` for PoE+, `90` for PoE++) |
| `maxBandwidthGbps` | `max_bandwidth_gbps` | `number` | Maximum AV signal bandwidth in Gbps (e.g. `18`, `48` for HDMI) |
| `outletBank` | `outlet_bank` | `string` | Optional PDU/UPS outlet bank or breaker group label (`<= 32` chars; invalid values emit `INVALID_OUTLET_BANK`) |
| `switched` | — | `boolean` | Whether the AC outlet is remotely switched |
| `batteryBacked` | `battery_backed` | `boolean` | Whether the AC outlet is backed by UPS battery |
| `surgeProtected` | `surge_protected` | `boolean` | Whether the AC outlet includes surge protection |
| `impedanceOhms` | `impedance_ohms` | `number` | Characteristic port impedance in Ohms (`50`, `75`, `110`, `120`) |
| `sdiStandard` | `sdi_standard` | `"hd-sdi" \| "3g-sdi" \| "6g-sdi" \| "12g-sdi"` | Rated SDI video standard on 75Ω BNC / Micro-BNC / DIN 1.0/2.3 video ports |
| `signalLevel` | `signal_level` | `"mic" \| "line" \| "speaker" \| "aes-ebu" \| "dmx"` | Audio or lighting control signal level |
| `balanced` | — | `boolean` | Whether an audio port is balanced (`true`) or unbalanced (`false`) |
| `phantomPower48v` | `phantom_power_48v` | `boolean` | Whether the mic input supplies +48V phantom power |
| `avProtocol` | `av_protocol` | `"dante" \| "aes67" \| "aes50" \| "ndi" \| "sacn" \| "artnet" \| "sdi" \| "dmx" \| "smpte-2110" \| "madi"` | Networked or broadcast AV protocol carried on the port (10 values) |
| `dmxUniverse` | `dmx_universe` | `integer` | DMX512 universe number (`1`–`65535`) |

### Supported Port Connectors (`connector`)

Rack Design supports **50** physical port connectors across IT, storage, power, and Pro-AV production:

| Group | `PortConnector` Values | Compatible Cable Types |
| :--- | :--- | :--- |
| Copper Ethernet, AV Network & Management | `rj45`, `ethercon`, `console` | `cat6`, `cat6a-utp`, `cat6a-shielded`, `cat6-slim`, `serial-rs232`, `serial-rs422` (`rj45` accepts `serial-rs422`; `ethercon`: Cat6/Cat6A; `console` also accepts `usb`) |
| RS-232 / RS-422 Serial | `db9` | `serial-rs232`, `serial-rs422`, `usb` |
| Optical & High-Speed DAC (1G–400G) | `sfp`, `sfp+`, `sfp28`, `qsfp`, `qsfp+`, `qsfp28`, `qsfp-dd`, `lc`, `sc` | `fiber-om3-om4`, `fiber-os2`, `dac-twinax` (`lc`/`sc`: fiber only; up to `400 Gbps`) |
| RF / Coax / SDI Video | `sma`, `bnc`, `micro-bnc`, `din-1-0-2-3` | `coax` (`bnc`, `micro-bnc`, and `din-1-0-2-3` also accept `sdi-3g`, `sdi-12g`, `sync-coax`) |
| Broadcast Video & Camera Fiber | `displayport`, `smpte-311m`, `opticalcon` | `displayport`, `smpte-fiber` (`opticalcon` also accepts `fiber-om3-om4`, `fiber-os2`) |
| Storage | `sata`, `mini-sas` | `sata-sas` |
| Audio, DMX Lighting, GPI/Tally & USB / HDMI | `hdmi`, `vga`, `usb-a`, `usb-c`, `xlr-3`, `xlr-5`, `trs`, `trs-3-5`, `ts`, `rca`, `speakon`, `db25`, `phoenix` | `hdmi`, `vga`, `usb` (`usb-a`/`usb-c` also accept `serial-rs232`), `audio-xlr` (`xlr-3` and broadcast intercom `xlr-5` with `category: "audio"`), `audio-aes-ebu`, `audio-trs` (`trs`, `trs-3-5`), `audio-unbalanced` (`ts`, `rca`, `trs-3-5`), `audio-speaker`, `audio-snake-db25` (`db25` `category: "audio"`), `gpi-tally-db25` (`db25` `category: "data"`), `audio-install`, `dmx` (`xlr-5` lighting/untyped) |
| AC Power & Locking AV Power | `c8`, `c13`, `c14`, `c19`, `c20`, `nema-5-15`, `nema-5-20`, `nema-l5-30`, `powercon-20a`, `powercon-true1` | `power-ac` |
| DC Power | `usp-rps`, `dc-barrel`, `dc-terminal`, `xlr-4` | `power-dc` (`xlr-4` models 4-pin XLR 12V DC broadcast power) |
| Generic / Custom | `other` | Any cable type |

Cables (`cables[]`) also accept optional per-run performance and AV overrides (`speedGbps`, `powerWatts`, `bandwidthGbps`, `poeWatts`, `impedanceOhms`, `sdiStandard`, `maxDistanceM` and their `snake_case` equivalents).

### Standardized Physical Port Dimensions (`PORT_STANDARDS`)

In `v2.0.0`, all **50** `PortConnector` types share a single real-world mechanical specification (`PORT_STANDARDS` in `packages/core/src/port-standards.ts`, exported to `packages/core/standards/ports.json`). All SVG port shapes, hover hitboxes, and physical overlap/bounds checks derive strictly from these millimeter envelopes (`widthMm × heightMm` in default `0°` horizontal/upright orientation).

| # | `PortConnector` | `widthMm` | `heightMm` | Cutout (mm) | `minPitchXMm` | `minPitchYMm` | `shape` | `allowRotation` | Authoritative Standard |
| :-: | :--- | ---: | ---: | :--- | ---: | ---: | :---: | :---: | :--- |
| 1 | `rj45` | 13.5 | 11.5 | 12.0 × 10.5 | 14.0 | 13.5 | `rect` | `true` | ANSI/TIA-1096-A / IEC 60603-7 (8P8C modular jack) |
| 2 | `console` | 13.5 | 11.5 | 12.0 × 10.5 | 14.0 | 13.5 | `rect` | `true` | ANSI/TIA-1096-A / EIA/TIA-561 (RJ45 serial console) |
| 3 | `sfp` | 14.0 | 9.0 | 14.0 × 9.0 | 14.25 | 11.5 | `rect` | `true` | INF-8074i / SFF-8432 (SFP bezel cage) |
| 4 | `sfp+` | 14.0 | 9.0 | 14.0 × 9.0 | 14.25 | 11.5 | `rect` | `true` | SFF-8432 / SFF-8431 (SFP+ bezel cage) |
| 5 | `sfp28` | 14.0 | 9.0 | 14.0 × 9.0 | 14.25 | 11.5 | `rect` | `true` | SFF-8432 / SFF-8402 (SFP28 bezel cage) |
| 6 | `qsfp` | 18.4 | 8.5 | 18.4 × 8.5 | 19.0 | 11.5 | `rect` | `true` | SFF-8436 / SFF-8661 (QSFP bezel cage) |
| 7 | `qsfp+` | 18.4 | 8.5 | 18.4 × 8.5 | 19.0 | 11.5 | `rect` | `true` | SFF-8436 / SFF-8661 (QSFP+ bezel cage) |
| 8 | `qsfp28` | 18.4 | 8.5 | 18.4 × 8.5 | 19.0 | 11.5 | `rect` | `true` | SFF-8661 / SFF-8665 (QSFP28 bezel cage) |
| 9 | `qsfp-dd` | 18.4 | 9.0 | 18.4 × 9.0 | 19.0 | 12.0 | `rect` | `true` | QSFP-DD MSA Rev 6.3 / SFF-8679 |
| 10 | `lc` | 13.0 | 9.4 | 12.8 × 9.3 | 14.0 | 11.0 | `rect` | `true` | IEC 61754-20 (LC Duplex adapter) |
| 11 | `sc` | 26.0 | 9.4 | 25.8 × 9.3 | 27.0 | 11.0 | `rect` | `true` | IEC 61754-4 (SC Duplex adapter) |
| 12 | `hdmi` | 15.0 | 5.5 | 14.5 × 5.0 | 16.5 | 8.0 | `rect` | `true` | HDMI Spec 2.1 Type-A receptacle |
| 13 | `displayport` | 16.5 | 5.8 | 16.1 × 4.8 | 18.0 | 8.5 | `rect` | `true` | VESA DisplayPort 2.1 standard receptacle |
| 14 | `vga` | 30.8 | 12.55 | 20.5 × 11.4 | 32.0 | 14.5 | `d-sub` | `true` | DIN 41652 / MIL-DTL-24308 DE-15 (HD15) |
| 15 | `usb-a` | 13.1 | 5.7 | 12.5 × 5.1 | 15.0 | 8.0 | `rect` | `true` | USB-IF USB 3.2 Type-A receptacle |
| 16 | `usb-c` | 9.0 | 3.2 | 8.6 × 2.8 | 11.0 | 6.0 | `rect` | `true` | USB-IF USB Type-C Spec 2.3 receptacle |
| 17 | `sata` | 13.5 | 5.5 | 12.2 × 4.5 | 15.0 | 8.0 | `rect` | `true` | Serial ATA Rev 3.5a (eSATA / 7-pin) |
| 18 | `mini-sas` | 13.6 | 10.5 | 13.6 × 10.5 | 15.0 | 12.5 | `rect` | `true` | SFF-8088 / SFF-8644 (External Mini-SAS HD) |
| 19 | `c8` | 20.5 | 12.5 | 18.0 × 10.0 | 22.0 | 14.5 | `rect` | `true` | IEC 60320-1 Sheet C8 (2-pole figure-8 inlet) |
| 20 | `c13` | 27.5 | 19.8 | 24.5 × 17.5 | 30.0 | 22.0 | `rect` | `true` | IEC 60320-1 Sheet C13 (10A/15A snap-in outlet) |
| 21 | `c14` | 27.0 | 19.8 | 24.5 × 17.5 | 29.0 | 22.0 | `rect` | `true` | IEC 60320-1 Sheet C14 (10A/15A snap-in inlet) |
| 22 | `c19` | 33.0 | 25.0 | 30.0 × 22.0 | 35.0 | 27.0 | `rect` | `true` | IEC 60320-1 Sheet C19 (16A/20A snap-in outlet) |
| 23 | `c20` | 33.0 | 24.5 | 30.0 × 22.0 | 35.0 | 26.5 | `rect` | `true` | IEC 60320-1 Sheet C20 (16A/20A snap-in inlet) |
| 24 | `nema-5-15` | 27.5 | 27.5 | 24.4 × 24.4 | 30.0 | 30.0 | `rect` | `true` | ANSI/NEMA WD 6 (15A 125V 5-15R receptacle) |
| 25 | `nema-5-20` | 27.5 | 27.5 | 24.4 × 24.4 | 30.0 | 30.0 | `rect` | `true` | ANSI/NEMA WD 6 (20A 125V 5-20R receptacle) |
| 26 | `nema-l5-30` | 40.0 | 40.0 | Ø38.1 | 42.0 | 42.0 | `circle` | `true` | ANSI/NEMA WD 6 (30A 125V locking L5-30) |
| 27 | `usp-rps` | 24.0 | 12.0 | 21.5 × 10.0 | 26.0 | 14.0 | `rect` | `true` | Ubiquiti SmartPower RPS DC receptacle |
| 28 | `dc-barrel` | 11.0 | 11.0 | Ø8.0 | 13.0 | 13.0 | `circle` | `false` | IEC 60130-10 Type A (5.5×2.1 / 5.5×2.5 mm) |
| 29 | `dc-terminal` | 16.0 | 12.0 | 14.0 × 10.5 | 18.0 | 14.0 | `rect` | `true` | IEC 60947-7-1 (2-pin 5.08 mm screw terminal) |
| 30 | `sma` | 9.5 | 9.5 | Ø6.5 | 11.0 | 11.0 | `circle` | `false` | MIL-STD-348 / IEC 60169-15 (SMA bulkhead jack) |
| 31 | `bnc` | 14.5 | 14.5 | Ø12.8 | 16.0 | 16.0 | `circle` | `false` | IEC 60169-8 / MIL-C-39012 (75Ω/50Ω BNC) |
| 32 | `micro-bnc` | 7.5 | 7.5 | Ø6.4 | 8.5 | 8.5 | `circle` | `false` | Amphenol HD-BNC / Micro-BNC (12G-SDI) |
| 33 | `din-1-0-2-3` | 7.8 | 7.8 | Ø6.5 | 9.0 | 9.0 | `circle` | `false` | DIN 47297 / IEC 61169-29 (DIN 1.0/2.3 coax) |
| 34 | `db9` | 30.8 | 12.55 | 20.5 × 11.4 | 32.0 | 14.5 | `d-sub` | `true` | DIN 41652 / IEC 60807-2 / MIL-DTL-24308 DE-9 |
| 35 | `db25` | 53.05 | 12.55 | 41.3 × 11.4 | 55.0 | 14.5 | `d-sub` | `true` | DIN 41652 / IEC 60807-2 / AES59-2012 DB-25 |
| 36 | `smpte-311m` | 34.0 | 34.0 | Ø22.2 | 36.0 | 36.0 | `flange` | `true` | SMPTE ST 304M / ARIB BTA S-1005B (LEMO 3K.93C) |
| 37 | `opticalcon` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | Neutrik opticalCON D-series (NO2/NO4FDW-A) |
| 38 | `xlr-3` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | IEC 61076-2-103 / AES14 / Neutrik D-series |
| 39 | `xlr-4` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | IEC 61076-2-103 / Neutrik D-series 4-pin |
| 40 | `xlr-5` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | IEC 61076-2-103 / ANSI E1.11 DMX512-A / D-series |
| 41 | `trs` | 15.8 | 15.8 | Ø11.2 | 17.5 | 17.5 | `circle` | `false` | EIA RS-453 / IEC 60603-11 (1/4" / 6.35 mm TRS) |
| 42 | `trs-3-5` | 8.0 | 8.0 | Ø6.0 | 10.0 | 10.0 | `circle` | `false` | IEC 60603-11 (3.5 mm miniature TRS jack) |
| 43 | `ts` | 15.8 | 15.8 | Ø11.2 | 17.5 | 17.5 | `circle` | `false` | EIA RS-453 / IEC 60603-11 (1/4" / 6.35 mm TS) |
| 44 | `rca` | 11.0 | 11.0 | Ø8.5 | 13.0 | 13.0 | `circle` | `false` | IEC 60268-11 / EIAJ RC-5231A (RCA/phono) |
| 45 | `speakon` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | IEC 61984 / Neutrik speakON D-series (NL4MP) |
| 46 | `phoenix` | 15.2 | 9.2 | 13.5 × 8.0 | 16.5 | 11.0 | `rect` | `true` | IEC 61984 / Phoenix Contact 3-pin Euroblock |
| 47 | `ethercon` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | Neutrik etherCON D-series (NE8FDP) |
| 48 | `powercon-20a` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | IEC 61984 / Neutrik powerCON 20A D-series |
| 49 | `powercon-true1` | 26.0 | 31.0 | Ø24.0 | 27.0 | 32.0 | `flange` | `true` | IEC 60320-1 / EN 60320-1 / powerCON TRUE1 |
| 50 | `other` | 10.0 | 8.0 | 9.0 × 7.0 | 11.0 | 9.0 | `rect` | `true` | Generic / vendor-specific fallback receptacle |

#### Port Orientation (`rotationDeg`) & Physical Validation

- **`rotationDeg` (`0 | 90 | 180 | 270`, YAML alias `rotation_deg`)**: Optional clockwise orientation on `devices[].ports[]`, `cards[].ports[]`, `modules[].ports[]`, `shelfItems[].ports[]`, and `hardware[].ports[]`. At `90°` or `270°`, `getPortEffectiveDimensions(connector, rotationDeg)` swaps `widthMm`/`heightMm` and `minPitchXMm`/`minPitchYMm` (used automatically for vertical PCIe brackets, `keystone-hdmi`, and narrow 0U PDU strips). At `180°`, connectors render inverted (e.g. belly-to-belly bottom-row RJ45/SFP jacks). Non-quadrant values fail parsing with `INVALID_PORT_ROTATION`.
- **`PORT_OVERLAP`**: Emitted when two ports on the same device face overlap their `PORT_STANDARDS` physical envelopes (`warning` by default; `error` when port centers coincide within `< 1 mm`).
- **`PORT_OUT_OF_BOUNDS`**: Emitted (`warning`) when a port's physical envelope extends outside its host clear opening (`[15.875, 466.725] mm` for full-width 19" devices), sub-width body, module bay, PCIe bracket, shelf item, or 0U PDU chassis.

#### Port Gender (`gender`) & Smart Default Inference (`v2.2.0`)

Nine panel-mount connectors in `PORT_STANDARDS` exist in distinct **male** (protruding pins / inner shroud) and **female** (hollow recessed sockets + push-release latch tab on XLR / TRUE1) physical variants (`supportsGender: true`). When `gender` (`"male" | "female"`) is omitted, `resolvePortGender(...)` infers the standard-compliant gender from `direction` and signal type:

| `PortConnector` | `defaultGender` | Direction Inference when `gender` is Omitted | Standard Basis |
| :--- | :---: | :--- | :--- |
| `xlr-3` | `female` | `input` → `female`, `output` → `male` | AES14 / Neutrik `NC3FD-L-1` vs `NC3MD-L-1` |
| `xlr-4` | `male` | `input` → `male`, `output` → `female` | Broadcast 12V DC / Neutrik `NC4MD-L-1` vs `NC4FD-L-1` |
| `xlr-5` | `female` | DMX (`lighting`/`dmx`): `output` → `female`, `input` → `male`; Audio/Intercom: `input` → `female`, `output` → `male` | ANSI E1.11 DMX512-A & broadcast intercom |
| `powercon-true1` | `male` | `input` → `male`, `output` → `female` | Neutrik `NAC3MPX` inlet vs `NAC3FPX` outlet |
| `db9` | `male` | None (use explicit `gender: female` for Sony RS-422 / DCE) | DE-9M (DTE RS-232) vs DE-9F (Sony RS-422) |
| `db25` | `female` | None | DB-25F (AES59 / GPI-Tally) vs DB-25M |
| `vga` | `female` | None | DE-15F (GPU/KVM/monitor) vs DE-15M |
| `smpte-311m` | `female` | None | LEMO 3K.93C `EDW` socket (CCU) vs `PBW`/`FXW` plug |
| `sma` | `female` | None | SMA bulkhead jack (female) vs plug / RP-SMA (male) |

Resolved port `<g>` elements emit `data-gender="male" | "female"`, and hover tooltips append `(Female)` / `(Male)` for gendered connectors. Non-gendered connectors (`supportsGender: false`, e.g. `rj45`, `sfp+`, `c13`/`c14`) omit `data-gender` and tooltip parentheticals.

#### Library Export Contract (`@rack-design/core/port-standards` & `ports.json`)

Downstream hardware libraries (such as `rack-design-library`) and custom tooling can consume the exact same physical port specification via TypeScript subpath exports or the deterministic JSON artifact:

- **TypeScript subpath**: `import { PORT_STANDARDS, getPortStandard, getPortEffectiveDimensions, resolvePortGender } from "@rack-design/core/port-standards"` (also re-exported from `@rack-design/core`, alongside `renderStandardPortSvg(options)` for standalone mm-scale SVG connector primitives).
- **Machine-readable JSON**: `packages/core/standards/ports.json` (published via package export `@rack-design/core/standards/ports.json`), containing `{ schemaVersion: "2.2.0", unit: "mm", connectors: { ... } }` generated deterministically during `make build` and parity-tested against `PORT_STANDARDS`.
- **Faceplate decorations around standard ports**: Device chassis frames, vents, silkscreen labels, status LEDs, port-group borders, drive bays, and BYO raster faceplates (`imageHref` / `rearImageHref`) remain fully decoupled and render in layers **underneath** standard port SVG groups (`<g data-port-id="...">`). Transparent port hit targets always match `getPortEffectiveDimensions(connector, rotationDeg)` so decorations stay crisp outside the exact physical port footprint without ever shrinking or rescaling ports.

## Cable Lengths, Service Loops, Slack & External Runs

Cables support explicit or auto-snapped commercial lengths, connector-replacement service loops, slack management hardware, and off-rack external endpoints.

### Cable Length & Slack Fields (`cables[]`)

| Field | YAML Alias | Type | Description |
| :--- | :--- | :--- | :--- |
| `length` | — | `string` | Human-readable length (`"6in"`, `"0.5ft"`, `"3ft"`, `"1.5m"`, `"1500mm"`) normalized to `lengthMm` |
| `lengthMm` | `length_mm` | `number` | Explicit cable length in millimeters (`(0, 2000000]`) |
| `lengthM` | `length_m` | `number` | Explicit cable length in meters (converted to `lengthMm`) |
| `lengthFt` | `length_ft` | `number` | Explicit cable length in feet (`* 304.8` mm) |
| `lengthMode` | `length_mode`, `lengthSpec` | `"standard" \| "custom"` | Commercial ladder snapping (`"standard"`, default for in-cabinet runs) vs exact custom run (`"custom"`, default when either endpoint is external) |
| `termination` | — | `"factory" \| "field"` | Connector termination style (default `"field"` for external runs, `"factory"` for in-cabinet patch cords) |
| `serviceLoopMm` | `service_loop_mm`, `serviceLoop` | `number \| string` | Connector-replacement service loop allowance (`<= 5000 mm`; accepts `"300mm"` / `"1ft"`) |
| `inRackSlackMm` | `in_rack_slack_mm`, `inRackSlack`, `in_rack_slack` | `number \| string` | Explicit in-cabinet service-loop slack for external ingress/egress runs (`[0, 10000]` mm; accepts `"800mm"` / `"3ft"`) |
| `slackHardwareId` | `slack_hardware_id` | `string` | Explicit `slack-spool`, `lacing-bar`, or duct hardware ID for storing excess slack |
| `maxDistanceM` | `max_distance_m` | `number` | Optional per-cable maximum rated distance override in meters |

Specifying more than one length field (`length`, `lengthMm`, `lengthM`, `lengthFt`) on the same cable emits `CONFLICTING_CABLE_LENGTH`.

### Professional Routed & Secured Slack (`v2.1.0`)

- **Trigger rule**:
  - **In-rack `lengthMode: custom`** cables are cut to exact length and emit zero slack loops.
  - **In-rack `lengthMode: standard`** cables (auto-snapped, catalog slugs, or explicit standard lengths) route dressed slack whenever excess length is `>= 250 mm` (or `>= 100 mm` when `slackHardwareId` is explicitly set).
  - **External ingress/egress runs (`external: true`)** never treat their off-rack building length (e.g. `35m`–`75ft`) as in-rack slack; they route in-cabinet slack only when `inRackSlack` / `inRackSlackMm` (or `serviceLoopMm >= 250 mm`) is explicitly declared.
- **Routing methods** (all continuous, cable-colored with halo, zero stacked center badges, and velcro-secured):
  1. **`spool-racetrack`**: Nested stadium wrap bands around a dedicated `slack-spool` (distinct radial lanes per cable, capped at 3 visible turns).
  2. **`vertical-hairpin`**: Continuous U-loop spliced directly into the cable's vertical side-channel polyline (default when `velcro` / `vertical-duct` or `inRackSlack` is present), mirrored on side views.
  3. **`lacing-fold`**: Compact horizontal dressed folds partitioned by category (data/AV left, power right) inside a `lacing-bar`, `finger-duct`, or `d-ring` slot.

### External Off-Rack Endpoints (`from` / `to`)

Either `from` or `to` (never both — otherwise `BOTH_ENDPOINTS_EXTERNAL`) can be an external off-rack endpoint object:

```yaml
cables:
  - id: c-stage-box
    type: cat6a-shielded
    from: mixer-1:aes50-a
    to:
      external: true
      label: Stage Box A
      exit: bottom
      entryId: entry-bottom-data
      directionHint: egress
      connector: ethercon
    length: 45m
    lengthMode: custom
    termination: field
    inRackSlack: 800mm
```

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `external` | `true` | Yes | Marks the endpoint as an off-rack run |
| `label` | `string` | Yes | Destination label rendered on the collision-free external badge (e.g. `"Stage Box A"`, `"PTZ Cam 1"`) |
| `exit` | `"top" \| "bottom" \| "left" \| "right" \| "rear"` | No | Cabinet exit edge (default `"bottom"`) |
| `entryId` | `string` | No | Explicit `enclosure.cableEntries[].id` opening to route through (`entry_id`) |
| `directionHint` | `"ingress" \| "egress"` | No | Optional arrow-direction override (`direction_hint`; inferred automatically from `from` vs `to`) |
| `connector` | `PortConnector` | No | Optional remote connector for compatibility checks |
| `direction` | `"input" \| "output" \| "bidirectional"` | No | Optional remote signal direction for unidirectional checks |

### Standard Commercial Length Ladders

When `lengthMode: standard` and `autoSnapStandardLength: true` (default), cables without an explicit length snap up to the next standard commercial length for `rack.cableLengthUnit` (`"metric"` or `"imperial"`). Standard in-cabinet patch lengths (`STANDARD_IN_CABINET_LENGTHS_M`) are `0.15, 0.3, 0.5, 0.6, 1.0, 1.5, 1.8, 3.0 m`.

| Cable Family | Metric Ladder (mm) | Imperial Ladder (mm) | Default Factory / Field Service Loop |
| :--- | :--- | :--- | :---: |
| Copper Ethernet, Serial & GPI/Tally (`cat6`, `cat6a-*`, `cat6-slim`, `serial-rs232`, `serial-rs422`, `gpi-tally-db25`) | `150, 300, 500, 600, 1000, 1500, 2000, 3000, 5000` | `152, 305, 457, 610, 914, 1524, 2134, 3048, 4572` | `75–100 mm` / `250–300 mm` |
| Fiber (`fiber-om3-om4`, `fiber-os2`, `smpte-fiber`) | `500, 1000, 2000, 3000, 5000, 7000, 10000` | `500, 1000, 2000, 3000, 5000, 7000, 10000` | `150 mm` / `500 mm` |
| DAC & Storage (`dac-twinax`, `sata-sas`) | `500, 1000, 1500, 2000, 3000, 5000` | `500, 1000, 1500, 2000, 3000, 5000` | `75–100 mm` / `200–300 mm` |
| Power (`power-ac`, `power-dc`) | `300, 600, 1000, 1200, 1800, 3000` | `305, 610, 914, 1219, 1829, 3048` | `100 mm` / `300 mm` |
| AV, SDI, Audio, DMX & Coax | `150, 300, 500, 600, 1000, 1800, 3000` | `152, 305, 457, 610, 914, 1829, 3048` | `75–150 mm` / `200–350 mm` |

## Cable Adapters (`fromAdapter` / `toAdapter`)

When bridging a port connector to a different cable type (for example, a `usb-c` port to an `hdmi` cable, or an `sfp+` cage to a Cat6A RJ45 run via a 10GBASE-T transceiver), declare `fromAdapter` / `toAdapter` (or `from_adapter` / `to_adapter`) on the cable.

**Shorthand string form** (`<from>-to-<to>`):

```yaml
cables:
  - id: c-display
    type: hdmi
    from: dock-1:usbc1
    to: kvm-1:hdmi1
    fromAdapter: usb-c-to-hdmi
    label: Dock Display
  - id: c-uplink
    type: cat6a-utp
    from: sw-core:sfp1
    to: patch-1:p1
    fromAdapter: "sfp+-to-rj45"
    label: 10G Copper Uplink
```

**Structured object form** (with optional label and performance limits):

```yaml
cables:
  - id: c-uplink
    type: cat6a-utp
    from: sw-core:sfp1
    to: patch-1:p1
    fromAdapter:
      from: "sfp+"
      to: rj45
      label: 10GBASE-T SFP+ Module
      maxSpeedGbps: 10
```

Common shorthand adapters include `usb-c-to-hdmi`, `usb-a-to-hdmi`, `sfp+-to-rj45`, `sfp-to-rj45`, `c14-to-nema-5-15`, and `hdmi-to-vga`. Adapted cable ends render an inline **ADP** coupler badge near the port and show full adapter details in hover tooltips.

## Cable Catalog & Unidirectional Cables (`slug`, `unidirectional`)

Cables can reference a reusable catalog entry via `slug` (from `BUILTIN_CABLES`, `DeviceRegistry.registerCable()`, or `RenderOptions.resolveCable`) and declare signal directionality via `unidirectional`.

- **Precedence**: inline `CableSpec` fields > resolved `CableCatalogSpec` > `CABLE_DEFAULTS[type]`.
- **Optional `type` with `slug`**: When `slug` is specified on a cable, `type` becomes optional and is inherited from the resolved `CableCatalogSpec`. If `slug` is unknown and `type` is omitted, routing emits an `UNKNOWN_CABLE_SLUG` error and skips the cable; if `type` is explicitly set alongside an unknown `slug`, routing emits an `UNKNOWN_CABLE_SLUG` warning and falls back to `type`.
- **Directional validation (`unidirectional`)**: When `unidirectional: true` is set inline or inherited from the catalog entry, `from` is validated as the source (cannot be `direction: input`), `to` is validated as the sink (cannot be `direction: output`), and asymmetric catalog connectors (`fromConnector` / `toConnector`) are enforced in strict `from` -> `to` order. Ports with `direction: bidirectional` or omitted `direction` remain valid.

### `CableCatalogSpec` Fields

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `slug` | `string` | Yes | Unique kebab-case cable catalog identifier |
| `name` | `string` | Yes | Human-readable cable name shown in tooltips |
| `manufacturer` | `string` | Yes | Manufacturer or `"Generic"` |
| `type` | `CableType` | Yes | Underlying cable type (e.g. `serial-rs232`, `hdmi`) |
| `lengthM` | `number` | Yes | Nominal cable length in meters |
| `fromConnector` | `PortConnector` | Yes | Source-end physical connector |
| `toConnector` | `PortConnector` | Yes | Sink-end physical connector |
| `odMm` | `number` | No | Outer diameter override in millimeters |
| `minBendRadiusMm` | `number` | No | Minimum static bend radius override in millimeters |
| `unidirectional` | `boolean` | No | Whether signal flow is strictly `from` -> `to` |
| `maxSpeedGbps` | `number` | No | Maximum data link speed in Gbps |
| `maxBandwidthGbps` | `number` | No | Maximum AV signal bandwidth in Gbps |

### Built-In Generic Cable Catalog (`BUILTIN_CABLES`)

| Slug | Type | Length | Connectors (`from` -> `to`) | OD / Min Bend | Unidirectional | Rating |
| :--- | :--- | :---: | :--- | :---: | :---: | :--- |
| `generic-usb-c-to-db9-serial-1.8m` | `serial-rs232` | `1.8 m` | `usb-c` -> `db9` | `4.5 mm` / `27 mm` | `false` | RS-232 Serial |
| `generic-usb-c-to-console-serial-1.8m` | `serial-rs232` | `1.8 m` | `usb-c` -> `console` | `4.5 mm` / `27 mm` | `false` | RS-232 Serial |
| `generic-hdmi-aoc-5m` | `hdmi` | `5 m` | `hdmi` -> `hdmi` | `4.5 mm` / `45 mm` | `true` | `48 Gbps` |
| `sdi-12g-0.5m` / `sdi-12g-1m` / `sdi-12g-2m` | `sdi-12g` | `0.5 / 1 / 2 m` | `bnc` -> `bnc` | `7.0 mm` / `70 mm` | `false` | 75Ω `12g-sdi` (12 Gbps, max 80 m) |
| `xlr-3-0.5m` / `xlr-3-1m` / `xlr-3-2m` | `audio-xlr` | `0.5 / 1 / 2 m` | `xlr-3` -> `xlr-3` | `6.0 mm` / `36 mm` | `false` | Balanced Mic/Line |
| `hdmi-2.1-1m` / `hdmi-2.1-2m` | `hdmi` | `1 / 2 m` | `hdmi` -> `hdmi` | `6.5 mm` / `50 mm` | `false` | `48 Gbps` (max 15 m passive) |
| `ethercon-cat6a-1m` / `ethercon-cat6a-2m` | `cat6a-shielded` | `1 / 2 m` | `ethercon` -> `ethercon` | `8.0 mm` / `64 mm` | `false` | `10 Gbps` Shielded (max 100 m) |
| `powercon-1m` | `power-ac` | `1 m` | `powercon-20a` -> `powercon-20a` | `8.0 mm` / `48 mm` | `false` | 20A Locking AC Power |

```yaml
cables:
  - id: c-serial-ups
    slug: generic-usb-c-to-db9-serial-1.8m
    from: admin-hub:usbc1
    to: ups-1:serial-db9
    label: UPS RS-232 Console
  - id: c-hdmi-aoc
    slug: generic-hdmi-aoc-5m
    from: media-src:hdmi-out
    to: kvm-1:hdmi-in
    label: 4K60 HDMI AOC
```

## Compatibility & Performance Diagnostics

The router validates every cable automatically and surfaces diagnostics in both the SVG `diagnostics` layer and the diagnostics panel:

| Code | Severity | Trigger |
| :--- | :--- | :--- |
| `PORT_CABLE_INCOMPATIBLE` | `error` | Cable type, category, or catalog endpoint connectors (`fromConnector`/`toConnector`) do not match the port's connector or `supportedCables` without a valid adapter |
| `ADAPTER_INCOMPATIBLE` | `error` | Adapter `from` does not match the port's connector, or adapter `to` is incompatible with the cable type |
| `UNIDIRECTIONAL_CABLE_REVERSED` | `error` | Unidirectional cable (`unidirectional: true` or unidirectional catalog entry) starts at a `direction: input` port or ends at a `direction: output` port |
| `UNKNOWN_CABLE_SLUG` | `error` / `warning` | `cable.slug` is not found in `resolveCable` or `BUILTIN_CABLES` (`error` and skipped when `type` is omitted; `warning` with fallback to explicit `type` when `type` is set) |
| `CABLE_SPEED_MISMATCH` | `warning` | Cable speed/bandwidth rating is lower than both endpoints, or explicit cable speed exceeds cable/port rating |
| `CABLE_POWER_MISMATCH` | `warning` | Requested `powerWatts` or `poeWatts` exceeds the port or cable rating |
| `ADAPTER_PERFORMANCE_LIMIT` | `warning` | Adapter `maxSpeedGbps`, `maxBandwidthGbps`, or `maxPowerWatts` caps the link below port or cable capability |
| `PCIE_SLOT_UNKNOWN` | `error` | Installed card references a slot ID not defined on the device |
| `INVALID_CARD_FORM_FACTOR` | `error` | `formFactor` on `pcieSlots[]` or `cards[]` is not `"pcie"`, `"m.2"`, or `"mini-pcie"` |
| `PCIE_FORM_FACTOR_INCOMPATIBLE` | `error` | Installed card `formFactor` does not match slot `formFactor` (e.g. `"m.2"` or `"mini-pcie"` card in `"pcie"` slot or vice versa) |
| `PCIE_HEIGHT_INCOMPATIBLE` | `error` | `full-height` PCIe card installed in a `low-profile` PCIe slot (not evaluated for `"m.2"` or `"mini-pcie"`) |
| `PCIE_WIDTH_OVERFLOW` | `error` | Multi-slot card exceeds `maxSlotWidth` or available contiguous slots (including `slotWidth > 1` in a single-slot `"m.2"` or `"mini-pcie"` slot) |
| `PCIE_SLOT_COLLISION` | `error` | Card overlaps one or more slots already occupied by another card |
| `PCIE_PERF_MISMATCH` | `warning` | Card requires more PCIe lanes or a higher PCIe generation than the slot provides |
| `PCIE_POWER_MISMATCH` | `warning` | Card power draw exceeds the slot's `maxPowerWatts` budget |
| `DRIVE_FORM_FACTOR_INCOMPATIBLE` | `error` | 3.5" drive in 2.5" bay, or 2.5" drive in 3.5" bay without `adapter: 2.5-to-3.5-caddy` |
| `DRIVE_INTERFACE_INCOMPATIBLE` | `error` | Drive interface (`sata`, `sas`, `nvme`) not in bay `supportedInterfaces` |
| `DRIVE_SPEED_MISMATCH` | `warning` | Drive speed or PCIe generation/lanes exceeds bay backplane limits |
| `DEVICE_WIDTH_OVERFLOW` | `error` | Sub-width device horizontal span (`xOffsetMm + widthMm`) exceeds the 19" clear opening (`450.85 mm`) |
| `DEVICE_HORIZONTAL_COLLISION` | `error` | Two devices overlap horizontally on the same U and face (including a full-width device or `spansFullWidth: true` mount kit) |
| `DEVICE_UNSUPPORTED_MOUNT` | `warning` | Sub-width device placed directly in a rack U with no `mountKit` |
| `MODULE_BAY_UNKNOWN` | `error` | Installed module references a `bay` ID not defined in `moduleBays` |
| `MODULE_FORM_FACTOR_INCOMPATIBLE` | `error` | Module `formFactor` is not listed in the bay's `acceptedFormFactors` |
| `MODULE_SIZE_OVERFLOW` | `error` | Module `widthMm`/`heightMm` exceeds bay capacity, or `baySpan` exceeds `maxBaySpan` or contiguous bays |
| `MODULE_BAY_COLLISION` | `error` | Two modules occupy the same bay or overlapping bay spans |
| `INVALID_POWER_SPEC` | `error` | Device, shelf item, or 0U PDU `power` numeric field is out of bounds (`maxPowerWatts`, `poeBudgetWatts`, `psuCount`, `heatDissipationBtuHr`, `upsCapacityVa`, `upsBatteryWh`, `upsRuntimeFullLoadMin`, `upsRuntimeHalfLoadMin`, `nominalVoltageV`, `maxInputAmps`) |
| `INVALID_OUTLET_BANK` | `error` | Port `outletBank` label is empty, exceeds `32` characters, or contains unsafe characters |
| `INVALID_HARDWARE_SIZE` | `error` | Hardware `heightMm`, `widthMm`, or `depthMm` is non-positive or exceeds `2500 mm` |
| `MAX_HARDWARE_PORTS_EXCEEDED` | `error` | 0U PDU declares more than `64` inline ports |
| `INVALID_PORT_DIRECTION` | `error` | Port `direction` is not one of `input`, `output`, or `bidirectional` |
| `INVALID_PORT_ROTATION` | `error` | Port `rotationDeg` is not one of `0`, `90`, `180`, or `270` |
| `PORT_OVERLAP` | `warning` / `error` | Two ports on the same device face overlap their `PORT_STANDARDS` physical envelopes (`error` when centers coincide `< 1 mm`, `warning` otherwise) |
| `PORT_OUT_OF_BOUNDS` | `warning` | A port's physical `PORT_STANDARDS` envelope extends outside its host chassis clear opening, sub-width body, module bay, PCIe bracket, shelf item, or 0U PDU body |
| `INVALID_MODULE_BAY_KIND` | `error` | Module bay `bayKind` is not one of `interface`, `psu`, `fan`, or `storage` |
| `INVALID_MODULE_BAY_RANGE` | `error` | Malformed bay range syntax, reversed bounds, both `bay` and `bays` specified, or range combined with `baySpan > 1` |
| `MAX_INSTALLED_MODULES_EXCEEDED` | `error` | Total installed modules (after range expansion) exceeds the per-device cap (`48`) |
| `CONFLICTING_CABLE_LENGTH` | `error` | Multiple length fields (`length`, `lengthMm`, `lengthM`, `lengthFt`) specified on the same cable |
| `BOTH_ENDPOINTS_EXTERNAL` | `error` | Both `from` and `to` endpoints on a cable are marked `external: true` |
| `SDI_STANDARD_MISMATCH` | `warning` | Port `sdiStandard` (`6g-sdi`/`12g-sdi`) exceeds the cable's SDI rating (e.g. `sdi-3g`) |
| `IMPEDANCE_MISMATCH` | `warning` | Cable impedance mismatches port impedance (e.g. 50Ω RF `coax` on 75Ω SDI `bnc`, or non-110Ω cable on AES/EBU) |
| `DMX_MIC_CABLE_MISMATCH` | `warning` | Standard microphone cable (`audio-xlr`) used on a 120Ω DMX512 / lighting or untyped `xlr-5` port (`xlr-5` broadcast intercom ports with `category: "audio"` or `signalLevel: "mic" \| "line"` accept `audio-xlr` cleanly) |
| `SIGNAL_LEVEL_MISMATCH` | `error` | Speaker-level (`speakon` / `audio-speaker`) wired directly to a `mic` or `line` port |
| `BALANCED_UNBALANCED_MISMATCH` | `warning` | Balanced port/cable connected directly to an unbalanced (`ts`/`rca`/`balanced: false`) endpoint without an adapter or DI |
| `PHANTOM_POWER_HAZARD` | `warning` | Port supplying `+48V` phantom power (`phantomPower48v: true`) wired to an unbalanced or AES/EBU digital endpoint |
| `AES50_UNSHIELDED_WARNING` | `warning` | `avProtocol: "aes50"` port wired with unshielded twisted-pair (`cat6`, `cat6a-utp`, `cat6-slim`) instead of shielded Cat6A |
| `CABLE_DISTANCE_EXCEEDED` | `warning` | Explicit cable length exceeds maximum rated distance (e.g. passive HDMI `> 15 m`, `sdi-12g` `> 80 m`, AES50 `> 80 m`, Cat6/6A `> 100 m`, DMX `> 300 m`) |
| `CABLE_LENGTH_TOO_SHORT` | `error` | Explicit cable length is shorter than the computed 3D routed path length |
| `SERVICE_LOOP_INSUFFICIENT` | `warning` | Explicit cable reaches the destination, but total slack is below the required factory/field service loop |
| `EXCESS_SLACK_UNMANAGED` | `warning` | Explicit cable has `> 600 mm` excess slack with no eligible slack manager (`slack-spool`, `lacing-bar`, duct, or D-ring) on that face |
| `SLACK_BEND_RADIUS_VIOLATION` | `warning` | Allocated slack manager width is narrower than `2 × minBendRadiusMm` for the cable |
| `ZIP_TIE_ON_SENSITIVE_CABLE` | `warning` | Sensitive cable (`cat6*`, fiber, DAC, coax, SDI, SMPTE fiber) passes through a `zip-tie` pinched corridor |
| `MISSING_VELCRO_SUPPORT` | `warning` | Explicit excess slack (`> 600 mm`) or `rack.serviceLoopPolicy` is set, but no `velcro`, `lacing-bar`, or `slack-spool` exists on that face |
| `UNKNOWN_CABLE_ENTRY` | `error` | External endpoint `entryId` does not match any declared `enclosure.cableEntries[].id` |
| `POWER_DATA_ENTRY_MISMATCH` | `warning` | Power cable explicitly targets a `purpose: "data"` entry, or a non-power cable targets a `purpose: "power"` entry |
| `ENCLOSURE_ENTRY_BLOCKED` | `warning` | External cable exits through a `"solid"` enclosure panel (`topPanel`, `leftPanel`, `rightPanel`) with no declared `cableEntries` opening on that edge |

## Sub-Width Devices, Mount Kits & Shared-U Placement

Devices narrower than the 19" clear opening (`450.85 mm`) can declare `widthMm`, horizontal positioning (`align: left | center | right` or explicit `xOffsetMm`), and an optional `mountKit`:

```yaml
devices:
  - id: sw-compact
    name: Compact 16P Switch
    slug: generic-switch-16p-compact   # built-in widthMm: 325
    uStart: 6
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear             # shorthand: rack-ears | extended-ear | shelf
  - id: sw-half-l
    name: Half Switch A
    slug: generic-switch-8p-halfwidth  # built-in widthMm: 210
    uStart: 5
    uHeight: 1
    face: front
    align: left
    mountKit:
      style: rack-ears
      earSide: left
      spansFullWidth: false
  - id: sw-half-r
    name: Half Switch B
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: right
    mountKit: rack-ears
```

- **Shared-U placement**: Multiple sub-width devices can share the same U and face when their `[xStart, xEnd]` spans do not overlap, fit within `[0, 450.85]`, and no device in that U has `spansFullWidth: true` (the default for `extended-ear`).
- **Port alignment**: Ports on sub-width devices resolve relative to the chassis's rendered `(bodyXMm, widthMm)` so cable endpoints land accurately on the sub-width faceplate.
- **Graceful progressive fallback**: Omitting `widthMm` and `mountKit` preserves full 19" width behavior identically to earlier versions.

## Rack-Mount Carrier Trays & Modular Keystone Panels (`moduleBays` & `modules`)

Carrier trays and modular keystone patch panels declare up to **48** `moduleBays` per device and populate up to **48** installed `modules[]`, with up to **32** ports per module (`MAX_MODULE_PORTS = 32`). Installed module ports are addressable as `<deviceId>:<bayId>/<portId>` (for example, `kvm-tray:bay-1/hdmi0` or `pp-1:ks-1/front`) and participate in full cable compatibility checks and 2.5D routing.

- **Dual-face module bays (`face: "both"`)**: A module bay can set `face: "front"`, `face: "rear"`, or `face: "both"`. Dual-face bays (such as keystone patch panels) render on both front and rear views and expose both front and rear module ports (for example, `pp-1:ks-1/front` and `pp-1:ks-1/rear`) without requiring a separate brush passthrough.
- **Bay role & hot-swap metadata (`bayKind`, `hotSwappable`)**: Each entry in `moduleBays[]` accepts optional `bayKind` (`bay_kind`: `"interface"` \| `"psu"` \| `"fan"` \| `"storage"`, visual default `"interface"`) and `hotSwappable` (`hot_swappable`: `boolean`) to model rear hot-swap PSU bays, fan trays, storage canisters, or interface line-card slots with role-specific visuals and hover tooltips.
- **Bay range shorthand (`bay` / `bays`)**: Installed module entries accept either a single bay ID (`bay: ks-1`) or an inclusive range string on `bay` or `bays` using full-prefix (`"ks-1..ks-12"`) or short-end (`"ks-1..12"`) syntax, including zero-padded IDs (`"bay-01..bay-04"`). `bay` and `bays` are mutually exclusive on the same entry, and ranges cannot be combined with `baySpan > 1`.
- **Custom faceplate images & port alignment**: Each `modules[]` entry (and catalog `ModuleSpec`) accepts optional `imageHref` (`image_href`, `image`) and `rearImageHref` (`rear_image_href`, `rearImage`) raster paths (per-instance values override catalog defaults; `https:` gated by `allowHttpsImages`). When present for the active face, the clipped image replaces the generic accent stripe and text label while ports render on top using optional per-port `dxMm`/`dyMm` or normalized `nx`/`ny` coordinates (falling back to auto-layout when omitted).

```yaml
devices:
  - id: pp-1
    name: 24-Bay Blank Keystone Patch Panel
    slug: ubiquiti-uacc-rack-panel-patch-blank-24
    uStart: 5
    uHeight: 1
    face: front
    modules:
      - bays: "ks-1..ks-12"
        slug: keystone-cat6-rj45
      - bays: "ks-13..16"
        slug: keystone-blank
  - id: kvm-tray
    name: 1U 4-Bay KVM Carrier Tray
    slug: generic-1u-module-tray-4bay
    uStart: 4
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        slug: generic-mini-kvm
        name: KVM-01
      - bay: bay-2
        slug: generic-mini-compute
        name: Edge-01
cables:
  - id: c-patch-front
    type: cat6
    from: pp-1:ks-1/front
    to: sw-compact:eth1
  - id: c-kvm-net
    type: cat6
    from: kvm-tray:bay-1/eth0
    to: sw-compact:eth2
```

### Built-In Generic Sub-Width, Carrier Tray, Keystone & Datacenter Catalog

| Slug | Kind | Details |
| :--- | :--- | :--- |
| `generic-switch-16p-compact` | Device (1U, `325 mm`) | 16x RJ45 PoE + 2x SFP+ 10G; pairs with `mountKit: extended-ear` |
| `generic-switch-8p-halfwidth` | Device (1U, `210 mm`) | 8x RJ45 1G; two fit side-by-side in 1U with `mountKit: rack-ears` or `shelf` |
| `generic-1u-module-tray-4bay` | Carrier Tray (1U) | 4 bays (`bay-1`..`bay-4`, `108 mm` each), accepts `compact-kvm` and `mini-module` |
| `generic-keystone-patch-panel-24` | Keystone Panel (1U) | 24 dual-face (`face: "both"`) keystone bays (`ks-1`..`ks-24`, `15 × 22 mm` each) |
| `generic-dseries-panel-16` | D-Series Panel (1U) | 16 dual-face (`face: "both"`) Neutrik D-series bays (`d-1`..`d-16`, `26 × 31 mm` each, `27.5 mm` pitch, `formFactor: "d-series"`) |
| `ubiquiti-uacc-rack-panel-patch-blank-24` | Keystone Panel (1U) | Ubiquiti 24-Port Blank Keystone Patch Panel (`ks-1`..`ks-24`, `face: "both"`) |
| `keystone-cat6-rj45` | Module (`15 × 22 mm`) | `formFactor: keystone`; dual-face RJ45 `front` & `rear` (1 Gbps, 90W PoE++) |
| `keystone-cat6a-rj45` | Module (`15 × 22 mm`) | `formFactor: keystone`; dual-face RJ45 `front` & `rear` (10 Gbps, 90W PoE++) |
| `keystone-blank` | Module (`15 × 22 mm`) | `formFactor: keystone`; blank dust cover insert (0 ports) |
| `keystone-bnc-sdi` | Module (`15 × 22 mm`) | `formFactor: keystone`; dual-face 75Ω `12g-sdi` BNC coupler (`front` & `rear`) |
| `keystone-hdmi` | Module (`15 × 22 mm`) | `formFactor: keystone`; dual-face HDMI 2.1 (48 Gbps) pass-through rotated `90°` (`5.5 × 15.0 mm`, `front` & `rear`) |
| `dseries-xlr-3` | Module (`26 × 31 mm`) | `formFactor: d-series`; dual-face balanced 3-pin XLR pass-through (`front` & `rear`) |
| `dseries-ethercon` | Module (`26 × 31 mm`) | `formFactor: d-series`; dual-face shielded Cat6A etherCON (10G, 90W PoE++) pass-through (`front` & `rear`) |
| `dseries-speakon` | Module (`26 × 31 mm`) | `formFactor: d-series`; dual-face Neutrik speakON speaker-level pass-through (`front` & `rear`) |
| `dseries-powercon-20a` | Module (`26 × 31 mm`) | `formFactor: d-series`; dual-face locking 20A AC powerCON pass-through (`front` & `rear`) |
| `dseries-blank` | Module (`26 × 31 mm`) | `formFactor: d-series`; blank D-series dust cover plate (0 ports) |
| `generic-mini-kvm` | Module (`100 mm`) | `formFactor: compact-kvm`; ports `hdmi0`, `usb0` (USB-C), `eth0` (RJ45) |
| `generic-mini-compute` | Module (`100 mm`) | `formFactor: mini-module`; ports `eth0` (2.5G RJ45), `hdmi0`, `usb0` (USB-A) |
| `generic-router-1u` | Device (1U) | 2x WAN SFP+, 8x LAN RJ45, 2x SFP+, console, dual C14 PSUs |
| `generic-jbod-4u` | Device (4U) | 24x 3.5" SAS/SATA drive bays, 4x rear Mini-SAS ports, dual C14 PSUs |
| `generic-ups-4u` | Device (4U) | 8x rear C13 outlets, management RJ45, C20 inlet |

## Rack Shelves & Desktop Devices

Rack shelves model open 19" cantilever, four-post, or sliding shelves with bottom mounting support ears, a solid metal deck (`deckThicknessMm`), and open-air usable headroom above the deck for non-rackmount desktop gear such as mini-PCs and ISP modems.

### Shelf & Shelf Item Fields

- `shelf.mountStyle` — `"cantilever"` (default), `"four-post"`, or `"sliding"`.
- `shelf.supportDirection` — `"below"` (default: bottom rail support ears below/at the shelf base), `"flush"`, or `"above"`.
- `shelf.supportU` — U height of the bottom mount support bracket (default `1`).
- `shelf.deckThicknessMm` — Metal shelf deck thickness subtracted from usable vertical headroom (default `3.0` mm).
- `shelf.usableWidthMm` — Usable interior deck width inside the `450.85 mm` 19" clear opening (default `440` mm).
- `shelf.clearanceU` — Optional total headroom U above the shelf deck (defaults to `uHeight`). When set taller than `uHeight`, reserves those upper U-slots so other rack devices cannot collide into the shelf headroom.
- `shelf.maxLoadKg` — Optional weight rating in kilograms.
- `shelfItems[]` — Desktop devices resting flush on top of the shelf deck (`id`, `slug`, `name`, `manufacturer`, `widthMm`, `heightMm`, `depthMm`, `weightKg`, `align` or `xOffsetMm`, `face`, `imageHref`, `rearImageHref`, `driveBays`, `power`, `ports` — up to **32** ports per shelf item, `MAX_SHELF_ITEM_PORTS = 32`). When `align` and `xOffsetMm` are omitted, items auto-lay out side-by-side. Catalog `ShelfItemCatalogSpec` entries may also provide `manufacturer`, `imageHref`/`rearImageHref`, `driveBays`, and `power`, with per-instance overrides; validated face-matched images render clipped to the item bounds with ports drawn on top at optional `dxMm`/`dyMm` or `nx`/`ny` coordinates (auto-laid out when omitted). Shelf item `driveBays` participate in drive form-factor/interface validation, and shelf item `power` is included in tooltips and `computeRackPowerSummary()`.
- **Cableable Shelf Item Ports** — Ports on shelf items are addressed as `<shelfId>:<itemId>/<portId>` (for example, `shelf-2u:mini-tall/eth0`) and participate in full connector/performance/adapter validation and 2.5D routing.

```yaml
devices:
  - id: shelf-2u
    name: 2U Desktop Shelf
    slug: generic-2u-shelf
    uStart: 5
    uHeight: 2
    face: front
    shelfItems:
      - id: mini-tall
        slug: generic-mini-desktop-tall
        name: Tall Mini Desktop
      - id: modem-1
        slug: generic-isp-modem
        name: ISP Modem
cables:
  - id: c-mini-uplink
    type: cat6a-utp
    from: shelf-2u:mini-tall/eth0
    to: sw-core:eth1
    viaPassthroughId: brush-7
```

### Built-In Rack Shelves & Desktop Items

| Slug | Kind | Dimensions / Details |
| :--- | :--- | :--- |
| `generic-1u-shelf` | Shelf Device (1U) | Cantilever, `below` support, `3 mm` deck (`41.45 mm` usable height), `440 mm` width, `20 kg` max load |
| `generic-2u-shelf` | Shelf Device (2U) | Four-post, `below` support, `3 mm` deck (`85.9 mm` usable height), `440 mm` width, `35 kg` max load |
| `generic-mini-desktop` | Shelf Item | `197 × 36 mm`, `1.2 kg`; front `usbc-front`, rear `eth0` (10G RJ45), `hdmi0`, `usbc0`, `psu0` (C14) |
| `generic-mini-desktop-tall` | Shelf Item | `127 × 50 mm`, `0.73 kg`; rear `eth0` (10G RJ45), `hdmi0`, `usbc0`, `psu0` (C14) — requires 2U clearance |
| `generic-isp-modem` | Shelf Item | `180 × 34 mm`, `0.6 kg`; rear `eth0` (2.5G RJ45), `psu0` (C14) |

### Rack Shelf Validation Diagnostics

| Code | Severity | Meaning |
| :--- | :--- | :--- |
| `SHELF_WIDTH_OVERFLOW` | `error` | Shelf item `xOffsetMm + widthMm` (or auto-laid-out items) exceeds `usableWidthMm` |
| `SHELF_ITEM_COLLISION` | `error` | Two shelf items overlap horizontally on the same shelf and face |
| `SHELF_HEIGHT_OVERFLOW` | `error` | Shelf item `heightMm` exceeds usable vertical headroom (`effectiveHeadroomU × 44.45 - deckThicknessMm`) |
| `SHELF_CLEARANCE_COLLISION` | `error` | Another rack device occupies a U-slot reserved by shelf headroom (`clearanceU`) or collides with its bottom mount support |
| `SHELF_LOAD_EXCEEDED` | `warning` | Total `weightKg` of items on the shelf exceeds `maxLoadKg` |

## Cable-Management Hardware Kinds

- `brush-passthrough` — 1U front-to-rear cable passthrough portal (generates matched portal markers on both faces).
- `finger-duct` — Horizontal 1U finger duct for cross-rack bundles.
- `vertical-duct` — Side vertical cable channel (`side: left | right | both`).
- `d-ring` — Vertical or horizontal D-ring guides.
- `lacing-bar` — Horizontal rear or front cable lacing bar (`uStart`, `face`) for strain relief and velcro tie-off points.
- `slack-spool` — Dedicated bend-radius-safe slack storage spool (`side: left | right`, `uStart`, `face`) for coiling excess service loop or patch slack.
- `pdu-0u` — Zero-U vertical PDU mounted in a side cable channel (`side: left | right`), supporting catalog slugs, dimensions, raster faceplates, `power` specs, and up to `64` cableable `ports`.
- `velcro` / `zip-tie` — Bundle tie straps (`velcro` hook-and-loop straps are safe for all cables; `zip-tie` emits `ZIP_TIE_ON_SENSITIVE_CABLE` on copper, fiber, DAC, coax, and SDI runs).
- `rails-cma` — Rear sliding rails with Cable Management Arm (applies dynamic bend-radius multiplier).
- `lighting` — Rack interior LED lighting strip (`accessories` layer).

### 0U Vertical Port-Bearing PDUs (`kind: pdu-0u`)

`hardware[]` entries with `kind: pdu-0u` support full port resolution and cable routing using `<hardwareId>:<portId>` endpoints (for example, `pdu-right:inlet` or `pdu-right:out1`). Hardware IDs for `pdu-0u` items share the port namespace with `devices[].id` and emit `DUPLICATE_ID` on collision.

| Field | YAML Alias | Type | Description |
| :--- | :--- | :--- | :--- |
| `slug` | — | `string` | Optional built-in or registered `ZeroUPduCatalogSpec` slug (e.g. `generic-pdu-0u-24p`, `generic-pdu-0u-8p`) |
| `heightMm` / `widthMm` / `depthMm` | `height_mm` / `width_mm` / `depth_mm` | `number` | Optional chassis dimensions in millimeters (`<= 2500`); clamped proportionally to the rack height and side channel when needed |
| `imageHref` | `image_href`, `image` | `string` | Optional validated raster faceplate image (`.png`, `.jpg`, `.jpeg`, `.webp`; `https:` requires `allowHttpsImages`) |
| `power` | — | `DevicePowerSpec` | Optional PDU electrical/thermal rating (included in tooltips and `computeRackPowerSummary()`) |
| `ports` | — | `PortCoord[]` | Up to `64` cableable ports (`dxMm`/`dyMm` or `nx`/`ny` relative to PDU top-left; inline entries override catalog ports by `portId`) |

**Built-in 0U PDUs**:
- `generic-pdu-0u-24p` (`1485 × 55 × 56 mm`, `2880W` / `120V` / `24A`, `1x nema-l5-30` `inlet` + `24x nema-5-15` switched `out1`–`out24` across `Bank A` and `Bank B` on `face: rear` — sized for 36U/42U racks).
- `generic-pdu-0u-8p` (`460 × 55 × 56 mm`, `1800W` / `120V` / `15A`, `1x c14` `inlet` + `8x nema-5-15` switched `out1`–`out8` across `Bank A` and `Bank B` at `46 mm` pitch on `face: rear` — compact 12U rack fit with zero port overlap).

```yaml
hardware:
  - id: pdu-0u-right
    kind: pdu-0u
    slug: generic-pdu-0u-24p
    face: rear
    side: right
    label: Right 0U Switched PDU
cables:
  - id: c-ups-pdu
    type: power-ac
    from: ups-1:out-l530
    to: pdu-0u-right:inlet
    label: 30A L5-30 Feed
  - id: c-pdu-srv
    type: power-ac
    from: pdu-0u-right:out1
    to: srv-1:psu1
    label: Server PSU1
```

## Render Options & Layer Visibility

`renderRack(yamlSource, options)` and `composeRackSvg(rack, ports, options)` accept `RenderOptions`:

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `view` | `"front" \| "rear" \| "left" \| "right" \| "side-by-side" \| "4-wide" \| "2x2" \| "1x2" \| "1x4"` | `"front"` | Rendered rack view(s); Zensical viewer defaults to `data-rack-view` -> `spec.view` -> `"side-by-side"` (`1x2` and `1x4` stack views in a single full-width column at matching scale) |
| `layers` | `LayerVisibility` | `{}` (all visible) | Per-layer visibility map (e.g. `{ labels: false, panels: false, doors: false }`; `panels`/`doors` alias `enclosure-panels`/`enclosure-doors`) |
| `hiddenLayers` | `SvgLayerName[]` | `[]` | Semantic SVG layers to hide (`labels`, `cables-data`, `cables-power`, `cables-video`, `cables-audio`, `cables-lighting`, `cable-management`, `rails-cma`, `accessories`, `enclosure-panels`, `enclosure-doors`, `diagnostics`; legacy `cables-av` aliases `cables-video`) |
| `allowHttpsImages` | `boolean` | `false` | Opt in to external HTTPS raster device overlays |
| `resolveRackModel` | `(slug: string) => RackModelSpec \| undefined` | Built-in registry | Optional custom rack model resolver |
| `resolveCable` | `(slug: string) => CableCatalogSpec \| undefined` | Built-in `BUILTIN_CABLES` | Optional custom cable catalog resolver (overrides `registry.getCable`) |
| `resolveZeroUPdu` | `(slug: string) => ZeroUPduCatalogSpec \| undefined` | Built-in `BUILTIN_ZERO_U_PDUS` | Optional custom 0U PDU catalog resolver (overrides `registry.getZeroUPdu`) |

In the interactive Zensical viewer, device titles render in a dedicated `labels` overlay layer that smoothly fades when hovering or focusing a device or its ports, and can be toggled with the **Labels** toolbar button. **Panels** and **Doors** toggle `enclosure-panels` and `enclosure-doors` directly on the mounted SVG without re-rendering.

## Cable Types & Bend-Radius Defaults

All **30** cable types map to five semantic cable categories and SVG layers (`data` -> `cables-data`, `power` -> `cables-power`, `video` -> `cables-video`, `audio` -> `cables-audio`, `lighting` -> `cables-lighting`; legacy `av` aliases `cables-video`):

| Cable Type | Category | Nominal OD (mm) | Static Bend Multiplier | Min Bend Radius (mm) | Max Rating / Distance | Light Color | Dark Color | Standard |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- | :--- | :--- |
| `cat6` | `data` | 6.0 | 4x | 24.0 | 1 Gbps / 90W PoE / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#1c57ab;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#1c57ab` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#749cf1;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#749cf1` | ANSI/TIA-568.2-D |
| `cat6a-utp` | `data` | 8.0 | 4x | 32.0 | 10 Gbps / 90W PoE / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#165e88;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#165e88` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#4ca3ed;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#4ca3ed` | ANSI/TIA-568.2-D |
| `cat6a-shielded` | `data` | 8.0 | 8x | 64.0 | 10 Gbps / 90W PoE / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#10654e;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#10654e` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#45edce;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#45edce` | ANSI/TIA-568.2-D |
| `cat6-slim` | `data` | 4.2 | 4x | 17.0 | 1 Gbps / 30W PoE / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#1c6711;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#1c6711` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#4ced45;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#4ced45` | ANSI/TIA-568.2-D |
| `fiber-om3-om4` | `data` | 2.5 | 10x | 30.0 | 400 Gbps / 400 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#126170;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#126170` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#45c3ed;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#45c3ed` | ANSI/TIA-568.3-D / ISO/IEC 11801 |
| `fiber-os2` | `data` | 2.5 | 10x | 30.0 | 400 Gbps / 10 km | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#2d6510;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#2d6510` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#70ed45;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#70ed45` | ANSI/TIA-568.3-D / ITU-T G.652.D |
| `dac-twinax` | `data` | 6.0 | 5x | 30.0 | 400 Gbps / 7 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#11672b;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#11672b` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#45ed87;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#45ed87` | TIA-942 / SFF-8431 |
| `sata-sas` | `data` | 5.5 | 6x | 33.0 | 12 Gbps / 10 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#695811;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#695811` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#edda45;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#edda45` | SFF / Vendor specs |
| `coax` | `data` | 5.0 | 5x | 25.0 | 50Ω RF / Timing / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#116718;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#116718` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#45ed63;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#45ed63` | MIL-C-17 / RG-58 / LMR-195 |
| `serial-rs232` | `data` | 4.5 | 6x | 27.0 | RS-232 Serial / 15 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#006735;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#006735` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#45edab;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#45edab` | TIA/EIA-232-F |
| `serial-rs422` | `data` | 5.0 | 6x | 30.0 | RS-422 Serial (Sony 9-Pin DB9) / 1200 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#096642;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#096642` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#45edbd;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#45edbd` | TIA/EIA-422-B / SMPTE 207M |
| `gpi-tally-db25` | `data` | 7.5 | 8x | 60.0 | 8-Ch Contact-Closure GPI/Tally / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#185b9a;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#185b9a` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#5f9ff0;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#5f9ff0` | Broadcast Contact-Closure GPI/Tally |
| `hdmi` | `video` | 6.5 | 8x | 50.0 | 48 Gbps / 15 m passive | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#9c1990;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#9c1990` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#f06ad9;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#f06ad9` | Vendor specs (Belden / Extron / Kramer) |
| `vga` | `video` | 9.0 | 8x | 75.0 | 1.5 Gbps / 30 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#6920c5;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#6920c5` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#bf84f3;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#bf84f3` | Vendor specs (multi-coax) |
| `usb` | `data` | 4.5 | 6x | 27.0 | 10 Gbps / 100W / 5 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#a71b5f;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#a71b5f` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#f174a5;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#f174a5` | Vendor specs |
| `sdi-3g` | `video` | 6.0 | 10x | 60.0 | 75Ω `3g-sdi` / 3 Gbps / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#2041c5;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#2041c5` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#8b96f4;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#8b96f4` | SMPTE ST 424 |
| `sdi-12g` | `video` | 7.0 | 10x | 70.0 | 75Ω `12g-sdi` / 12 Gbps / 80 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#2320c5;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#2320c5` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#9c92f4;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#9c92f4` | SMPTE ST 2082-1 |
| `displayport` | `video` | 7.0 | 8x | 56.0 | 80 Gbps / 5 m passive | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#881fbf;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#881fbf` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#d47bf2;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#d47bf2` | VESA DisplayPort 2.1 |
| `smpte-fiber` | `video` | 9.2 | 10x | 92.0 | Hybrid SMF+Cu / 48 Gbps / 1000 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#10635e;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#10635e` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#45e7ed;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#45e7ed` | SMPTE ST 311M / opticalCON |
| `sync-coax` | `video` | 5.0 | 8x | 40.0 | 75Ω Genlock / Word Clock / 150 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#4620c5;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#4620c5` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#ac8bf4;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#ac8bf4` | SMPTE ST 170 / AES11 |
| `audio-xlr` | `audio` | 6.0 | 6x | 36.0 | Balanced Mic / Line / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#5b5c0f;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#5b5c0f` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#dbed45;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#dbed45` | IEC 61076-2-103 / AES14 |
| `audio-aes-ebu` | `audio` | 6.0 | 8x | 48.0 | 110Ω Balanced Digital / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#4e6010;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#4e6010` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#b7ed45;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#b7ed45` | AES3 / IEC 60958-4 |
| `audio-trs` | `audio` | 6.0 | 6x | 36.0 | Balanced 1/4" Line / 50 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#7b5014;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#7b5014` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#edb645;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#edb645` | EIA RS-453 |
| `audio-unbalanced` | `audio` | 5.0 | 6x | 30.0 | Unbalanced TS / RCA / 10 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#a21a79;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#a21a79` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#f16fbe;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#f16fbe` | IEC 60268-11 |
| `audio-speaker` | `audio` | 9.5 | 8x | 76.0 | Speaker-Level High Current / 50 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#a2301a;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#a2301a` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#ef7f5a;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#ef7f5a` | IEC 61984 / Neutrik NL2/NL4 |
| `audio-snake-db25` | `audio` | 12.0 | 10x | 120.0 | 8-Ch Tascam / AES Snake / 30 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#8f4417;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#8f4417` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#ed9345;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#ed9345` | AES59-2012 |
| `audio-install` | `audio` | 4.5 | 6x | 27.0 | Balanced Phoenix Install / 100 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#3e6310;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#3e6310` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#93ed45;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#93ed45` | IEC 61984 / Belden 9451 |
| `dmx` | `lighting` | 6.2 | 8x | 50.0 | 120Ω RS-485 DMX512-A / 300 m | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#951ba7;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#951ba7` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#eb68f0;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#eb68f0` | ANSI E1.11 (DMX512-A) |
| `power-ac` | `power` | 8.0 | 6x | 48.0 | 2400W | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#ad1c24;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#ad1c24` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#f17a76;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#f17a76` | UL 62 / NEC Art. 400 |
| `power-dc` | `power` | 7.5 | 6x | 45.0 | 1500W | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#ab1c43;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#ab1c43` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#f2788e;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#f2788e` | UL 62 / Vendor DC specs |
