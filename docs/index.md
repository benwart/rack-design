# Rack Design

**Rack Design** is a declarative YAML DSL and browser-native SVG renderer for **EIA-310 19-inch racks** with physical cable routing, bend-radius fillets, front-to-rear brush passthroughs, and TIA-569 channel fill diagnostics.

## Interactive 12U Core Rack Demo

Use the toolbar below to switch views (**Front**, **Rear**, **Left**, **Right**, **Side-by-Side**, **4-Wide**, **2x2**, **1x2 Stacked**, and **1x4 Stacked**) or hide individual semantic layers (**Data**, **Power**, **Video**, **Audio**, **Lighting**, **Cable Mgmt**, **Rails/CMA**, **Accessories**, **Panels**, **Doors**, **Labels**, and **Diagnostics**); hidden layers appear as removable chips in the bar.

```rack
schemaVersion: "2.0.0"
name: Core Lab 12U (800mm)
model: generic-open-cabinet
uTotal: 12
widthMm: 800
depthMm: 1000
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
  - id: kvm-1
    name: 1U Console KVM
    slug: generic-kvm-1u
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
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
        - bay: 2
          capacity: 3.84TB
        - bay: 3
          capacity: 3.84TB
        - bay: 4
          capacity: 3.84TB
        - bay: 5
          capacity: 3.84TB
        - bay: 6
          capacity: 3.84TB
        - bay: 7
          capacity: 3.84TB
        - bay: 8
          capacity: 3.84TB
        - bay: 9
          populated: false
        - bay: 10
          populated: false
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
      slots:
        - bay: 1
          capacity: 18TB
        - bay: 2
          capacity: 18TB
        - bay: 3
          capacity: 18TB
        - bay: 4
          capacity: 18TB
        - bay: 5
          capacity: 18TB
        - bay: 6
          capacity: 18TB
        - bay: 7
          capacity: 18TB
        - bay: 8
          capacity: 18TB
        - bay: 9
          capacity: 18TB
        - bay: 10
          capacity: 18TB
        - bay: 11
          populated: false
        - bay: 12
          populated: false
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
    label: Front-to-Rear Brush
  - id: duct-9
    kind: finger-duct
    face: front
    uStart: 9
    uHeight: 1
    areaMm2: 1400
    label: Horizontal Finger Duct
  - id: vduct-left
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 2400
  - id: pdu-0u-right
    kind: pdu-0u
    face: rear
    side: right
  - id: velcro-left
    kind: velcro
    face: front
    side: left
  - id: cma-6
    kind: rails-cma
    face: rear
    uStart: 6
    uHeight: 1
  - id: led-top
    kind: lighting
    face: front
    side: top
cables:
  - id: c-patch-1
    type: cat6
    from: patch-1:p1
    to: sw-core:eth1
    label: Patch 1
  - id: c-patch-2
    type: cat6
    from: patch-1:p2
    to: sw-core:eth2
    label: Patch 2
  - id: c-app-nic1
    type: cat6a-shielded
    from: sw-core:eth3
    to: srv-app:nic1
    viaPassthroughId: brush-11
    onCma: true
    label: App NIC1
  - id: c-storage-sfp1
    type: fiber-om3-om4
    from: sw-core:sfp1
    to: srv-storage:sfp1
    viaPassthroughId: brush-11
    label: 10G OM4
  - id: c-kvm-vga
    type: vga
    from: kvm-1:vga-console
    to: srv-app:vga-rear
    label: KVM VGA
  - id: c-pwr-app
    type: power-ac
    from: pdu-rear:out1
    to: srv-app:psu1
    gaugeAwg: 14
    label: App PSU1
  - id: c-pwr-storage
    type: power-ac
    from: pdu-rear:out2
    to: srv-storage:psu1
    gaugeAwg: 14
    label: Storage PSU1
```

## Key Capabilities

- **EIA-310 Geometry**: Exact 44.45 mm U-height, 482.6 mm panel width, 600 mm and 800 mm cabinets.
- **Physical Cable Routing**: Orthogonal corridor routing, interval-graph track packing, SVG arc bend-radius fillets, and front-to-rear brush passthrough portal markers.
- **TIA-569 Diagnostics**: Automatic channel fill warnings above 40% cross-sectional fill and bend-radius violation alerts.
- **Zero-Backend Browser Rendering**: Runs directly in the browser as a self-contained ES module with strict SVG sanitization and zero `innerHTML`.
