# DSL Reference

Rack diagrams are authored inside ` ```rack ` fenced blocks in Markdown or passed directly to `renderRack(yamlSource, options)`.

## Top-Level Schema

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `name` | `string` | No | Rack title rendered as `<title>` and `aria-label` |
| `uTotal` | `number` | Yes | Total rack units (`1`–`60`) |
| `widthMm` | `600 \| 800` | Yes | Cabinet width in millimeters |
| `depthMm` | `number` | No | Cabinet depth in millimeters |
| `devices` | `DevicePlacement[]` | Yes | Front/rear mounted devices |
| `hardware` | `CableManagementItem[]` | No | Brush passthroughs, ducts, PDUs, velcro, CMA, lighting |
| `cables` | `CableSpec[]` | No | Typed cable runs between `deviceId:portId` endpoints |

## Built-In Device Slugs

| Slug | U Height | Key Ports |
| :--- | :--- | :--- |
| `generic-switch-24p-poe` | 1U | Front: `eth1`–`eth24`, `sfp1`–`sfp4`, `console`; Rear: `psu1` |
| `generic-switch-48p` | 1U | Front: `eth1`–`eth48`, `sfp1`–`sfp4`; Rear: `psu1`, `psu2` |
| `generic-patch-panel-24p` | 1U | Front: `p1`–`p24`; Rear: `rear-p1`–`rear-p24` |
| `generic-server-1u` | 1U | Front: 10x 2.5" (2x5) NVMe bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic2`, `sfp1`–`sfp2`, `vga-rear`, `usb-rear`, `psu1`–`psu2` |
| `generic-server-2u` | 2U | Front: 12x 3.5" (3x4) HDD bays, `vga-front`, `usb-front`; Rear: `ipmi`, `nic1`–`nic4`, `sfp1`–`sfp2`, `sas1`–`sas2`, `vga-rear`, `usb-rear`, `psu1`–`psu2` |
| `generic-pdu-1u` | 1U | `out1`–`out8`, `inlet` |
| `generic-kvm-1u` | 1U | `hdmi1`–`hdmi8`, `usb1`–`usb8`, `usb-front`, `vga-console`, `mgmt`, `psu1` |
| `generic-ups-2u` | 2U | `out1`–`out6`, `mgmt`, `usb`, `inlet` |

## Server Drive Bays (`driveBays`)

Any device can declare front (or optional rear) hot-swap HDD/SSD/NVMe drive bays via `driveBays` (or `drive_bays`). Built-in server slugs (`generic-server-1u`, `generic-server-2u`) include default drive bay arrays that can be overridden per device.

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `formFactor` | `"2.5" \| "3.5"` | Yes | SFF (`"2.5"`) or LFF (`"3.5"`) drive bay form factor |
| `count` | `number` | Yes | Total number of bays (`1`–`64`) |
| `rows` | `number` | No | Grid row count (positive integer; `rows * cols >= count`) |
| `cols` | `number` | No | Grid column count (positive integer; `rows * cols >= count`) |
| `orientation` | `"horizontal" \| "vertical"` | No | Caddy orientation (auto-inferred from form factor, count, and U height) |
| `face` | `"front" \| "rear"` | No | Face on which bays are rendered (default: `"front"`) |
| `media` | `"hdd" \| "ssd" \| "nvme" \| "sas" \| "sata" \| "empty"` | No | Default media type for all bays |
| `slots` | `DriveBaySlotSpec[]` | No | Per-bay overrides (`bay`, `populated`, `media`, `label`, `capacity`) |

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

## Cable-Management Hardware Kinds

- `brush-passthrough` — 1U front-to-rear cable passthrough portal (generates matched portal markers on both faces).
- `finger-duct` — Horizontal 1U finger duct for cross-rack bundles.
- `vertical-duct` — Side vertical cable channel (`side: left | right | both`).
- `d-ring` — Vertical or horizontal D-ring guides.
- `pdu-0u` — Zero-U vertical PDU mounted in rear side channel.
- `velcro` / `zip-tie` — Pinch-point bundle ties that tighten corridor track spacing.
- `rails-cma` — Rear sliding rails with Cable Management Arm (applies dynamic bend-radius multiplier).
- `lighting` — Rack interior LED lighting strip (`accessories` layer).

## Render Options & Layer Visibility

`renderRack(yamlSource, options)` and `composeRackSvg(rack, ports, options)` accept `RenderOptions`:

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `view` | `"front" \| "rear" \| "side-by-side"` | `"front"` | Rendered rack face(s) |
| `layers` | `LayerVisibility` | `{}` (all visible) | Per-layer visibility map (e.g. `{ labels: false }`) |
| `hiddenLayers` | `SvgLayerName[]` | `[]` | Semantic SVG layers to hide (`labels`, `cables-data`, `cables-power`, `cables-av`, `cable-management`, `rails-cma`, `accessories`, `diagnostics`) |
| `allowHttpsImages` | `boolean` | `false` | Opt in to external HTTPS raster device overlays |

In the interactive Zensical viewer, device titles render in a dedicated `labels` overlay layer that smoothly fades when hovering or focusing a device or its ports, and can be toggled with the **Labels** toolbar button.

## Cable Types & Bend-Radius Defaults

| Cable Type | Category | Nominal OD (mm) | Static Bend Multiplier | Min Bend Radius (mm) | Standard |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `cat6` | `data` | 6.0 | 4x | 24.0 | ANSI/TIA-568 |
| `cat6a-utp` | `data` | 7.5 | 4x | 30.0 | ANSI/TIA-568 |
| `cat6a-shielded` | `data` | 8.5 | 8x | 68.0 | ANSI/TIA-568 |
| `cat6-slim` | `data` | 3.8 | 4x | 15.2 | ANSI/TIA-568 (28 AWG) |
| `fiber-om3-om4` | `data` | 2.0 | 10x | 20.0 | TIA-568 / ITU-T G.651 |
| `fiber-os2` | `data` | 2.0 | 10x | 20.0 | ITU-T G.657.A1 |
| `dac-twinax` | `data` | 5.5 | 5x | 27.5 | SFF-8431 / IEEE 802.3 |
| `sata-sas` | `data` | 5.0 | 5x | 25.0 | SAS-3 / SFF-8643 |
| `hdmi` | `av` | 7.3 | 5x | 36.5 | HDMI 2.1 |
| `vga` | `av` | 8.5 | 6x | 51.0 | VESA |
| `usb` | `av` | 4.8 | 5x | 24.0 | USB-IF |
| `power-ac` | `power` | 9.5 | 6x | 57.0 | IEC 60320 / UL 62 |
