# Examples & Diagnostics

This page demonstrates TIA-569 channel fill diagnostics, bend-radius checks, and the routing difference between **600 mm** and **800 mm** wide cabinets.

## 600 mm Cabinet with TIA-569 Fill & Bend-Radius Warnings

Narrow 600 mm cabinets have limited side channel width. When several thick shielded Cat6A cables share a small vertical duct (`areaMm2: 120`), the router flags both **TIA-569 >40% fill warnings** and **bend-radius violation warnings** in the `diagnostics` SVG layer and the diagnostics panel below the diagram.

```rack
name: Compact 600mm Rack (Fill & Bend-Radius Warning Demo)
uTotal: 8
widthMm: 600
devices:
  - id: sw-edge
    name: Edge 24P Switch
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
  - id: patch-edge
    name: 24P Patch Panel
    slug: generic-patch-panel-24p
    uStart: 4
    uHeight: 1
    face: front
  - id: srv-edge
    name: Edge 1U Server
    slug: generic-server-1u
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
hardware:
  - id: tight-vduct
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 120
    label: Undersized Side Duct
  - id: brush-6
    kind: brush-passthrough
    face: both
    uStart: 6
    uHeight: 1
    areaMm2: 900
cables:
  - id: c-cat6a-1
    type: cat6a-shielded
    from: sw-edge:eth1
    to: patch-edge:p1
  - id: c-cat6a-2
    type: cat6a-shielded
    from: sw-edge:eth2
    to: patch-edge:p2
  - id: c-cat6a-3
    type: cat6a-shielded
    from: sw-edge:eth3
    to: patch-edge:p3
  - id: c-dac-srv
    type: dac-twinax
    from: sw-edge:sfp1
    to: srv-edge:sfp1
    viaPassthroughId: brush-6
```

## 800 mm Cabinet with Dedicated Vertical Ducts

Upgrading to an **800 mm** cabinet provides generous vertical ducts on both sides, keeping channel fill well below the 40% TIA-569 threshold while separating power on the right from data on the left.

```rack
name: Spacious 800mm Rack (Clean Fill)
uTotal: 8
widthMm: 800
devices:
  - id: sw-edge
    name: Edge 24P Switch
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
  - id: patch-edge
    name: 24P Patch Panel
    slug: generic-patch-panel-24p
    uStart: 4
    uHeight: 1
    face: front
  - id: pdu-edge
    name: Rear 1U PDU
    slug: generic-pdu-1u
    uStart: 3
    uHeight: 1
    face: rear
  - id: srv-edge
    name: Edge 1U Server
    slug: generic-server-1u
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
hardware:
  - id: wide-vduct-left
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 3600
    label: Wide Data Duct
  - id: pdu-0u-right
    kind: pdu-0u
    face: rear
    side: right
  - id: brush-6
    kind: brush-passthrough
    face: both
    uStart: 6
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-cat6a-1
    type: cat6a-shielded
    from: sw-edge:eth1
    to: patch-edge:p1
  - id: c-cat6a-2
    type: cat6a-shielded
    from: sw-edge:eth2
    to: patch-edge:p2
  - id: c-cat6a-3
    type: cat6a-shielded
    from: sw-edge:eth3
    to: patch-edge:p3
  - id: c-pwr-srv
    type: power-ac
    from: pdu-edge:out1
    to: srv-edge:psu1
```

## Connector Compatibility Validation Errors

Plugging incompatible cable types into ports without a valid adapter — such as an AC power cord (`power-ac`) into an `rj45` Ethernet port, or an `hdmi` cable into a `usb-c` port — emits `PORT_CABLE_INCOMPATIBLE` error diagnostics in both the SVG `diagnostics` layer and the panel below.

```rack
name: Connector Compatibility Error Demo
uTotal: 6
widthMm: 800
devices:
  - id: sw-edge
    name: Edge 24P Switch
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
  - id: dock-1
    name: USB-C Admin Dock
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: usbc1
        face: front
        connector: usb-c
        category: av
        dxMm: 120
        dyMm: 22
        maxSpeedGbps: 10
  - id: kvm-1
    name: 1U Console KVM
    slug: generic-kvm-1u
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pdu-1
    name: Rear 1U PDU
    slug: generic-pdu-1u
    uStart: 1
    uHeight: 1
    face: rear
hardware:
  - id: brush-5
    kind: brush-passthrough
    face: both
    uStart: 5
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-bad-power
    type: power-ac
    from: pdu-1:out1
    to: sw-edge:eth1
    viaPassthroughId: brush-5
    label: Wrong Power Plug
  - id: c-bad-hdmi
    type: hdmi
    from: dock-1:usbc1
    to: kvm-1:hdmi1
    viaPassthroughId: brush-5
    label: Unadapted USB-C to HDMI
```

## Cable Adapters Resolving Connector Mismatches

Adding `fromAdapter: usb-c-to-hdmi` and `fromAdapter: "sfp+-to-rj45"` bridges the port connectors to the cables, clearing `PORT_CABLE_INCOMPATIBLE` errors and rendering inline **ADP** coupler badges with hover tooltips.

```rack
name: Cable Adapters Demo (Zero Errors)
uTotal: 8
widthMm: 800
devices:
  - id: sw-edge
    name: Edge 24P Switch
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
  - id: patch-1
    name: 24P Patch Panel
    slug: generic-patch-panel-24p
    uStart: 7
    uHeight: 1
    face: front
  - id: dock-1
    name: USB-C Admin Dock
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: usbc1
        face: front
        connector: usb-c
        category: av
        dxMm: 120
        dyMm: 22
        maxSpeedGbps: 10
  - id: kvm-1
    name: 1U Console KVM
    slug: generic-kvm-1u
    uStart: 1
    uHeight: 1
    face: front
    isFullDepth: true
hardware:
  - id: brush-6
    kind: brush-passthrough
    face: both
    uStart: 6
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-sfp-copper
    type: cat6a-utp
    from: sw-edge:sfp1
    to: patch-1:p1
    fromAdapter: "sfp+-to-rj45"
    label: 10G Copper Uplink
  - id: c-usbc-hdmi
    type: hdmi
    from: dock-1:usbc1
    to: kvm-1:hdmi1
    viaPassthroughId: brush-6
    fromAdapter: usb-c-to-hdmi
    label: Dock Display
```

## PCIe Add-In Cards & Storage Slots

A 2U GPU/compute node with a full-height **2-slot GPU** (`generic-gpu-2slot`), a low-profile **dual-port 10G SFP+ NIC** (`generic-nic-2x10g-sfp+`), cabled add-in card ports (`srv-gpu:slot-3/sfp1` and `srv-gpu:slot-1/hdmi1`), and validated 3.5" SAS/SATA storage bays (including a 2.5" SSD mounted with `adapter: 2.5-to-3.5-caddy`) renders cleanly with **0 errors and 0 warnings**.

```rack
name: PCIe Add-In Cards & Validated Storage Slots (Zero Errors)
uTotal: 9
widthMm: 800
devices:
  - id: sw-core
    name: Core 24P Switch
    slug: generic-switch-24p-poe
    uStart: 9
    uHeight: 1
    face: front
    isFullDepth: true
  - id: kvm-1
    name: 1U Console KVM
    slug: generic-kvm-1u
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
  - id: srv-gpu
    name: 2U GPU Compute Node
    slug: generic-server-2u
    uStart: 3
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-3
        slug: generic-nic-2x10g-sfp+
    driveBays:
      formFactor: "3.5"
      count: 12
      rows: 3
      cols: 4
      supportedInterfaces: [sata, sas]
      maxSpeedGbps: 12
      slots:
        - bay: 1
          drive: generic-hdd-3.5-sas
          capacity: 18TB
        - bay: 2
          drive: generic-hdd-3.5-sas
          capacity: 18TB
        - bay: 3
          drive: generic-ssd-2.5-sata
          adapter: 2.5-to-3.5-caddy
          capacity: 1.92TB
        - bay: 4
          populated: false
        - bay: 5
          populated: false
        - bay: 6
          populated: false
        - bay: 7
          populated: false
        - bay: 8
          populated: false
        - bay: 9
          populated: false
        - bay: 10
          populated: false
        - bay: 11
          populated: false
        - bay: 12
          populated: false
  - id: srv-nvme
    name: 1U All-Flash Node
    slug: generic-server-1u
    uStart: 1
    uHeight: 1
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-nic-2x10g-sfp+
    driveBays:
      formFactor: "2.5"
      count: 10
      supportedInterfaces: [nvme, sata]
      maxSpeedGbps: 64
      pcieGen: 4
      pcieLanes: 4
      slots:
        - bay: 1
          drive: generic-ssd-2.5-nvme
          capacity: 3.84TB
        - bay: 2
          drive: generic-ssd-2.5-nvme
          capacity: 3.84TB
        - bay: 9
          populated: false
        - bay: 10
          populated: false
hardware:
  - id: brush-7
    kind: brush-passthrough
    face: both
    uStart: 7
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-gpu-uplink
    type: fiber-om3-om4
    from: srv-gpu:slot-3/sfp1
    to: sw-core:sfp1
    viaPassthroughId: brush-7
    label: 10G Card Uplink
  - id: c-nvme-uplink
    type: dac-twinax
    from: srv-nvme:slot-1/sfp1
    to: sw-core:sfp2
    viaPassthroughId: brush-7
    label: 10G Flash Uplink
  - id: c-gpu-display
    type: hdmi
    from: srv-gpu:slot-1/hdmi1
    to: kvm-1:hdmi1
    label: GPU HDMI
```

## Slot & Drive Validation Errors

Installing a full-height 2-slot GPU into a 1U low-profile slot (`PCIE_HEIGHT_INCOMPATIBLE`, `PCIE_WIDTH_OVERFLOW`), colliding a second card with a 2-slot GPU (`PCIE_SLOT_COLLISION`), and placing a 3.5" HDD or NVMe SSD into a 2.5" SATA-only bay (`DRIVE_FORM_FACTOR_INCOMPATIBLE`, `DRIVE_INTERFACE_INCOMPATIBLE`, `DRIVE_SPEED_MISMATCH`) surface actionable diagnostics automatically.

```rack
name: Slot & Drive Validation Error Demo
uTotal: 6
widthMm: 800
devices:
  - id: srv-bad-1u
    name: 1U Server (Slot & Drive Errors)
    slug: generic-server-1u
    uStart: 5
    uHeight: 1
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
    driveBays:
      formFactor: "2.5"
      count: 4
      supportedInterfaces: [sata]
      maxSpeedGbps: 6
      slots:
        - bay: 1
          drive: generic-hdd-3.5-sata
          capacity: 12TB
        - bay: 2
          drive: generic-ssd-2.5-nvme
          capacity: 3.84TB
        - bay: 3
          populated: false
        - bay: 4
          populated: false
  - id: srv-bad-2u
    name: 2U Server (Multi-Slot Collision)
    slug: generic-server-2u
    uStart: 2
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-2
        slug: generic-nic-2x10g-sfp+
```
