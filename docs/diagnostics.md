# Errors & Warnings

This page demonstrates Rack Design's live validation diagnostics — including TIA-569 channel fill and bend-radius warnings, connector compatibility errors, PCIe and drive bay mismatches, sub-width and carrier tray violations, rack shelf clearance collisions, and enclosure depth checks. For valid, diagnostic-free rack configurations, see [Examples](examples.md).

## 600 mm Cabinet with TIA-569 Fill & Bend-Radius Warnings

Narrow 600 mm cabinets have limited side channel width. When several thick shielded Cat6A cables share a small vertical duct (`areaMm2: 120`), the router flags both **TIA-569 >40% fill warnings** and **bend-radius violation warnings** in the `diagnostics` SVG layer and the diagnostics panel below the diagram.

```rack
schemaVersion: "1.1.0"
name: Compact 600mm Rack (Fill & Bend-Radius Warning Demo)
model: generic-open-cabinet
uTotal: 8
widthMm: 600
depthMm: 1000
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

## Connector Compatibility Validation Errors

Plugging incompatible cable types into ports without a valid adapter — such as an AC power cord (`power-ac`) into an `rj45` Ethernet port, or an `hdmi` cable into a `usb-c` port — emits `PORT_CABLE_INCOMPATIBLE` error diagnostics in both the SVG `diagnostics` layer and the panel below.

```rack
schemaVersion: "1.1.0"
name: Connector Compatibility Error Demo
model: generic-open-cabinet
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

## Slot & Drive Validation Errors

Installing a full-height 2-slot GPU into a 1U low-profile slot (`PCIE_HEIGHT_INCOMPATIBLE`, `PCIE_WIDTH_OVERFLOW`), colliding a second card with a 2-slot GPU (`PCIE_SLOT_COLLISION`), and placing a 3.5" HDD or NVMe SSD into a 2.5" SATA-only bay (`DRIVE_FORM_FACTOR_INCOMPATIBLE`, `DRIVE_INTERFACE_INCOMPATIBLE`, `DRIVE_SPEED_MISMATCH`) surface actionable diagnostics automatically.

```rack
schemaVersion: "1.1.0"
name: Slot & Drive Validation Error Demo
model: generic-open-cabinet
uTotal: 6
widthMm: 800
depthMm: 1000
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

## Sub-Width & Carrier Tray Validation Errors

Exceeding the 19" clear opening (`DEVICE_WIDTH_OVERFLOW`), placing a second switch next to a full-width `extended-ear` kit (`DEVICE_HORIZONTAL_COLLISION`), mounting a sub-width switch without a `mountKit` (`DEVICE_UNSUPPORTED_MOUNT`), and installing incompatible, oversized, or colliding modules (`MODULE_FORM_FACTOR_INCOMPATIBLE`, `MODULE_SIZE_OVERFLOW`, `MODULE_BAY_COLLISION`) surface diagnostics automatically.

```rack
schemaVersion: "1.1.0"
name: Sub-Width & Carrier Tray Error Demo
model: generic-open-cabinet
uTotal: 6
widthMm: 800
devices:
  - id: sw-overflow
    name: Overflow Switch
    slug: generic-switch-16p-compact
    uStart: 6
    uHeight: 1
    face: front
    xOffsetMm: 200
    mountKit: rack-ears
  - id: sw-ext
    name: Extended-Ear Switch
    slug: generic-switch-16p-compact
    uStart: 5
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear
  - id: sw-collide
    name: Colliding Half Switch
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: right
    mountKit: rack-ears
  - id: sw-bare
    name: Unmounted Half Switch
    slug: generic-switch-8p-halfwidth
    uStart: 4
    uHeight: 1
    face: front
    align: left
  - id: kvm-tray-bad
    name: 1U Tray (Module Errors)
    slug: generic-1u-module-tray-4bay
    uStart: 2
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        name: Incompatible Blade
        formFactor: blade-full
        widthMm: 95
      - bay: bay-2
        name: Oversized Module
        formFactor: compact-kvm
        widthMm: 140
      - bay: bay-3
        slug: generic-mini-kvm
        name: KVM-A
      - bay: bay-3
        slug: generic-mini-compute
        name: Colliding Compute
```

## Rack Shelf Validation Errors

Placing a `50 mm` tall mini desktop on a 1U shelf with only `41.45 mm` usable clearance (`SHELF_HEIGHT_OVERFLOW`), overlapping two items horizontally on the same shelf (`SHELF_ITEM_COLLISION`), and mounting another rack device inside a shelf's reserved upper `clearanceU` headroom (`SHELF_CLEARANCE_COLLISION`) surface actionable error diagnostics automatically.

```rack
schemaVersion: "1.1.0"
name: Rack Shelf Validation Errors
model: generic-open-cabinet
uTotal: 6
widthMm: 800
devices:
  - id: shelf-1u-overflow
    name: 1U Shelf (Height Overflow)
    slug: generic-1u-shelf
    uStart: 6
    uHeight: 1
    face: front
    shelfItems:
      - id: tall-mini
        slug: generic-mini-desktop-tall
        name: 50mm Tall Mini
  - id: shelf-2u-collide
    name: 2U Shelf (Item Collision)
    slug: generic-2u-shelf
    uStart: 3
    uHeight: 2
    face: front
    shelfItems:
      - id: mini-a
        slug: generic-mini-desktop
        name: Mini A
        xOffsetMm: 20
      - id: mini-b
        slug: generic-mini-desktop
        name: Mini B
        xOffsetMm: 140
  - id: shelf-clearance
    name: 1U Shelf (2U Headroom)
    slug: generic-1u-shelf
    uStart: 1
    uHeight: 1
    face: front
    shelf:
      clearanceU: 2
    shelfItems:
      - id: tall-ok
        slug: generic-mini-desktop-tall
        name: Tall Mini
  - id: sw-intruder
    name: Intruding Switch (U2)
    slug: generic-switch-24p-poe
    uStart: 2
    uHeight: 1
    face: front
```

## Depth Validation Errors

Mounting a `740 mm` deep 2U server inside an `800 mm` open cabinet (`usableDepthMm: 720`) triggers `DEVICE_DEPTH_EXCEEDS_RACK`, while a `710 mm` deep 1U server fits physically but overflows usable depth once rear cable boot clearance is added (`CABLE_DEPTH_CLEARANCE_EXCEEDED`). Both diagnostics render directly on the `4-wide` side elevations.

```rack
schemaVersion: "1.1.0"
name: Depth Validation Errors (4-Wide)
model: generic-open-cabinet
uTotal: 6
widthMm: 800
view: 4-wide
devices:
  - id: srv-deep
    name: 2U Server (740mm > 720mm Usable)
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
  - id: srv-tight
    name: 1U Server (710mm + Rear Boot)
    slug: generic-server-1u
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pdu-rear
    name: Rear 1U PDU
    slug: generic-pdu-1u
    uStart: 1
    uHeight: 1
    face: rear
cables:
  - id: c-tight-pwr
    type: power-ac
    from: pdu-rear:out1
    to: srv-tight:psu1
    label: Tight Rear Power
```
