<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/wordmark-light.svg" />
  <img alt="rack-design" src="docs/assets/wordmark-light.svg" width="272" height="64" />
</picture>

# Rack Design

**Rack Design** is a declarative YAML DSL and browser-native SVG renderer for **EIA-310 19-inch racks** with physical cable routing, bend-radius fillets, front-to-rear brush passthroughs, and TIA-569 channel fill diagnostics.

Explore the live interactive 12U Core Rack demo, switch between **Front**, **Rear**, and **Side-by-Side** views, and toggle semantic layers (**Data**, **Power**, **AV**, **Cable Mgmt**, **Rails/CMA**, **Accessories**, **Labels**, and **Diagnostics**) on the [live documentation site](https://benwart.github.io/rack-design/), browse [Examples](https://benwart.github.io/rack-design/examples/), or inspect [Errors & Warnings](https://benwart.github.io/rack-design/diagnostics/).

## Key Capabilities

- **EIA-310 Geometry**: Exact 44.45 mm U-height, 482.6 mm panel width, 600 mm and 800 mm cabinets.
- **Physical Cable Routing**: Orthogonal corridor routing, interval-graph track packing, SVG arc bend-radius fillets, and front-to-rear brush passthrough portal markers.
- **TIA-569 Diagnostics**: Automatic channel fill warnings above 40% cross-sectional fill and bend-radius violation alerts.
- **Zero-Backend Browser Rendering**: Runs directly in the browser as a self-contained ES module with strict SVG sanitization and zero `innerHTML`.

## Example DSL

```yaml
name: Core Lab 12U (800mm)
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
  - id: srv-app
    name: App Server 01 (1U)
    slug: generic-server-1u
    uStart: 6
    uHeight: 1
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
cables:
  - id: c-patch-1
    type: cat6
    from: patch-1:p1
    to: sw-core:eth1
    label: Patch 1
  - id: c-app-nic1
    type: cat6a-shielded
    from: sw-core:eth3
    to: srv-app:nic1
    viaPassthroughId: brush-11
    onCma: true
    label: App NIC1
```

## Documentation

- [Overview & Interactive 12U Demo](https://benwart.github.io/rack-design/)
- [Examples](https://benwart.github.io/rack-design/examples/)
- [Errors & Warnings](https://benwart.github.io/rack-design/diagnostics/)
- [DSL Reference](https://benwart.github.io/rack-design/dsl-reference/)
- [Port-Array Annotator](https://benwart.github.io/rack-design/annotator/)

## Local Development

```sh
make setup       # Install workspace packages (pnpm) and docs toolchain (uv)
make check       # Run lint, typecheck, build, unit tests, and strict docs build
make docs-serve  # Build bundles and serve docs locally at http://127.0.0.1:8004
```
