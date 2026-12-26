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
| `generic-server-1u` | 1U | Front: `usb-front`, `vga-front`; Rear: `ipmi`, `nic1`–`nic2`, `sfp1`–`sfp2`, `vga-rear`, `usb-rear`, `psu1`–`psu2` |
| `generic-server-2u` | 2U | Front: `usb-front`, `vga-front`; Rear: `ipmi`, `nic1`–`nic4`, `sfp1`–`sfp2`, `sas1`–`sas2`, `vga-rear`, `usb-rear`, `psu1`–`psu2` |
| `generic-pdu-1u` | 1U | `out1`–`out8`, `inlet` |
| `generic-kvm-1u` | 1U | `hdmi1`–`hdmi8`, `usb1`–`usb8`, `usb-front`, `vga-console`, `mgmt`, `psu1` |
| `generic-ups-2u` | 2U | `out1`–`out6`, `mgmt`, `usb`, `inlet` |

## Cable-Management Hardware Kinds

- `brush-passthrough` — 1U front-to-rear cable passthrough portal (generates matched portal markers on both faces).
- `finger-duct` — Horizontal 1U finger duct for cross-rack bundles.
- `vertical-duct` — Side vertical cable channel (`side: left | right | both`).
- `d-ring` — Vertical or horizontal D-ring guides.
- `pdu-0u` — Zero-U vertical PDU mounted in rear side channel.
- `velcro` / `zip-tie` — Pinch-point bundle ties that tighten corridor track spacing.
- `rails-cma` — Rear sliding rails with Cable Management Arm (applies dynamic bend-radius multiplier).
- `lighting` — Rack interior LED lighting strip (`accessories` layer).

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
