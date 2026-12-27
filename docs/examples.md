# Examples & Diagnostics

This page demonstrates TIA-569 channel fill diagnostics, bend-radius checks, and the routing difference between **600 mm** and **800 mm** wide cabinets.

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

## 800 mm Cabinet with Dedicated Vertical Ducts

Upgrading to an **800 mm** cabinet provides generous vertical ducts on both sides, keeping channel fill well below the 40% TIA-569 threshold while separating power on the right from data on the left.

```rack
schemaVersion: "1.1.0"
name: Spacious 800mm Rack (Clean Fill)
model: generic-open-cabinet
uTotal: 8
widthMm: 800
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

## Cable Adapters Resolving Connector Mismatches

Adding `fromAdapter: usb-c-to-hdmi` and `fromAdapter: "sfp+-to-rj45"` bridges the port connectors to the cables, clearing `PORT_CABLE_INCOMPATIBLE` errors and rendering inline **ADP** coupler badges with hover tooltips.

```rack
schemaVersion: "1.1.0"
name: Cable Adapters Demo (Zero Errors)
model: generic-open-cabinet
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
schemaVersion: "1.1.0"
name: PCIe Add-In Cards & Validated Storage Slots (Zero Errors)
model: generic-open-cabinet
uTotal: 9
widthMm: 800
depthMm: 1000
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

## Sub-Width Devices & Carrier Trays

Compact networking gear (`325 mm` switch with an `extended-ear` mount kit), two `210 mm` half-width switches sharing a single 1U with `rack-ears`, and a 1U 4-bay modular carrier tray (`generic-1u-module-tray-4bay`) populated with `generic-mini-kvm` and `generic-mini-compute` modules with live cable routing to `<deviceId>:<bayId>/<portId>` ports.

```rack
schemaVersion: "1.1.0"
name: Sub-Width & Carrier Tray Rack (800mm)
model: generic-open-cabinet
uTotal: 6
widthMm: 800
depthMm: 1000
devices:
  - id: sw-compact
    name: Compact 16P Switch
    slug: generic-switch-16p-compact
    uStart: 6
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear
  - id: sw-half-a
    name: Half Switch A
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: left
    mountKit: rack-ears
  - id: sw-half-b
    name: Half Switch B
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: right
    mountKit: rack-ears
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
        slug: generic-mini-kvm
        name: KVM-02
      - bay: bay-3
        slug: generic-mini-compute
        name: Edge-01
  - id: srv-edge
    name: Edge Server 01 (1U)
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
hardware:
  - id: brush-3
    kind: brush-passthrough
    face: both
    uStart: 3
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-uplink-a
    type: cat6
    from: sw-compact:eth1
    to: sw-half-a:eth1
    label: Uplink A
  - id: c-uplink-b
    type: cat6
    from: sw-compact:eth8
    to: sw-half-b:eth8
    label: Uplink B
  - id: c-kvm1-eth
    type: cat6
    from: kvm-tray:bay-1/eth0
    to: sw-half-a:eth2
    label: KVM-01 Net
  - id: c-kvm2-eth
    type: cat6
    from: kvm-tray:bay-2/eth0
    to: sw-half-b:eth2
    label: KVM-02 Net
  - id: c-edge-eth
    type: cat6a-utp
    from: kvm-tray:bay-3/eth0
    to: sw-compact:eth16
    label: Edge-01 Net
  - id: c-kvm1-usb
    type: usb
    from: kvm-tray:bay-1/usb0
    to: srv-edge:usb-front
    label: KVM-01 USB
  - id: c-pwr-srv
    type: power-ac
    from: pdu-rear:out1
    to: srv-edge:psu1
    gaugeAwg: 14
    label: Edge PSU1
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

## 42U Full-Stack Datacenter Rack

A complete full-height 42U 800mm datacenter cabinet organized bottom-to-top: 4U online UPS and dual 1U/0U PDUs at the bottom, 4U 24-bay SAS JBOD and 2U storage server cabled via Mini-SAS (`sata-sas`), GPU and NVMe compute nodes with PCIe cards and rear sliding CMAs in the middle, and edge routing, 48P core switching, compact OOB switching with an extended-ear mount kit, patch panel, and 4-bay IP-KVM carrier tray at the top.

```rack
schemaVersion: "1.1.0"
name: Production 42U Full-Stack Datacenter Rack (800mm)
model: generic-42u-solid-rack
uTotal: 42
widthMm: 800
depthMm: 1200
devices:
  - id: rtr-edge
    name: Enterprise Edge Router
    slug: generic-router-1u
    uStart: 42
    uHeight: 1
    face: front
    isFullDepth: true
  - id: patch-top
    name: 24P Cat6A Patch Panel
    slug: generic-patch-panel-24p
    uStart: 40
    uHeight: 1
    face: front
  - id: sw-core
    name: Core 48P Aggregation Switch
    slug: generic-switch-48p
    uStart: 39
    uHeight: 1
    face: front
    isFullDepth: true
  - id: sw-oob
    name: OOB 16P Compact Switch
    slug: generic-switch-16p-compact
    uStart: 37
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear
  - id: kvm-tray
    name: 1U 4-Bay IP-KVM Carrier Tray
    slug: generic-1u-module-tray-4bay
    uStart: 36
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        slug: generic-mini-kvm
        name: KVM-GPU
      - bay: bay-2
        slug: generic-mini-kvm
        name: KVM-STR
      - bay: bay-3
        slug: generic-mini-compute
        name: Bastion
  - id: srv-gpu-01
    name: GPU Compute Node 01 (2U)
    slug: generic-server-2u
    uStart: 31
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-3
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
        - bay: 3
          drive: generic-ssd-2.5-nvme
          capacity: 3.84TB
        - bay: 4
          drive: generic-ssd-2.5-nvme
          capacity: 3.84TB
        - bay: 9
          populated: false
        - bay: 10
          populated: false
  - id: srv-app-01
    name: App Compute Node 01 (2U)
    slug: generic-server-2u
    uStart: 28
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-nic-2x10g-sfp+
  - id: srv-web-01
    name: Web Server 01 (1U)
    slug: generic-server-1u
    uStart: 25
    uHeight: 1
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-nic-2x10g-sfp+
  - id: srv-web-02
    name: Web Server 02 (1U)
    slug: generic-server-1u
    uStart: 23
    uHeight: 1
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-nic-2x10g-sfp+
  - id: srv-storage
    name: Storage Head 01 (2U)
    slug: generic-server-2u
    uStart: 14
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-hba-2x-minisas
      - slot: slot-3
        slug: generic-nic-2x10g-sfp+
    driveBays:
      formFactor: "3.5"
      count: 12
      rows: 3
      cols: 4
      supportedInterfaces: [sas, sata]
      maxSpeedGbps: 12
      slots:
        - bay: 1
          drive: generic-hdd-3.5-sas
          capacity: 18TB
        - bay: 2
          drive: generic-hdd-3.5-sas
          capacity: 18TB
        - bay: 11
          populated: false
        - bay: 12
          populated: false
  - id: jbod-01
    name: 4U 24-Bay SAS JBOD Shelf
    slug: generic-jbod-4u
    uStart: 9
    uHeight: 4
    face: front
    isFullDepth: true
  - id: pdu-rear-a
    name: Rear Switched PDU A
    slug: generic-pdu-1u
    uStart: 6
    uHeight: 1
    face: rear
  - id: pdu-rear-b
    name: Rear Switched PDU B
    slug: generic-pdu-1u
    uStart: 5
    uHeight: 1
    face: rear
  - id: ups-main
    name: 4U Online UPS (6kVA)
    slug: generic-ups-4u
    uStart: 1
    uHeight: 4
    face: front
    isFullDepth: true
hardware:
  - id: duct-41
    kind: finger-duct
    face: front
    uStart: 41
    uHeight: 1
    areaMm2: 1800
    label: Top Finger Duct
  - id: brush-38
    kind: brush-passthrough
    face: both
    uStart: 38
    uHeight: 1
    areaMm2: 2400
    label: Upper Brush Passthrough
  - id: duct-35
    kind: finger-duct
    face: front
    uStart: 35
    uHeight: 1
    areaMm2: 1800
    label: Mgmt Finger Duct
  - id: cma-25
    kind: rails-cma
    face: rear
    uStart: 25
    uHeight: 1
  - id: cma-23
    kind: rails-cma
    face: rear
    uStart: 23
    uHeight: 1
  - id: brush-20
    kind: brush-passthrough
    face: both
    uStart: 20
    uHeight: 1
    areaMm2: 2400
    label: Mid Brush Passthrough
  - id: vduct-front-l
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 3600
    label: Front Data Duct
  - id: vduct-front-r
    kind: vertical-duct
    face: front
    side: right
    areaMm2: 3600
    label: Front Fiber Duct
  - id: pdu-0u-l
    kind: pdu-0u
    face: rear
    side: left
    label: 0U PDU A
  - id: pdu-0u-r
    kind: pdu-0u
    face: rear
    side: right
    label: 0U PDU B
  - id: led-top
    kind: lighting
    face: front
    side: top
cables:
  - id: c-patch-1
    type: cat6
    from: patch-top:p1
    to: sw-core:eth1
    label: Patch 1
  - id: c-patch-2
    type: cat6
    from: patch-top:p2
    to: sw-core:eth2
    label: Patch 2
  - id: c-edge-core
    type: dac-twinax
    from: rtr-edge:sfp1
    to: sw-core:sfp4
    label: 10G Core DAC
  - id: c-core-oob
    type: dac-twinax
    from: sw-core:sfp2
    to: sw-oob:sfp1
    label: 10G OOB DAC
  - id: c-kvm1-net
    type: cat6
    from: kvm-tray:bay-1/eth0
    to: sw-oob:eth1
    label: KVM-GPU Net
  - id: c-kvm2-net
    type: cat6
    from: kvm-tray:bay-2/eth0
    to: sw-oob:eth2
    label: KVM-STR Net
  - id: c-bastion-net
    type: cat6a-utp
    from: kvm-tray:bay-3/eth0
    to: sw-oob:eth3
    label: Bastion Net
  - id: c-gpu-uplink
    type: fiber-om3-om4
    from: srv-gpu-01:slot-3/sfp1
    to: sw-core:sfp3
    viaPassthroughId: brush-38
    label: GPU 10G OM4
  - id: c-app-uplink
    type: fiber-om3-om4
    from: srv-app-01:slot-1/sfp1
    to: sw-core:sfp1
    viaPassthroughId: brush-38
    label: App 10G OM4
  - id: c-storage-uplink
    type: fiber-om3-om4
    from: srv-storage:slot-3/sfp1
    to: sw-oob:sfp2
    viaPassthroughId: brush-20
    label: Storage 10G OM4
  - id: c-web1-mgmt
    type: cat6a-utp
    from: srv-web-01:nic1
    to: sw-oob:eth5
    viaPassthroughId: brush-20
    onCma: true
    label: Web01 NIC1
  - id: c-gpu-kvm
    type: hdmi
    from: srv-gpu-01:slot-1/hdmi1
    to: kvm-tray:bay-1/hdmi0
    viaPassthroughId: brush-38
    label: GPU KVM HDMI
  - id: c-jbod-sas1
    type: sata-sas
    from: srv-storage:slot-1/sas1
    to: jbod-01:sas1
    label: SAS-3 Link A
  - id: c-jbod-sas2
    type: sata-sas
    from: srv-storage:slot-1/sas2
    to: jbod-01:sas2
    label: SAS-3 Link B
  - id: c-pwr-gpu-a
    type: power-ac
    from: pdu-rear-a:out1
    to: srv-gpu-01:psu1
    gaugeAwg: 14
    label: GPU PSU1
  - id: c-pwr-str-a
    type: power-ac
    from: pdu-rear-a:out2
    to: srv-storage:psu1
    gaugeAwg: 14
    label: Storage PSU1
  - id: c-pwr-jbod-a
    type: power-ac
    from: pdu-rear-a:out3
    to: jbod-01:psu1
    gaugeAwg: 14
    label: JBOD PSU1
  - id: c-pwr-gpu-b
    type: power-ac
    from: pdu-rear-b:out1
    to: srv-gpu-01:psu2
    gaugeAwg: 14
    label: GPU PSU2
  - id: c-pwr-str-b
    type: power-ac
    from: pdu-rear-b:out2
    to: srv-storage:psu2
    gaugeAwg: 14
    label: Storage PSU2
  - id: c-pwr-jbod-b
    type: power-ac
    from: pdu-rear-b:out3
    to: jbod-01:psu2
    gaugeAwg: 14
    label: JBOD PSU2
  - id: c-ups-pdu-a
    type: power-ac
    from: ups-main:out1
    to: pdu-rear-a:inlet
    gaugeAwg: 12
    label: UPS -> PDU A
  - id: c-ups-pdu-b
    type: power-ac
    from: ups-main:out2
    to: pdu-rear-b:inlet
    gaugeAwg: 12
    label: UPS -> PDU B
```

## Rack Shelves & Desktop Devices

Open rack shelves render bottom mounting support ears, a solid metal deck, and open-air usable headroom above the deck. Here a **2U four-post shelf** (`85.9 mm` usable vertical clearance) holds a `50 mm` tall mini desktop (`generic-mini-desktop-tall`) side-by-side with an ISP modem (`generic-isp-modem`), while a **1U cantilever shelf** (`41.45 mm` usable clearance) holds a `36 mm` low-profile mini desktop (`generic-mini-desktop`), with live rear Ethernet and power cabling to `<shelfId>:<itemId>/<portId>` ports and **0 errors, 0 warnings**.

```rack
schemaVersion: "1.1.0"
name: Rack Shelves & Desktop Devices (Zero Errors)
model: generic-open-cabinet
uTotal: 10
widthMm: 800
devices:
  - id: sw-core
    name: Core 24P Switch
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
    isFullDepth: true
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
        name: ISP Fiber ONT
  - id: shelf-1u
    name: 1U Cantilever Shelf
    slug: generic-1u-shelf
    uStart: 3
    uHeight: 1
    face: front
    shelfItems:
      - id: mini-low
        slug: generic-mini-desktop
        name: Mini Desktop
  - id: pdu-rear
    name: Rear 1U PDU
    slug: generic-pdu-1u
    uStart: 1
    uHeight: 1
    face: rear
hardware:
  - id: brush-8
    kind: brush-passthrough
    face: both
    uStart: 8
    uHeight: 1
    areaMm2: 1800
  - id: vduct-left
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 3600
    label: Data Duct
cables:
  - id: c-mini-tall-eth
    type: cat6a-utp
    from: shelf-2u:mini-tall/eth0
    to: sw-core:eth1
    viaPassthroughId: brush-8
    label: Tall Mini 10G
  - id: c-modem-eth
    type: cat6a-utp
    from: shelf-2u:modem-1/eth0
    to: sw-core:eth2
    viaPassthroughId: brush-8
    label: ISP 2.5G
  - id: c-mini-low-eth
    type: cat6a-utp
    from: shelf-1u:mini-low/eth0
    to: sw-core:eth3
    viaPassthroughId: brush-8
    label: Mini 10G
  - id: c-mini-tall-pwr
    type: power-ac
    from: pdu-rear:out1
    to: shelf-2u:mini-tall/psu0
    label: Tall Mini AC
  - id: c-modem-pwr
    type: power-ac
    from: pdu-rear:out2
    to: shelf-2u:modem-1/psu0
    label: Modem AC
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

## Modular Keystone Patch Panel

A 1U **24-bay blank keystone patch panel** (`ubiquiti-uacc-rack-panel-patch-blank-24`) uses dual-face (`face: "both"`) module bays so installed jacks appear on both the front and rear views. Using bay range shorthand, bays `ks-1`–`ks-12` are populated with a 12-pack of Cat6 RJ45 keystones (`keystone-cat6-rj45`), bays `ks-13`–`ks-16` hold blank inserts (`keystone-blank`), and bays `ks-17`–`ks-24` remain empty for future expansion — with clean front patch cords and rear structured runs and **0 errors, 0 warnings**.

```rack
schemaVersion: "1.1.0"
name: Modular 24-Bay Keystone Patch Panel (800mm)
model: generic-open-cabinet
uTotal: 6
widthMm: 800
depthMm: 1000
devices:
  - id: sw-core
    name: Core 24P Switch
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pp-keystone
    name: 24-Port Blank Keystone Panel
    slug: ubiquiti-uacc-rack-panel-patch-blank-24
    uStart: 5
    uHeight: 1
    face: front
    modules:
      - bays: "ks-1..ks-12"
        slug: keystone-cat6-rj45
      - bays: "ks-13..ks-16"
        slug: keystone-blank
  - id: srv-app
    name: App Server 01 (1U)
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
  - id: c-patch-1
    type: cat6
    from: pp-keystone:ks-1/front
    to: sw-core:eth1
    label: Front Patch 1
  - id: c-patch-2
    type: cat6
    from: pp-keystone:ks-2/front
    to: sw-core:eth2
    label: Front Patch 2
  - id: c-rear-1
    type: cat6
    from: pp-keystone:ks-1/rear
    to: srv-app:nic1
    label: Structured NIC1
  - id: c-rear-2
    type: cat6
    from: pp-keystone:ks-2/rear
    to: srv-app:nic2
    label: Structured NIC2
  - id: c-pwr-srv
    type: power-ac
    from: pdu-rear:out1
    to: srv-app:psu1
    label: App Server AC
```

## Enclosed Rack with 4-Wide & 2x2 Side Views

This example starts from `model: generic-42u-solid-rack` (trimmed to `12U`, `800 mm` wide, `1000 mm` deep) and layers inline `enclosure` overrides: a lockable **mesh** front door, split **perforated** rear doors, **solid** left and right side panels, and a **solid** top panel with 4x 120 mm exhaust fans. Toggle **Panels** and **Doors** in the toolbar to inspect how top-z enclosure layers cover interior hardware and cables on `2x2` and `4-wide` views, with **0 errors and 0 warnings**.

```rack
schemaVersion: "1.1.0"
name: Enclosed 12U Rack (2x2 Multi-View)
model: generic-42u-solid-rack
uTotal: 12
widthMm: 800
depthMm: 1000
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
devices:
  - id: patch-1
    name: 24P Cat6A Patch Panel
    slug: generic-patch-panel-24p
    uStart: 12
    uHeight: 1
    face: front
  - id: sw-core
    name: Core 24P PoE Switch
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
    isFullDepth: true
  - id: srv-app
    name: App Server 01 (1U)
    slug: generic-server-1u
    uStart: 7
    uHeight: 1
    face: front
    isFullDepth: true
  - id: srv-storage
    name: Storage Node 01 (2U)
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
  - id: pdu-rear
    name: Rear 1U Switched PDU
    slug: generic-pdu-1u
    uStart: 3
    uHeight: 1
    face: rear
  - id: ups-1
    name: 2U Online UPS
    slug: generic-ups-2u
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
hardware:
  - id: brush-11
    kind: brush-passthrough
    face: both
    uStart: 11
    uHeight: 1
    areaMm2: 1800
  - id: cma-7
    kind: rails-cma
    face: rear
    uStart: 7
    uHeight: 1
cables:
  - id: c-patch-1
    type: cat6
    from: patch-1:p1
    to: sw-core:eth1
    label: Patch 1
  - id: c-app-nic1
    type: cat6a-utp
    from: sw-core:eth2
    to: srv-app:nic1
    viaPassthroughId: brush-11
    onCma: true
    label: App NIC1
  - id: c-storage-sfp1
    type: fiber-om3-om4
    from: sw-core:sfp1
    to: srv-storage:sfp1
    viaPassthroughId: brush-11
    label: Storage 10G
  - id: c-pwr-app
    type: power-ac
    from: pdu-rear:out1
    to: srv-app:psu1
    label: App PSU1
  - id: c-pwr-storage
    type: power-ac
    from: pdu-rear:out2
    to: srv-storage:psu1
    label: Storage PSU1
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

## High-Speed 400G, Redundant DC Power & PTP Timing Rack

This example combines high-speed optical and twinax uplinks (`sfp28`, `qsfp28`, `qsfp-dd` over `fiber-om3-om4` and `dac-twinax`), redundant DC power (`usp-rps` and `dc-barrel` over `power-dc`), PTPv2 GNSS timing (`sma` and `bnc` over `coax`), device-level `power` and thermal metadata, port `direction` (`input` / `output`), and rear hot-swap `psu` and `fan` module bays — rendering cleanly with **0 errors and 0 warnings**.

```rack
schemaVersion: "1.1.0"
name: Enterprise Core & PTP Timing Rack (800mm)
model: generic-open-cabinet
uTotal: 10
widthMm: 800
depthMm: 1000
devices:
  - id: sw-spine
    name: 400G Spine Aggregation Switch
    uStart: 10
    uHeight: 1
    face: front
    isFullDepth: true
    depthMm: 450
    power:
      maxPowerWatts: 650
      poeBudgetWatts: 0
      psuCount: 2
      psuRedundant: true
      psuHotSwap: true
      heatDissipationBtuHr: 2218
      upsBatteryBackup: false
    ports:
      - portId: qsfpdd1
        face: front
        connector: qsfp-dd
        category: data
        direction: bidirectional
        maxSpeedGbps: 400
        dxMm: 360
        dyMm: 22
      - portId: qsfp28-1
        face: front
        connector: qsfp28
        category: data
        direction: bidirectional
        maxSpeedGbps: 100
        dxMm: 390
        dyMm: 22
      - portId: sfp28-1
        face: front
        connector: sfp28
        category: data
        direction: bidirectional
        maxSpeedGbps: 25
        dxMm: 420
        dyMm: 22
      - portId: rps-in
        face: rear
        connector: usp-rps
        category: power
        direction: input
        maxPowerWatts: 950
        dxMm: 380
        dyMm: 22
    moduleBays:
      - id: psu-1
        face: rear
        bayKind: psu
        hotSwappable: true
        xOffsetMm: 18
        yOffsetMm: 6
        widthMm: 82
        heightMm: 32
        acceptedFormFactors: [psu-1u]
      - id: psu-2
        face: rear
        bayKind: psu
        hotSwappable: true
        xOffsetMm: 108
        yOffsetMm: 6
        widthMm: 82
        heightMm: 32
        acceptedFormFactors: [psu-1u]
      - id: fan-1
        face: rear
        bayKind: fan
        hotSwappable: true
        xOffsetMm: 204
        yOffsetMm: 6
        widthMm: 52
        heightMm: 32
        acceptedFormFactors: [fan-1u]
      - id: fan-2
        face: rear
        bayKind: fan
        hotSwappable: true
        xOffsetMm: 262
        yOffsetMm: 6
        widthMm: 52
        heightMm: 32
        acceptedFormFactors: [fan-1u]
  - id: sw-leaf
    name: 25G/100G PoE Leaf Switch
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
    depthMm: 400
    power:
      maxPowerWatts: 820
      poeBudgetWatts: 720
      psuCount: 2
      psuRedundant: true
      psuHotSwap: true
      heatDissipationBtuHr: 2798
      upsBatteryBackup: false
    ports:
      - portId: qsfp28-1
        face: front
        connector: qsfp28
        category: data
        direction: bidirectional
        maxSpeedGbps: 100
        dxMm: 390
        dyMm: 22
      - portId: sfp28-1
        face: front
        connector: sfp28
        category: data
        direction: bidirectional
        maxSpeedGbps: 25
        dxMm: 420
        dyMm: 22
      - portId: rps-in
        face: rear
        connector: usp-rps
        category: power
        direction: input
        maxPowerWatts: 950
        dxMm: 380
        dyMm: 22
  - id: ptp-gm
    name: PTPv2 GNSS Grandmaster Clock
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
    depthMm: 320
    power:
      maxPowerWatts: 45
      psuCount: 2
      psuRedundant: true
      psuHotSwap: false
      heatDissipationBtuHr: 154
    ports:
      - portId: gnss-in
        face: front
        connector: sma
        category: data
        direction: input
        dxMm: 110
        dyMm: 22
      - portId: pps-out
        face: front
        connector: bnc
        category: data
        direction: output
        dxMm: 145
        dyMm: 22
      - portId: sfp28-ptp
        face: front
        connector: sfp28
        category: data
        direction: bidirectional
        maxSpeedGbps: 25
        dxMm: 420
        dyMm: 22
      - portId: dc-in
        face: rear
        connector: dc-barrel
        category: power
        direction: input
        maxPowerWatts: 60
        dxMm: 390
        dyMm: 22
  - id: av-sync
    name: Broadcast Sync & 400G Media Bridge
    uStart: 4
    uHeight: 1
    face: front
    isFullDepth: true
    depthMm: 300
    ports:
      - portId: pps-in
        face: front
        connector: bnc
        category: data
        direction: input
        dxMm: 145
        dyMm: 22
      - portId: qsfpdd-up
        face: front
        connector: qsfp-dd
        category: data
        direction: bidirectional
        maxSpeedGbps: 400
        dxMm: 360
        dyMm: 22
      - portId: dc-in
        face: rear
        connector: dc-barrel
        category: power
        direction: input
        maxPowerWatts: 90
        dxMm: 390
        dyMm: 22
  - id: rps-dc
    name: Redundant DC Power Shelf (USP-RPS / 48V)
    uStart: 2
    uHeight: 1
    face: rear
    depthMm: 320
    power:
      maxPowerWatts: 1200
      psuCount: 2
      psuRedundant: true
      psuHotSwap: true
      heatDissipationBtuHr: 410
      upsBatteryBackup: true
    ports:
      - portId: rps-out1
        face: rear
        connector: usp-rps
        category: power
        direction: output
        maxPowerWatts: 950
        dxMm: 120
        dyMm: 22
      - portId: rps-out2
        face: rear
        connector: usp-rps
        category: power
        direction: output
        maxPowerWatts: 950
        dxMm: 165
        dyMm: 22
      - portId: dc-out1
        face: rear
        connector: dc-barrel
        category: power
        direction: output
        maxPowerWatts: 120
        dxMm: 220
        dyMm: 22
      - portId: dc-out2
        face: rear
        connector: dc-barrel
        category: power
        direction: output
        maxPowerWatts: 120
        dxMm: 260
        dyMm: 22
hardware:
  - id: vduct-front-l
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 3600
    label: Timing & Coax Duct
  - id: vduct-front-r
    kind: vertical-duct
    face: front
    side: right
    areaMm2: 3600
    label: High-Speed Fiber/DAC Duct
  - id: vduct-rear-r
    kind: vertical-duct
    face: rear
    side: right
    areaMm2: 3600
    label: DC Power Duct
cables:
  - id: c-400g-fiber
    type: fiber-om3-om4
    from: sw-spine:qsfpdd1
    to: av-sync:qsfpdd-up
    label: 400G QSFP-DD OM4
  - id: c-100g-dac
    type: dac-twinax
    from: sw-spine:qsfp28-1
    to: sw-leaf:qsfp28-1
    label: 100G QSFP28 DAC
  - id: c-25g-dac
    type: dac-twinax
    from: sw-leaf:sfp28-1
    to: ptp-gm:sfp28-ptp
    label: 25G SFP28 PTP
  - id: c-1pps-coax
    type: coax
    from: ptp-gm:pps-out
    to: av-sync:pps-in
    label: 1PPS / 10MHz Coax
  - id: c-rps-spine
    type: power-dc
    from: rps-dc:rps-out1
    to: sw-spine:rps-in
    label: Spine USP-RPS
  - id: c-rps-leaf
    type: power-dc
    from: rps-dc:rps-out2
    to: sw-leaf:rps-in
    label: Leaf USP-RPS
  - id: c-dc-ptp
    type: power-dc
    from: rps-dc:dc-out1
    to: ptp-gm:dc-in
    label: Grandmaster DC
  - id: c-dc-av
    type: power-dc
    from: rps-dc:dc-out2
    to: av-sync:dc-in
    label: Media Bridge DC
```

## Serial RS-232 & Unidirectional Optical Cables (Cable Catalog)

Using built-in cable catalog slugs (`generic-usb-c-to-db9-serial-1.8m` and `generic-hdmi-aoc-5m`) inherits `type`, outer diameter, bend radius, connector pairing, and `unidirectional` directionality automatically — connecting a USB-C management console to a `db9` RS-232 port and routing a unidirectional 48 Gbps HDMI Active Optical Cable from a `direction: output` source to a `direction: input` sink with **0 errors and 0 warnings**.

```rack
schemaVersion: "1.1.0"
name: Serial RS-232 & Unidirectional HDMI AOC Showcase (800mm)
model: generic-open-cabinet
uTotal: 8
widthMm: 800
depthMm: 1000
devices:
  - id: serial-hub-1
    name: USB-C Serial Console Server
    uStart: 8
    uHeight: 1
    face: front
    depthMm: 260
    ports:
      - portId: usbc-1
        face: front
        connector: usb-c
        category: av
        direction: bidirectional
        dxMm: 120
        dyMm: 22
  - id: ups-serial-1
    name: Smart UPS (DB9 RS-232)
    uStart: 6
    uHeight: 1
    face: front
    depthMm: 450
    ports:
      - portId: rs232-db9
        face: front
        connector: db9
        category: data
        direction: bidirectional
        dxMm: 120
        dyMm: 22
  - id: media-src-1
    name: 4K60 Media Player
    uStart: 4
    uHeight: 1
    face: front
    depthMm: 300
    ports:
      - portId: hdmi-out
        face: front
        connector: hdmi
        category: av
        direction: output
        maxBandwidthGbps: 48
        dxMm: 340
        dyMm: 22
  - id: kvm-sink-1
    name: 4K60 Matrix Receiver
    uStart: 2
    uHeight: 1
    face: front
    depthMm: 300
    ports:
      - portId: hdmi-in
        face: front
        connector: hdmi
        category: av
        direction: input
        maxBandwidthGbps: 48
        dxMm: 340
        dyMm: 22
hardware:
  - id: vduct-serial-l
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 3600
    label: Serial Data Duct
  - id: vduct-serial-r
    kind: vertical-duct
    face: front
    side: right
    areaMm2: 3600
    label: Optical AV Duct
cables:
  - id: c-serial-db9
    slug: generic-usb-c-to-db9-serial-1.8m
    from: serial-hub-1:usbc-1
    to: ups-serial-1:rs232-db9
    label: UPS RS-232 Serial
  - id: c-hdmi-aoc
    slug: generic-hdmi-aoc-5m
    from: media-src-1:hdmi-out
    to: kvm-sink-1:hdmi-in
    label: 4K60 HDMI AOC (5m)
```

## 0U Port-Bearing PDUs, AC Connectors & Hybrid M.2 / Combo Storage

A 12U 800mm rack combining a **0U vertical port-bearing PDU** (`generic-pdu-0u-24p` with inline `nema-5-20` outlet override), a **2U Online UPS** with full VA/Wh/runtime/voltage/amperage metadata and `nema-l5-30` / `nema-5-20` outlets (`outletBank`, `switched`, `batteryBacked`, `surgeProtected`), a **2U hybrid storage server** with multi-array `driveBays` (front combo `3.5"`/`2.5"` hot-swap bays + rear `m.2` NVMe bays with an explicit bounding box), and a **2U shelf** holding a compact M.2 edge NAS with `manufacturer`, `driveBays`, `power`, and a `c8` figure-8 AC inlet — rendering with **0 errors and 0 warnings**.

```rack
schemaVersion: "1.1.0"
name: 0U PDU, AC Connectors & Hybrid M.2 Storage Showcase (800mm)
model: generic-open-cabinet
uTotal: 12
widthMm: 800
depthMm: 1000
devices:
  - id: nas-hybrid-2u
    name: 2U Hybrid Storage Server
    uStart: 8
    uHeight: 2
    face: front
    isFullDepth: true
    depthMm: 620
    power:
      maxPowerWatts: 420
      psuCount: 2
      psuRedundant: true
      psuHotSwap: true
      heatDissipationBtuHr: 1433
    driveBays:
      - formFactor: "3.5"
        acceptedFormFactors: ["3.5", "2.5"]
        hotSwap: true
        count: 8
        rows: 2
        cols: 4
        face: front
        supportedInterfaces: [sata, sas]
        maxSpeedGbps: 12
        slots:
          - bay: 1
            drive: generic-hdd-3.5-sas
            capacity: 18TB
          - bay: 2
            drive: generic-ssd-2.5-sata
            capacity: 1.92TB
          - bay: 7
            populated: false
          - bay: 8
            populated: false
      - formFactor: "m.2"
        hotSwap: false
        count: 2
        rows: 1
        cols: 2
        face: rear
        dxMm: 48
        dyMm: 14
        widthMm: 80
        heightMm: 18
        supportedInterfaces: [nvme]
        maxSpeedGbps: 64
        pcieGen: 4
        pcieLanes: 4
        slots:
          - bay: 1
            drive: generic-ssd-m2-nvme
            capacity: 2TB
          - bay: 2
            drive: generic-ssd-m2-nvme
            capacity: 2TB
    ports:
      - portId: psu-main
        face: rear
        connector: nema-5-20
        category: power
        direction: input
        maxPowerWatts: 1800
        dxMm: 390
        dyMm: 44.45
  - id: shelf-edge-2u
    name: 2U Edge Storage Shelf
    slug: generic-2u-shelf
    uStart: 5
    uHeight: 2
    face: front
    shelfItems:
      - id: mini-nas-1
        name: Compact M.2 Edge NAS
        manufacturer: Generic
        widthMm: 180
        heightMm: 52
        depthMm: 190
        weightKg: 1.4
        power:
          maxPowerWatts: 65
          heatDissipationBtuHr: 222
        driveBays:
          formFactor: "m.2"
          hotSwap: false
          count: 4
          rows: 1
          cols: 4
          face: front
          supportedInterfaces: [nvme]
          maxSpeedGbps: 64
          pcieGen: 4
          pcieLanes: 4
          slots:
            - bay: 1
              drive: generic-ssd-m2-nvme
              capacity: 4TB
            - bay: 2
              drive: generic-ssd-m2-nvme
              capacity: 4TB
            - bay: 3
              populated: false
            - bay: 4
              populated: false
        ports:
          - portId: psu-c8
            face: rear
            connector: c8
            category: power
            direction: input
            maxPowerWatts: 90
            nx: 0.8
            ny: 0.5
  - id: ups-main-2u
    name: 2U Smart Online UPS (3000 VA)
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
    depthMm: 680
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
    ports:
      - portId: out-l530
        face: rear
        connector: nema-l5-30
        category: power
        direction: output
        maxPowerWatts: 2880
        outletBank: Main
        batteryBacked: true
        surgeProtected: true
        dxMm: 90
        dyMm: 44.45
      - portId: out-520
        face: rear
        connector: nema-5-20
        category: power
        direction: output
        maxPowerWatts: 1920
        outletBank: Group 1
        switched: true
        batteryBacked: true
        surgeProtected: true
        dxMm: 170
        dyMm: 44.45
hardware:
  - id: pdu-0u-pwr
    kind: pdu-0u
    slug: generic-pdu-0u-24p
    face: rear
    side: right
    label: Right 0U Switched PDU
    ports:
      - portId: inlet
        face: rear
        connector: nema-l5-30
        category: power
        direction: input
        maxPowerWatts: 2880
        dxMm: 27.5
        dyMm: 1370.67
        exitDir: left
      - portId: out8
        face: rear
        connector: nema-5-20
        category: power
        direction: output
        maxPowerWatts: 1920
        outletBank: Bank A
        switched: true
        batteryBacked: true
        surgeProtected: true
        dxMm: 27.5
        dyMm: 491.232
cables:
  - id: c-ups-pdu-l530
    type: power-ac
    from: ups-main-2u:out-l530
    to: pdu-0u-pwr:inlet
    label: 30A L5-30 PDU Feed
  - id: c-pdu-nas-520
    type: power-ac
    from: pdu-0u-pwr:out8
    to: nas-hybrid-2u:psu-main
    label: NAS 20A Feed
  - id: c-pdu-edge-c8
    type: power-ac
    from: pdu-0u-pwr:out2
    to: shelf-edge-2u:mini-nas-1/psu-c8
    label: Edge NAS Figure-8 AC
```
