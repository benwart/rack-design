# DSL Reference

<div class="rack-dsl-version-picker" data-dsl-version-picker data-dsl-version="1.1.0"><span>DSL Schema: <code>v1.1.0</code> (latest)</span></div>

Rack diagrams are authored inside ` ```rack ` fenced blocks in Markdown or passed directly to `renderRack(yamlSource, options)`.

## Schema Versioning (`schemaVersion`)

Rack YAML documents use **Semantic Versioning (SemVer)** via top-level `schemaVersion` (aliases: `schema_version`, `version`). The current canonical schema version is `"1.1.0"`.

```yaml
schemaVersion: "1.1.0"
name: Core Lab 12U (800mm)
model: generic-open-cabinet
uTotal: 12
widthMm: 800
depthMm: 1000
```

- **Graceful Omission Fallback**: When `schemaVersion` is omitted, the parser silently defaults to `"1.1.0"` with **0 errors and 0 warnings**, so existing racks remain valid.
- **Short Form Normalization**: `"1.0"` is normalized to `"1.0.0"` and `"1.1"` is normalized to `"1.1.0"`.
- **Major Compatibility (`1.x`)**: Major version `1` is dispatched to the v1 parser. Unsupported major versions (such as `"2.0.0"` or `"0.9.0"`) fail with `UNSUPPORTED_SCHEMA_MAJOR`.
- **Minor & Patch Compatibility**: Matching or older minor versions (`"1.0.0"`, `"1.1.0"`) and patch releases (`"1.1.1"`) pass with **0 diagnostics**. Newer minor versions on the same major (such as `"1.2.0"`) emit a non-blocking `NEWER_SCHEMA_MINOR` warning while continuing to render.
- **Strict Format & Bounds**: Values must be `major.minor` or `major.minor.patch` non-negative integers (`<= 32` characters, no `v` prefix, no control characters).

| Code | Severity | Meaning |
| :--- | :--- | :--- |
| `INVALID_SCHEMA_VERSION` | `error` | Malformed non-SemVer value (e.g. `"v1"`, `"abc"`, `"1.2.3.4"`, negative numbers, non-string/non-number, or `> 32` chars) |
| `UNSUPPORTED_SCHEMA_MAJOR` | `error` | Breaking major schema version mismatch (e.g. `"2.0.0"` or `"0.9.0"` when only `1.x` is supported) |
| `NEWER_SCHEMA_MINOR` | `warning` | Same supported major (`1`), but minor exceeds supported minor (`1.1.x`); newer optional features may be ignored |

## Top-Level Schema

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `schemaVersion` | `string` | No | SemVer DSL schema version (default: `"1.1.0"`; aliases: `schema_version`, `version`) |
| `name` | `string` | No | Rack title rendered as `<title>` and `aria-label` |
| `model` | `string` | No | Built-in or registered rack model slug (e.g. `generic-42u-solid-rack`, `generic-open-cabinet`) |
| `uTotal` | `number` | Yes* | Total rack units (`1`–`60`; aliases: `u_total`, `units`, `uHeight`, `u_height`). Optional when `model` is set (inherits model default) |
| `widthMm` | `600 \| 800` | Yes | Cabinet width in millimeters |
| `depthMm` | `number` | No | Outer cabinet depth in millimeters (`<= 2500`, default `1000` or model default) |
| `usableDepthMm` | `number` | No | Clear mounting depth in millimeters (`<= depthMm`, default `max(100, depthMm - 150)` or model default) |
| `sideCableClearanceMm` | `number` | No | Symmetric per-side cable clearance in millimeters (`<= 500`); overridden by `leftCableClearanceMm` / `rightCableClearanceMm` |
| `color` | `string` | No | Cabinet frame color override (hex, CSS named color, or CSS variable) |
| `finish` | `RackFinish` | No | Cabinet surface finish (`matte-black`, `powder-coated`, `anodized-silver`, `brushed-aluminum`, `raw-steel`, `white`) |
| `enclosure` | `RackEnclosureSpec` | No | Per-face door and panel overrides (`frontDoor`, `rearDoor`, `leftPanel`, `rightPanel`, `topPanel`) |
| `view` | `ViewMode` | No | Default initial view mode (`front`, `rear`, `left`, `right`, `side-by-side`, `4-wide`, `2x2`) |
| `devices` | `DevicePlacement[]` | Yes | Front/rear mounted devices (each supports optional `depthMm` `<= 2500`, `power` metadata, `driveBays`, `pcieSlots`, `moduleBays`, `shelf`) |
| `hardware` | `CableManagementItem[]` | No | Brush passthroughs, ducts, PDUs, velcro, CMA, lighting |
| `cables` | `CableSpec[]` | No | Typed cable runs between `deviceId:portId` endpoints |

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
schemaVersion: "1.1.0"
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
| `ubiquiti-uacc-rack-panel-patch-blank-24` | 1U | Ubiquiti 24-bay blank keystone panel (`ks-1`–`ks-24`, `face: "both"`) |
| `generic-server-1u` | 1U | Front: 10x 2.5" (2x5) NVMe bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic2`, `sfp1`–`sfp2`, `vga-rear`, `usb-rear`, `psu1`–`psu2`, 2x LP PCIe (`slot-1`–`slot-2`) |
| `generic-server-2u` | 2U | Front: 12x 3.5" (3x4) HDD bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic4`, `sfp1`–`sfp2`, `sas1`–`sas2`, `vga-rear`, `usb-rear`, `psu1`–`psu2`, 3x PCIe (`slot-1`–`slot-2` FH, `slot-3` LP) |
| `generic-server-4u` | 4U | Front: 16x 3.5" (4x4) HDD bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic2`, `psu1`–`psu2`, 6x vertical FH PCIe (`slot-1`–`slot-6`) |
| `generic-pdu-1u` | 1U | `out1`–`out8`, `inlet` |
| `generic-kvm-1u` | 1U | `hdmi1`–`hdmi8`, `usb1`–`usb8`, `usb-front`, `vga-console`, `mgmt`, `psu1` |
| `generic-ups-2u` | 2U | `out1`–`out6`, `mgmt`, `usb`, `inlet` |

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

## PCIe Expansion Slots & Add-In Cards (`pcieSlots` / `cards`)

Devices can declare rear (or front) PCIe expansion slots via `pcieSlots` (or inherit built-in server slots) and install add-in cards via `cards`. When `pcieSlots`/`cards` are omitted, rendering falls back cleanly with zero diagnostics.

| `pcieSlots[]` Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `id` | `string` | Yes | Unique slot ID on the device (e.g. `slot-1`) |
| `height` | `"full-height" \| "low-profile"` | Yes | Bracket height (`"half-height"` accepted as YAML alias for `"low-profile"`) |
| `orientation` | `"horizontal" \| "vertical"` | No | Slot orientation (auto-inferred from chassis height) |
| `maxSlotWidth` | `1 \| 2 \| 3 \| 4` | No | Maximum contiguous card width in slots (20.32 mm pitch) |
| `lanes` / `pcieGen` | `number` | No | Electrical lane count (`1..16`) and PCIe generation (`1..7`) |
| `maxPowerWatts` | `number` | No | Slot power delivery budget in Watts |
| `face` | `"front" \| "rear"` | No | Face where slot is rendered (default: `"rear"`) |

### Built-In Generic Add-In Cards

| Slug | Height | Width | PCIe / Power | Ports |
| :--- | :---: | :---: | :--- | :--- |
| `generic-nic-2x10g-sfp+` | `low-profile` | 1-slot | Gen3 x8, 12W | `sfp1`, `sfp2` (SFP+ 10G) |
| `generic-nic-4x1g-rj45` | `low-profile` | 1-slot | Gen2 x4, 8W | `eth1`–`eth4` (RJ45 1G) |
| `generic-nic-2x25g-sfp28` | `low-profile` | 1-slot | Gen3 x8, 15W | `sfp1`, `sfp2` (SFP+ 25G) |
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
| `connector` | — | `PortConnector` | Physical port connector type (see table below) |
| `direction` | — | `"input" \| "output" \| "bidirectional"` | Optional signal or power flow direction (shown in port tooltips; invalid values emit `INVALID_PORT_DIRECTION`) |
| `supportedCables` | `supported_cables` | `CableType[]` | Explicit allow-list of compatible cable types for this port |
| `maxSpeedGbps` | `max_speed_gbps` | `number` | Maximum data link speed in Gbps (e.g. `1`, `10`, `25`, `100`, `400`) |
| `maxPowerWatts` | `max_power_watts` | `number` | Maximum electrical power rating in Watts (e.g. `750`, `1800`) |
| `poeWatts` | `poe_watts` | `number` | PoE power budget in Watts (e.g. `30` for PoE+, `90` for PoE++) |
| `maxBandwidthGbps` | `max_bandwidth_gbps` | `number` | Maximum AV signal bandwidth in Gbps (e.g. `18`, `48` for HDMI) |
| `outletBank` | `outlet_bank` | `string` | Optional PDU/UPS outlet bank or breaker group label (`<= 32` chars; invalid values emit `INVALID_OUTLET_BANK`) |
| `switched` | — | `boolean` | Whether the AC outlet is remotely switched |
| `batteryBacked` | `battery_backed` | `boolean` | Whether the AC outlet is backed by UPS battery |
| `surgeProtected` | `surge_protected` | `boolean` | Whether the AC outlet includes surge protection |

### Supported Port Connectors (`connector`)

| Group | `PortConnector` Values | Compatible Cable Types |
| :--- | :--- | :--- |
| Copper Ethernet & Management | `rj45`, `console` | `cat6`, `cat6a-utp`, `cat6a-shielded`, `cat6-slim`, `serial-rs232` (`console` also accepts `usb`) |
| RS-232 Serial | `db9` | `serial-rs232`, `usb` |
| Optical & High-Speed DAC (1G–400G) | `sfp`, `sfp+`, `sfp28`, `qsfp`, `qsfp+`, `qsfp28`, `qsfp-dd`, `lc`, `sc` | `fiber-om3-om4`, `fiber-os2`, `dac-twinax` (`lc`/`sc`: fiber only; up to `400 Gbps`) |
| RF / Coax Timing | `sma`, `bnc` | `coax` |
| Storage | `sata`, `mini-sas` | `sata-sas` |
| Audio / Video & USB | `hdmi`, `vga`, `usb-a`, `usb-c` | `hdmi`, `vga`, `usb` (`usb-a` and `usb-c` also accept `serial-rs232`) |
| AC Power | `c8`, `c13`, `c14`, `c19`, `c20`, `nema-5-15`, `nema-5-20`, `nema-l5-30` | `power-ac` |
| DC Power | `usp-rps`, `dc-barrel`, `dc-terminal` | `power-dc` |
| Generic / Custom | `other` | Any cable type |

Cables (`cables[]`) also accept optional per-run performance overrides (`speedGbps`, `powerWatts`, `bandwidthGbps`, `poeWatts` and their `snake_case` equivalents).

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
| `PCIE_HEIGHT_INCOMPATIBLE` | `error` | `full-height` card installed in a `low-profile` slot |
| `PCIE_WIDTH_OVERFLOW` | `error` | Multi-slot card exceeds `maxSlotWidth` or available contiguous slots |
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
| `INVALID_MODULE_BAY_KIND` | `error` | Module bay `bayKind` is not one of `interface`, `psu`, `fan`, or `storage` |
| `INVALID_MODULE_BAY_RANGE` | `error` | Malformed bay range syntax, reversed bounds, both `bay` and `bays` specified, or range combined with `baySpan > 1` |
| `MAX_INSTALLED_MODULES_EXCEEDED` | `error` | Total installed modules (after range expansion) exceeds the per-device cap (`48`) |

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

Carrier trays and modular keystone patch panels declare up to **48** `moduleBays` per device and populate up to **48** installed `modules[]`. Installed module ports are addressable as `<deviceId>:<bayId>/<portId>` (for example, `kvm-tray:bay-1/hdmi0` or `pp-1:ks-1/front`) and participate in full cable compatibility checks and 2.5D routing.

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
| `ubiquiti-uacc-rack-panel-patch-blank-24` | Keystone Panel (1U) | Ubiquiti 24-Port Blank Keystone Patch Panel (`ks-1`..`ks-24`, `face: "both"`) |
| `keystone-cat6-rj45` | Module (`15 × 22 mm`) | `formFactor: keystone`; dual-face RJ45 `front` & `rear` (1 Gbps, 90W PoE++) |
| `keystone-cat6a-rj45` | Module (`15 × 22 mm`) | `formFactor: keystone`; dual-face RJ45 `front` & `rear` (10 Gbps, 90W PoE++) |
| `keystone-blank` | Module (`15 × 22 mm`) | `formFactor: keystone`; blank dust cover insert (0 ports) |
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
- `shelfItems[]` — Desktop devices resting flush on top of the shelf deck (`id`, `slug`, `name`, `manufacturer`, `widthMm`, `heightMm`, `depthMm`, `weightKg`, `align` or `xOffsetMm`, `face`, `imageHref`, `rearImageHref`, `driveBays`, `power`, `ports`). When `align` and `xOffsetMm` are omitted, items auto-lay out side-by-side. Catalog `ShelfItemCatalogSpec` entries may also provide `manufacturer`, `imageHref`/`rearImageHref`, `driveBays`, and `power`, with per-instance overrides; validated face-matched images render clipped to the item bounds with ports drawn on top at optional `dxMm`/`dyMm` or `nx`/`ny` coordinates (auto-laid out when omitted). Shelf item `driveBays` participate in drive form-factor/interface validation, and shelf item `power` is included in tooltips and `computeRackPowerSummary()`.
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
- `pdu-0u` — Zero-U vertical PDU mounted in a side cable channel (`side: left | right`), supporting catalog slugs, dimensions, raster faceplates, `power` specs, and up to `64` cableable `ports`.
- `velcro` / `zip-tie` — Pinch-point bundle ties that tighten corridor track spacing.
- `rails-cma` — Rear sliding rails with Cable Management Arm (applies dynamic bend-radius multiplier).
- `lighting` — Rack interior LED lighting strip (`accessories` layer).

### 0U Vertical Port-Bearing PDUs (`kind: pdu-0u`)

`hardware[]` entries with `kind: pdu-0u` support full port resolution and cable routing using `<hardwareId>:<portId>` endpoints (for example, `pdu-right:inlet` or `pdu-right:out1`). Hardware IDs for `pdu-0u` items share the port namespace with `devices[].id` and emit `DUPLICATE_ID` on collision.

| Field | YAML Alias | Type | Description |
| :--- | :--- | :--- | :--- |
| `slug` | — | `string` | Optional built-in or registered `ZeroUPduCatalogSpec` slug (e.g. `generic-pdu-0u-24p`) |
| `heightMm` / `widthMm` / `depthMm` | `height_mm` / `width_mm` / `depth_mm` | `number` | Optional chassis dimensions in millimeters (`<= 2500`); clamped proportionally to the rack height and side channel when needed |
| `imageHref` | `image_href`, `image` | `string` | Optional validated raster faceplate image (`.png`, `.jpg`, `.jpeg`, `.webp`; `https:` requires `allowHttpsImages`) |
| `power` | — | `DevicePowerSpec` | Optional PDU electrical/thermal rating (included in tooltips and `computeRackPowerSummary()`) |
| `ports` | — | `PortCoord[]` | Up to `64` cableable ports (`dxMm`/`dyMm` or `nx`/`ny` relative to PDU top-left; inline entries override catalog ports by `portId`) |

**Built-in 0U PDU**: `generic-pdu-0u-24p` (`1485 × 55 × 56 mm`, `2880W` / `120V` / `24A`, `1x nema-l5-30` `inlet` + `24x nema-5-15` switched `out1`–`out24` across `Bank A` and `Bank B` on `face: rear`).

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
| `view` | `"front" \| "rear" \| "left" \| "right" \| "side-by-side" \| "4-wide" \| "2x2"` | `"front"` | Rendered rack view(s); Zensical viewer defaults to `data-rack-view` -> `spec.view` -> `"side-by-side"` |
| `layers` | `LayerVisibility` | `{}` (all visible) | Per-layer visibility map (e.g. `{ labels: false, panels: false, doors: false }`; `panels`/`doors` alias `enclosure-panels`/`enclosure-doors`) |
| `hiddenLayers` | `SvgLayerName[]` | `[]` | Semantic SVG layers to hide (`labels`, `cables-data`, `cables-power`, `cables-av`, `cable-management`, `rails-cma`, `accessories`, `enclosure-panels`, `enclosure-doors`, `diagnostics`) |
| `allowHttpsImages` | `boolean` | `false` | Opt in to external HTTPS raster device overlays |
| `resolveRackModel` | `(slug: string) => RackModelSpec \| undefined` | Built-in registry | Optional custom rack model resolver |
| `resolveCable` | `(slug: string) => CableCatalogSpec \| undefined` | Built-in `BUILTIN_CABLES` | Optional custom cable catalog resolver (overrides `registry.getCable`) |
| `resolveZeroUPdu` | `(slug: string) => ZeroUPduCatalogSpec \| undefined` | Built-in `BUILTIN_ZERO_U_PDUS` | Optional custom 0U PDU catalog resolver (overrides `registry.getZeroUPdu`) |

In the interactive Zensical viewer, device titles render in a dedicated `labels` overlay layer that smoothly fades when hovering or focusing a device or its ports, and can be toggled with the **Labels** toolbar button. **Panels** and **Doors** toggle `enclosure-panels` and `enclosure-doors` directly on the mounted SVG without re-rendering.

## Cable Types & Bend-Radius Defaults

| Cable Type | Category | Nominal OD (mm) | Static Bend Multiplier | Min Bend Radius (mm) | Max Rating | Light Color | Dark Color | Standard |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- | :--- | :--- |
| `cat6` | `data` | 6.0 | 4x | 24.0 | 1 Gbps / 90W PoE | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#2e4fa2;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#2e4fa2` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#95b6ff;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#95b6ff` | ANSI/TIA-568.2-D |
| `cat6a-utp` | `data` | 8.0 | 4x | 32.0 | 10 Gbps / 90W PoE | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#005d82;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#005d82` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#54c4ff;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#54c4ff` | ANSI/TIA-568.2-D |
| `cat6a-shielded` | `data` | 8.0 | 8x | 64.0 | 10 Gbps / 90W PoE | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#006453;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#006453` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#28d4b2;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#28d4b2` | ANSI/TIA-568.2-D |
| `cat6-slim` | `data` | 4.2 | 4x | 17.0 | 1 Gbps / 30W PoE | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#545b00;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#545b00` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#b5c24e;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#b5c24e` | ANSI/TIA-568.2-D |
| `fiber-om3-om4` | `data` | 2.5 | 10x | 30.0 | 400 Gbps | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#006169;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#006169` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#00cfe0;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#00cfe0` | ANSI/TIA-568.3-D / ISO/IEC 11801 |
| `fiber-os2` | `data` | 2.5 | 10x | 30.0 | 400 Gbps | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#6d5000;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#6d5000` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#e0af3b;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#e0af3b` | ANSI/TIA-568.3-D / ITU-T G.652.D |
| `dac-twinax` | `data` | 6.0 | 5x | 30.0 | 400 Gbps | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#036819;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#036819` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#7acf7e;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#7acf7e` | TIA-942 / SFF-8431 |
| `sata-sas` | `data` | 5.5 | 6x | 33.0 | 12 Gbps | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#834100;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#834100` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#fb9d59;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#fb9d59` | SFF / Vendor specs |
| `coax` | `data` | 5.0 | 5x | 25.0 | RF / Timing | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#3b6200;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#3b6200` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#93cc63;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#93cc63` | MIL-C-17 / RG-58 / LMR-195 |
| `serial-rs232` | `data` | 4.5 | 6x | 27.0 | RS-232 Serial | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#006735;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#006735` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#57d690;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#57d690` | TIA/EIA-232-F |
| `hdmi` | `av` | 6.5 | 8x | 50.0 | 48 Gbps | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#7a337f;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#7a337f` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#e497e8;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#e497e8` | Vendor specs (Belden / Extron / Kramer) |
| `vga` | `av` | 9.0 | 8x | 75.0 | 1.5 Gbps | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#5d4099;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#5d4099` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#bda7ff;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#bda7ff` | Vendor specs (multi-coax) |
| `usb` | `av` | 4.5 | 6x | 27.0 | 10 Gbps / 100W | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#8d2a59;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#8d2a59` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#fc90bc;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#fc90bc` | Vendor specs |
| `power-ac` | `power` | 8.0 | 6x | 48.0 | 2400W | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#932b2a;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#932b2a` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#ff958d;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#ff958d` | UL 62 / NEC Art. 400 |
| `power-dc` | `power` | 7.5 | 6x | 45.0 | 1500W | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#952540;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#952540` | <span style="display:inline-block;width:0.75em;height:0.75em;border-radius:2px;background:#ff92a8;border:1px solid rgba(128,128,128,0.4);vertical-align:middle;margin-right:0.3em;"></span>`#ff92a8` | UL 62 / Vendor DC specs |
