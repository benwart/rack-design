## [2.4.3](https://github.com/benwart/rack-design/compare/v2.4.2...v2.4.3) (2026-12-29)

### Bug Fixes

* **render:** eliminate non-member cable arc intrusions in bundle straps ([0a2f129](https://github.com/benwart/rack-design/commit/0a2f129be5c14885d4edbfe12852ae22181ece92ac767363d2c501b0553d49ef))
* **render:** match exact cable bundle and anchor memberships across front/rear and side views ([e55b3d2](https://github.com/benwart/rack-design/commit/e55b3d27fff769ec22100128a87200786ebaf6312a6392cc6ad8707a971226aa))
* **router:** pre-parse leg SVG paths with bbox filtering in computeBundleTies ([0da5e52](https://github.com/benwart/rack-design/commit/0da5e521011d4efa3b5dca8d4b9c035e6a84035ee67a85e32d127d38143675e6))

## [2.4.2](https://github.com/benwart/rack-design/compare/v2.4.1...v2.4.2) (2026-12-29)

### Bug Fixes

* **render:** align side-view cable bundles and ties with rear view ([2002ce3](https://github.com/benwart/rack-design/commit/2002ce36a4968623619db004ce9f688e18a897d25448f4c72d9d9fc06fdcb57e))

## [2.4.1](https://github.com/benwart/rack-design/compare/v2.4.0...v2.4.1) (2026-12-29)

### Bug Fixes

* **render:** align compact egress callouts, ground tie anchors, and split IEC C13/C14 & C19/C20 glyphs ([d667e7e](https://github.com/benwart/rack-design/commit/d667e7e96523e3344b8ee0007c8c3d17ce6802c5012a36b62b2d3c537e497821))

## [2.4.0](https://github.com/benwart/rack-design/compare/v2.3.0...v2.4.0) (2026-12-29)

### Features

* **core:** add mini-pcie (50.8 x 30 mm) card form factor support ([#16](https://github.com/benwart/rack-design/issues/16)) ([5247848](https://github.com/benwart/rack-design/commit/52478481237ce7e729b4bf3fa2cdf75d1269bcfea9038c942b1ddf56bf06c492))

## [2.3.0](https://github.com/benwart/rack-design/compare/v2.2.0...v2.3.0) (2026-12-28)

### Features

* **core:** add v2.2.0 port gender (male/female) variants and glyphs ([46db5c3](https://github.com/benwart/rack-design/commit/46db5c3ed82f3b03a075defe341304ac27d057428723ed58ebd3db1bfb024671))

## [2.2.0](https://github.com/benwart/rack-design/compare/v2.1.0...v2.2.0) (2026-12-28)

### Features

* **core:** add schema 2.1.0 cabinet cable entries and continuous slack routing ([ca057bf](https://github.com/benwart/rack-design/commit/ca057bf927a150e7b94743379faa821e68809f6f19c3192f1f92273769e3d6df))
* **render,docs:** render continuous slack, cabinet entries, side views, and v2.1.0 docs ([9698994](https://github.com/benwart/rack-design/commit/96989946d2aed8f1bba62eb3e98040d1fe8ed8e69440865baa4e1b1ae4d8d1b9))

## [2.1.0](https://github.com/benwart/rack-design/compare/v2.0.0...v2.1.0) (2026-12-28)

### Features

* **router,render:** implement BICSI/TIA-569 bundle-aware cable ties and rail/bar anchors ([46c7273](https://github.com/benwart/rack-design/commit/46c7273ae918d8645e61d35fd9852f34acb54b75834a430f5c4d0cbb5dd62882))

### Bug Fixes

* **router,render:** deduplicate lacing-bar tie bands, bound tie attributes, and add finite guards ([c06e7a8](https://github.com/benwart/rack-design/commit/c06e7a8a2b0c8a7f23e096ffeb5f7ce82fb2f491ebc803bbc94e5edac4b67f06))

## [2.0.0](https://github.com/benwart/rack-design/compare/v1.17.0...v2.0.0) (2026-12-28)

### ⚠ BREAKING CHANGES

* **render,zensical:** portHitBox() removed in favor of getPortEffectiveDimensions().
* **core:** DSL schemaVersion bumped to 2.0.0 (explicit 1.x documents are
rejected with UNSUPPORTED_SCHEMA_MAJOR and migration hint); keystone-xlr-3 and
keystone-ethercon replaced by generic-dseries-panel-16 and dseries-* modules.

### Features

* **core:** standardize physical port dimensions and bump DSL to v2.0.0 ([30b15a2](https://github.com/benwart/rack-design/commit/30b15a2cabb86e727525a3227a02d889f90030d43f9036bc9158160089516bee))
* **render,zensical:** scale all 50 port icons to PORT_STANDARDS mm, add renderStandardPortSvg & rotationDeg ([1fd62c6](https://github.com/benwart/rack-design/commit/1fd62c6fe87d1bbdb819de7a9bbcde390eabbf30f7a375249cff938df7aeea36))

### Bug Fixes

* **core:** cap device ports, bound overlap validation, and guard port lookup ([45cc4e3](https://github.com/benwart/rack-design/commit/45cc4e3ac0547f9da1fcd7ab881f9bc0a881c2a6ecb0f43714afd03f2512961a))

## [1.17.0](https://github.com/benwart/rack-design/compare/v1.16.1...v1.17.0) (2026-12-28)

### Features

* **core:** support M.2 cards, 32-port caps, Pro-AV connectors, protocols & compatibility ([41d9aa8](https://github.com/benwart/rack-design/commit/41d9aa84edab31a7390409d12bc5180302c5bc97472d1a1d9e6b31d35d560b39))
* **render,zensical:** add M.2 card rendering, 4 Pro-AV port icons & annotator connectors ([93a122a](https://github.com/benwart/rack-design/commit/93a122acb4e602ac7bb13cd45065b557f24c3aba0ff55447541f36377abe8a10))

## [1.16.1](https://github.com/benwart/rack-design/compare/v1.16.0...v1.16.1) (2026-12-28)

### Bug Fixes

* **render:** swap 2x2 bottom row to rear/left ([94163ee](https://github.com/benwart/rack-design/commit/94163ee46fe72dea36debe8a98f9d73db59b9c362abfa6812f6df78127e0ffa6))

## [1.16.0](https://github.com/benwart/rack-design/compare/v1.15.0...v1.16.0) (2026-12-28)

### Features

* **render:** arrange 2x2 view with front/right top row and left/rear bottom row ([b7fb399](https://github.com/benwart/rack-design/commit/b7fb399111d714c5f6fb278d0930858c6a9fecf82a14ac99187cd35cb1d1dd98))

## [1.15.0](https://github.com/benwart/rack-design/compare/v1.14.0...v1.15.0) (2026-12-27)

### Features

* **core,zensical:** redesign rack toolbar, add 1x2/1x4 stacked views, and fold AV into Video/Data ([64e3eec](https://github.com/benwart/rack-design/commit/64e3eec28467f19c900ed9be4356a34a431bc38b895232d1ffd2e503ceca29be))

## [1.14.0](https://github.com/benwart/rack-design/compare/v1.13.0...v1.14.0) (2026-12-27)

### Features

* **core:** add Pro-AV domain, cable length ladders, service loops, slack & external routing ([aab66bc](https://github.com/benwart/rack-design/commit/aab66bc38edb8a7b546b3f0a8817d8e841ee5294842dd3c3137377dd3c4e47c1))
* **render,zensical:** add Pro-AV icons, velcro/slack/external visuals, and AV layer toggles ([4eb263b](https://github.com/benwart/rack-design/commit/4eb263b85787e55471cd031903fe0c8c4ab549f67aa9c0df5a83f0e56932c3bc))

## [1.13.0](https://github.com/benwart/rack-design/compare/v1.12.0...v1.13.0) (2026-12-27)

### Features

* **docs,zensical:** split examples/diagnostics pages and render GitHub-style diagnostic admonitions ([f348446](https://github.com/benwart/rack-design/commit/f3484466e21952320cf09df78dc7714f394cbc3e4ce5f37dbea1c198e8907f38))

## [1.12.0](https://github.com/benwart/rack-design/compare/v1.11.0...v1.12.0) (2026-12-27)

### Features

* **core:** add 0U port-bearing PDUs, AC connectors, M.2/multi-array drive bays, and shelf power ([16be2ad](https://github.com/benwart/rack-design/commit/16be2ad7b7f2c409207a28159f02f9f76b8db1eb5334cc9a51435924d1def191))
* **render:** render 0U PDUs, AC icons, M.2/multi-array bays, and shelf power ([f090ced](https://github.com/benwart/rack-design/commit/f090ceda90979b307283187cf02c543d05ba3586322a461439b1427156b7deb3))

## [1.11.0](https://github.com/benwart/rack-design/compare/v1.10.0...v1.11.0) (2026-12-27)

### Features

* support front/rear faceplate images on modules, shelf items, and add-in cards ([b99c8d1](https://github.com/benwart/rack-design/commit/b99c8d132ddd83a65843789f2ed6c776540413bee1892e5189238e93647f11a2))

## [1.10.0](https://github.com/benwart/rack-design/compare/v1.9.0...v1.10.0) (2026-12-27)

### Features

* **core:** add serial-rs232, db9, unidirectional validation & cable catalog ([0acae19](https://github.com/benwart/rack-design/commit/0acae19161065dd154623af29eb446105c7c8e62565931344fea49c7ba5fc273))
* **render:** add DB9 glyph and cable catalog/unidirectional tooltips ([641bbec](https://github.com/benwart/rack-design/commit/641bbecf9e63ac975be5858292e962026117f648cd4afeadbaf87cdb617f085f))

## [1.9.0](https://github.com/benwart/rack-design/compare/v1.8.0...v1.9.0) (2026-12-27)

### Features

* **core:** add 25G-400G, DC power, coax, and device power/bay schema ([1ced283](https://github.com/benwart/rack-design/commit/1ced283e3e5f9e01f5f0a43ed65a6bcd0ee11cea89ee0e51219477353b605bd7))
* **render:** add glyphs for 25G-400G, DC, coax, bay roles & power tooltips ([2f358f5](https://github.com/benwart/rack-design/commit/2f358f5e5b4cdb33fd4bfa18a62e9eec45a1d06d0d7809571bacf96a23b98bce))

## [1.8.0](https://github.com/benwart/rack-design/compare/v1.7.0...v1.8.0) (2026-12-27)

### Features

* **render:** route end-to-end cables in side views and hide far-side cables ([ea5b6fb](https://github.com/benwart/rack-design/commit/ea5b6fb1eb3d969be2c5362134170e5783d8b4220aa5148bd39b1be30bcd0e57))

## [1.7.0](https://github.com/benwart/rack-design/compare/v1.6.0...v1.7.0) (2026-12-27)

### Features

* **core:** add rack and component depth validation diagnostics ([61c527c](https://github.com/benwart/rack-design/commit/61c527ca98411f3260f4ee2023bb11c4c322e063c106c6bc47ce1e5bbbbc5989))
* **core:** add side-elevation views, 4-wide/2x2 layouts, and top-z enclosure renderer ([643acf4](https://github.com/benwart/rack-design/commit/643acf4a9e3d7f79c36b6a962eb81a92e9cfcfac42927d4b822dc4edba571b3f))
* **core:** add v1.1.0 rack enclosure schema, generic rack models, and device depth ([9c842bf](https://github.com/benwart/rack-design/commit/9c842bf816198eb0d9dbbe2fd2294874b2d5884421d3df39622bb95836dd7a9e))
* **zensical:** add 4-wide/2x2 view modes and togglable panels/doors toolbar controls ([cc291e7](https://github.com/benwart/rack-design/commit/cc291e7b28ccd6bab62643da6183730ba796a1ed99dc6d3d6b3bb439b5b75c8f))

### Bug Fixes

* **core:** scope SVG element IDs per diagram to avoid multi-SVG duplicates ([c0b1edd](https://github.com/benwart/rack-design/commit/c0b1edd92d544260240e1ca17ef013e9d17fbdbf69c0dfe92791bc0639dce956))

## [1.6.0](https://github.com/benwart/rack-design/compare/v1.5.0...v1.6.0) (2026-12-27)

### Features

* **core:** add 24-bay blank keystone patch panel and keystone modules ([730e434](https://github.com/benwart/rack-design/commit/730e4347535f4c2d85544b8eb9146a6eee232922194cd116261582286c1db23a))
* **core:** add DSL module bay range shorthand, dual-face parsing, and 48-bay cap ([20e9d93](https://github.com/benwart/rack-design/commit/20e9d9393eb0e070946c304f097e7c19c3bff80ca4633dbb5d041d5fc33db6d6))
* **core:** add dual-face module bay support ([f43cc8f](https://github.com/benwart/rack-design/commit/f43cc8f3d88083b7691afc6be5e1ac3f15dda8b5f0d7b72f14b56f938d327163))

### Bug Fixes

* **core:** eliminate ReDoS in module bay range parser ([258c6b6](https://github.com/benwart/rack-design/commit/258c6b6ed5ef405f79bc2abc6433e107537ad073b554301c5897fa1b4490081c))

## [1.5.0](https://github.com/benwart/rack-design/compare/v1.4.0...v1.5.0) (2026-12-26)

### Features

* add SemVer schemaVersion support to Rack YAML DSL ([8d27b68](https://github.com/benwart/rack-design/commit/8d27b6821c36c6c95b6b4d595b91d6e77da99748ecbdcc0c1ff5eddcc9a9f755))
* style passthrough and cable-management hardware minimally ([feb12fe](https://github.com/benwart/rack-design/commit/feb12fe62ae5722a7171916811eda251d2d32a266c72b75e2eca46e99aa6c339))

## [1.4.0](https://github.com/benwart/rack-design/compare/v1.3.0...v1.4.0) (2026-12-26)

### Features

* add rack shelves with bottom mount support and upper clearance ([983453f](https://github.com/benwart/rack-design/commit/983453ffc65aa6017629d558e63e454eb33a900dc7aef9b762f43cdad62b8d71))

## [1.3.0](https://github.com/benwart/rack-design/compare/v1.2.0...v1.3.0) (2026-12-26)

### Features

* add sub-width devices, mount kits, and carrier trays ([fef42f4](https://github.com/benwart/rack-design/commit/fef42f41aee8302d9689ef63b7838d96adb1da9b0b7edc751f4c33a93dceb7c6))

## [1.2.0](https://github.com/benwart/rack-design/compare/v1.1.0...v1.2.0) (2026-12-26)

### Features

* add PCIe add-in cards and slot-based drive bays ([2625cc6](https://github.com/benwart/rack-design/commit/2625cc680c994792db60758a7701c376dd7ccebce1ac59c552fa2eae08ccd2cb))
* add port specs, cable validation, and cable adapters ([b58e5e7](https://github.com/benwart/rack-design/commit/b58e5e7aa635cab3f056e13d50aa2e2d905dbc35f552a13d5e7a4a0b13919b89))

## [1.1.0](https://github.com/benwart/rack-design/compare/v1.0.0...v1.1.0) (2026-12-26)

### Features

* **docs:** add Rack R logo and branding assets ([16175bc](https://github.com/benwart/rack-design/commit/16175bc0e10f2d95d57aebc0923736e00a1d48bb79d663c90fcec77b9776ca86))

### Bug Fixes

* **docs:** add dark badge backing to navbar logo and expand README overview ([987c92a](https://github.com/benwart/rack-design/commit/987c92a95f94f060643378b352e3861aefc6fa5e51fde537781d9f0097c07201))

## 1.0.0 (2026-12-26)

### Features

* **ci:** add zero-dependency semantic-release workflow ([704529c](https://github.com/benwart/rack-design/commit/704529ccf615edc4fb1dae9db07f78c66d6139be34ba5b6c53f8dde25987f521))
* **core,docs:** add 2.5" and 3.5" server drive bay DSL, SVG rendering, and demos ([5a1b45b](https://github.com/benwart/rack-design/commit/5a1b45b526222141a3bc33db5c033577f1900c92095c71f30f8218602b2fda7e))
* **core,docs:** size drive bays to physical mm with 2x5 1U SFF layout and side-grouped front ports ([c7e9c29](https://github.com/benwart/rack-design/commit/c7e9c2945e7e8c6a31c2b8803dceb39e4995822cfd017773b5bc684d01f698a7))
* **core:** define frozen IR contracts and EIA-310 cable standards ([e41ca05](https://github.com/benwart/rack-design/commit/e41ca05ccd659cab7bfcdadc91d4c1c0a68c3d6d8e0eeaa502ff2531d2e2db30))
* **core:** implement 2.5D bend-radius rack cable channel router ([41bfaff](https://github.com/benwart/rack-design/commit/41bfaff2baf892958d5eae5ea327b6a82e9cfa66a211ba177378e76159f4c7e2))
* **core:** implement DSL parser, device/port registry, and SVG renderer ([1507dbf](https://github.com/benwart/rack-design/commit/1507dbf7468c7c63c32442cd9ba275170a8f75b4f58d6b86bd378980ccdd33d8))
* **core:** wire renderRack end-to-end pipeline and integration tests ([38e27b0](https://github.com/benwart/rack-design/commit/38e27b0c4332fb2bb7f89b1f8b6b4416b52a2ab118e85cd53620bc9468214377))
* **docs:** stand up Zensical docs site with interactive rack demos and annotator ([8c15cbe](https://github.com/benwart/rack-design/commit/8c15cbe98939b0bfc87c97287b5c6b803910167135d8d959ebae2594ff673561))
* **render,zensical:** add port hover tooltips and instant floating tooltip overlay ([a032c54](https://github.com/benwart/rack-design/commit/a032c543a0c8b33426fe9eb2eb02a6ededb321866fb41fc8e113c10f6d697581))
* **render,zensical:** add realistic connector port shapes and color-matched layer buttons ([8d6a9d8](https://github.com/benwart/rack-design/commit/8d6a9d80b8b3261497e86c4c354d031d415326d34c8204e03e0156d194ac55be))
* **render,zensical:** rotate duct labels 90deg and add hover-fade device Labels overlay ([935a737](https://github.com/benwart/rack-design/commit/935a737f720e0b4a1ab52d615065c0a2801fe6a9a14839a7c33a4cacf68301f2))
* **render:** add even-Lab theme palette and high-contrast passthrough badges ([b7e9322](https://github.com/benwart/rack-design/commit/b7e93226f0964250dd1d14cd7c1e836cdb1227dfd975977e92550366fd67a90e))
* **render:** render U-position labels above cable management with high-contrast badges ([3d8f180](https://github.com/benwart/rack-design/commit/3d8f1806e63cb18c38cd2865242a9e1b01b16cb49e85ae77e192644d4e82ea61))
* **zensical:** add browser ESM rack renderer, port-array annotator, and tests ([a5d133f](https://github.com/benwart/rack-design/commit/a5d133f7bce9fb5c60b8dfbee0ca35d8196b6247a543038681ae08637a69b739))

### Bug Fixes

* **ci:** build workspace packages before running tests ([21e8863](https://github.com/benwart/rack-design/commit/21e8863ec8a4ad23cfd39fca9abdd0facf2231ef9eec48a6c1c99c36c8a937a9))
* **core:** fix router bend-radius clearance and rear port visibility ([373ef3f](https://github.com/benwart/rack-design/commit/373ef3f2d67e2b7e2ea2bc7b6b802d32573e3fb51aef29ff2c4435ba4027d121))
* **docs:** fix overview U-overlap, clean examples, and enable full-width layout ([9b73c12](https://github.com/benwart/rack-design/commit/9b73c12bbe60ec483a5c4fc5b24e93606b1c8d8e37cf453216f4a63f2291c2f6))
* **docs:** hide annotator preview image before file upload ([eb2b34a](https://github.com/benwart/rack-design/commit/eb2b34a06afc5b0ae2a11c987c759a8f766588b2f4186ef82b1113843a969333))
* **render:** use Unicode arrows and punctuation in tooltips ([3079a94](https://github.com/benwart/rack-design/commit/3079a948e04ca4cb891359f4f745a3fdb0b65e7e2863cc40a2038cb860f0cfbb))
* **zensical:** remove duplicate native tooltips and size floating tooltip in px ([3bd5bce](https://github.com/benwart/rack-design/commit/3bd5bce14d1ed11b82f14931ea21023bf9cf71121f6a43d810b2238a470d8deb))
* **zensical:** remove root svg title tooltip on interactive mount ([752c239](https://github.com/benwart/rack-design/commit/752c239421cef8167a9d8b20135e6da6e2686355431c37bf056ba72bd378255b))
