# Errors & Warnings

This page demonstrates Rack Design's live validation diagnostics — including TIA-569 channel fill and bend-radius warnings, connector compatibility errors, PCIe and drive bay mismatches, sub-width and carrier tray violations, rack shelf clearance collisions, and enclosure depth checks. For valid, diagnostic-free rack configurations, see [Examples](examples.md).

## 600 mm Cabinet with TIA-569 Fill & Bend-Radius Warnings

Narrow 600 mm cabinets have limited side channel width. When several thick shielded Cat6A cables share a small vertical duct (`areaMm2: 120`), the router flags both **TIA-569 >40% fill warnings** and **bend-radius violation warnings** in the `diagnostics` SVG layer and the diagnostics panel below the diagram.

```rack
schemaVersion: "2.0.0"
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
schemaVersion: "2.0.0"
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
schemaVersion: "2.0.0"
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
schemaVersion: "2.0.0"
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
schemaVersion: "2.0.0"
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
schemaVersion: "2.0.0"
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

## Pro-AV, Cable Length & Slack Diagnostics Reference

| Code | Severity | Cause | Fix |
| :--- | :---: | :--- | :--- |
| `SIGNAL_LEVEL_MISMATCH` | `error` | Speaker-level cable (`audio-speaker`) or `speakon` port wired directly to a `mic` or `line` port | Connect speaker outputs only to passive loudspeaker loads or speaker-level inputs |
| `IMPEDANCE_MISMATCH` | `warning` | Cable characteristic impedance mismatches port impedance (e.g. 50Ω RF `coax` on 75Ω SDI `bnc`, or non-110Ω cable on AES/EBU) | Match impedance: 75Ω `sdi-3g`/`sdi-12g`/`sync-coax` for video, 50Ω `coax` for RF, 110Ω `audio-aes-ebu` for AES3 |
| `SDI_STANDARD_MISMATCH` | `warning` | Port `sdiStandard` (`6g-sdi`/`12g-sdi`) exceeds the cable's rated SDI standard (e.g. `sdi-3g`) | Upgrade to `sdi-12g` 75Ω coax rated for 12G-SDI bandwidth |
| `DMX_MIC_CABLE_MISMATCH` | `warning` | Standard microphone cable (`audio-xlr`) used on a 120Ω DMX512 / `xlr-5` lighting port | Replace with 120Ω `dmx` cable (ANSI E1.11) to avoid signal reflections |
| `PHANTOM_POWER_HAZARD` | `warning` | Port with `phantomPower48v: true` wired directly to an unbalanced (`ts`/`rca`/`balanced: false`) or AES/EBU digital endpoint | Disable +48V phantom power or insert an isolation transformer / DI box |
| `AES50_UNSHIELDED_WARNING` | `warning` | `avProtocol: "aes50"` port wired with unshielded twisted-pair (`cat6`, `cat6a-utp`, `cat6-slim`) | Use shielded `cat6a-shielded` with `ethercon` shells bonded to chassis ground |
| `BALANCED_UNBALANCED_MISMATCH` | `warning` | Balanced port/cable connected directly to an unbalanced (`ts`/`rca`/`balanced: false`) endpoint without an adapter | Use a balanced-to-unbalanced transformer, DI box, or explicit adapter |
| `CABLE_DISTANCE_EXCEEDED` | `warning` | Explicit cable length exceeds the maximum rated distance for that cable type or protocol (e.g. passive HDMI `> 15 m`, `sdi-12g` `> 80 m`, AES50 `> 80 m`, Cat6/6A `> 100 m`, DMX `> 300 m`) | Shorten the run, switch to active optical (`unidirectional: true`) or fiber (`fiber-os2`, `smpte-fiber`), or add a repeater |
| `CABLE_LENGTH_TOO_SHORT` | `error` | Explicit cable length is shorter than the computed 3D routed path length | Increase explicit `length` / `lengthMm` or omit it to auto-snap to the next commercial length |
| `SERVICE_LOOP_INSUFFICIENT` | `warning` | Explicit cable reaches the destination, but total slack is below the required factory or field service loop | Choose the next commercial ladder step or increase `length` to cover `routedLengthMm + serviceLoopMm` |
| `EXCESS_SLACK_UNMANAGED` | `warning` | Explicit cable has `> 600 mm` excess slack and no eligible slack manager (`slack-spool`, `lacing-bar`, duct, or D-ring) exists on that face | Use a shorter patch cord or add a `slack-spool` / `lacing-bar` / vertical duct on that face |
| `SLACK_BEND_RADIUS_VIOLATION` | `warning` | Allocated slack manager width is narrower than `2 × minBendRadiusMm` for the cable | Move slack to a wider `slack-spool` or vertical duct meeting the cable's minimum bend radius |
| `ZIP_TIE_ON_SENSITIVE_CABLE` | `warning` | Sensitive cable (`cat6*`, fiber, DAC, coax, SDI, SMPTE fiber) passes through a `zip-tie` pinched corridor | Replace `zip-tie` with `velcro` hook-and-loop straps to prevent jacket crushing and return-loss degradation |
| `MISSING_VELCRO_SUPPORT` | `warning` | Explicit excess slack (`> 600 mm`) or `rack.serviceLoopPolicy` is set, but no `velcro`, `lacing-bar`, or `slack-spool` exists on that face | Add `velcro`, `lacing-bar`, or `slack-spool` hardware on the affected rack face |

## Pro-AV Signal & Cabling Hazards

Wiring Pro-AV production equipment with mismatched impedances, under-rated SDI coax, microphone cable on DMX512, unshielded UTP on AES50, +48V phantom power into unbalanced/AES3 endpoints, or speaker-level outputs into line inputs triggers domain-specific AV diagnostics (`SIGNAL_LEVEL_MISMATCH`, `IMPEDANCE_MISMATCH`, `SDI_STANDARD_MISMATCH`, `DMX_MIC_CABLE_MISMATCH`, `PHANTOM_POWER_HAZARD`, `AES50_UNSHIELDED_WARNING`, and `BALANCED_UNBALANCED_MISMATCH`).

```rack
schemaVersion: "2.0.0"
name: Pro-AV Signal & Cabling Hazards Demo
model: generic-open-cabinet
uTotal: 10
widthMm: 800
depthMm: 1000
devices:
  - id: diag-av-rtr
    name: 1U 12G-SDI Router
    slug: generic-av-video-router-1u
    uStart: 10
    uHeight: 1
    face: front
  - id: diag-av-sw
    name: 2U 12G-SDI Switcher
    slug: generic-av-video-switcher-2u
    uStart: 8
    uHeight: 2
    face: front
  - id: diag-av-mix
    name: 3U Audio Mixer
    slug: generic-av-audio-mixer-3u
    uStart: 5
    uHeight: 3
    face: front
  - id: diag-av-dmx
    name: 1U DMX Node
    slug: generic-av-dmx-node-1u
    uStart: 4
    uHeight: 1
    face: front
  - id: diag-av-stage
    name: Custom AV Test Endpoints
    uStart: 2
    uHeight: 1
    face: front
    ports:
      - portId: unbal-out
        face: rear
        connector: xlr-3
        category: audio
        direction: output
        signalLevel: line
        balanced: false
        dxMm: 80
        dyMm: 22
      - portId: dmx-xlr3-in
        face: rear
        connector: xlr-3
        category: lighting
        direction: input
        impedanceOhms: 120
        signalLevel: dmx
        avProtocol: dmx
        dxMm: 140
        dyMm: 22
      - portId: spk-out
        face: rear
        connector: xlr-3
        category: audio
        direction: output
        signalLevel: speaker
        dxMm: 200
        dyMm: 22
      - portId: aes50-peer
        face: rear
        connector: ethercon
        category: data
        avProtocol: aes50
        maxSpeedGbps: 1
        dxMm: 280
        dyMm: 22
cables:
  - id: c-diag-sdi-3g
    type: sdi-3g
    from: diag-av-rtr:sdi-out-1
    to: diag-av-sw:sdi-in-1
    label: 3G Cable on 12G-SDI Port
  - id: c-diag-rf-on-sdi
    type: coax
    from: diag-av-rtr:sdi-out-2
    to: diag-av-sw:sdi-in-2
    label: 50 Ohm RF on 75 Ohm SDI
  - id: c-diag-dmx-mic
    type: audio-xlr
    from: diag-av-mix:out-2
    to: diag-av-stage:dmx-xlr3-in
    label: Mic Cable on DMX Port
  - id: c-diag-spk-line
    type: audio-xlr
    from: diag-av-stage:spk-out
    to: diag-av-sw:audio-in-1
    label: Speaker Level into Line In
  - id: c-diag-phantom-unbal
    type: audio-xlr
    from: diag-av-mix:in-1
    to: diag-av-stage:unbal-out
    label: 48V Phantom + Unbalanced
  - id: c-diag-aes50-utp
    type: cat6a-utp
    from: diag-av-mix:aes50-a
    to: diag-av-stage:aes50-peer
    label: Unshielded UTP on AES50
```

## Cable Length, Service Loop, Slack & Distance Violations

Explicit cable lengths that fall short of the routed path (`CABLE_LENGTH_TOO_SHORT`), leave insufficient connector-replacement service loop (`SERVICE_LOOP_INSUFFICIENT`), create unmanaged excess slack without velcro or spool hardware (`EXCESS_SLACK_UNMANAGED`, `MISSING_VELCRO_SUPPORT`), exceed rated run distance (`CABLE_DISTANCE_EXCEEDED`), or route sensitive copper/fiber through a `zip-tie` corridor (`ZIP_TIE_ON_SENSITIVE_CABLE`) are caught automatically.

```rack
schemaVersion: "2.0.0"
name: Cable Length, Service Loop, Slack & Distance Violations Demo
model: generic-open-cabinet
uTotal: 8
widthMm: 800
depthMm: 1000
serviceLoopPolicy:
  factoryMm: 150
  fieldMm: 350
devices:
  - id: diag-len-patch
    name: 24P Patch Panel
    slug: generic-patch-panel-24p
    uStart: 8
    uHeight: 1
    face: front
  - id: diag-len-sw
    name: Core 24P Switch
    slug: generic-switch-24p-poe
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
hardware:
  - id: diag-len-ziptie
    kind: zip-tie
    face: front
    side: left
    label: Zip-Tie Pinch Point
cables:
  - id: c-diag-too-short
    type: cat6
    from: diag-len-patch:p1
    to: diag-len-sw:eth1
    length: 150mm
    label: Too Short (150mm)
  - id: c-diag-loop-short
    type: cat6
    from: diag-len-patch:p2
    to: diag-len-sw:eth2
    length: 750mm
    serviceLoopMm: 450
    label: Insufficient Service Loop
  - id: c-diag-excess-slack
    type: cat6
    from: diag-len-patch:p3
    to: diag-len-sw:eth3
    length: 3m
    label: Unmanaged Excess Slack
  - id: c-diag-over-dist
    type: cat6a-utp
    from: diag-len-sw:eth24
    to:
      external: true
      label: Far Building MDF
      exit: bottom
      connector: rj45
    length: 125m
    lengthMode: custom
    termination: field
    label: 125m Cat6A (>100m Max)
```

## Unsupported Schema Major Version (`UNSUPPORTED_SCHEMA_MAJOR`)

In `v2.0.0`, explicit `1.x` documents (`schemaVersion: "1.0.0"` or `"1.1.0"`) are rejected at parse time with `UNSUPPORTED_SCHEMA_MAJOR` and a migration hint pointing to `2.0.0` and the archived `v1.1.0` reference.

```rack
schemaVersion: "1.1.0"
name: Legacy v1.1.0 Schema Rejection Demo
uTotal: 4
widthMm: 800
devices:
  - id: sw-legacy
    name: Legacy Switch
    slug: generic-switch-24p-poe
    uStart: 4
    uHeight: 1
    face: front
```

## Physical Port Overlap & Out-of-Bounds Warnings (`PORT_OVERLAP`, `PORT_OUT_OF_BOUNDS`)

All 50 port connectors are validated against their real-world mechanical envelopes in `PORT_STANDARDS` (accounting for `rotationDeg`). Placing two `xlr-3` receptacles (`26.0 × 31.0 mm`) closer than `26.0 mm` center-to-center emits `PORT_OVERLAP`, and placing a port outside the `19"` clear opening (`[15.875, 466.725] mm`) emits `PORT_OUT_OF_BOUNDS`.

```rack
schemaVersion: "2.0.0"
name: Physical Port Overlap & Out-of-Bounds Demo
model: generic-open-cabinet
uTotal: 4
widthMm: 800
devices:
  - id: diag-ports-1u
    name: Custom 1U Panel (Port Geometry Warnings)
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: xlr-a
        face: front
        connector: xlr-3
        category: audio
        dxMm: 100
        dyMm: 22.2
      - portId: xlr-b
        face: front
        connector: xlr-3
        category: audio
        dxMm: 112
        dyMm: 22.2
      - portId: edge-rj45
        face: front
        connector: rj45
        category: data
        dxMm: 470
        dyMm: 22.2
```
