export type ViewFace = "front" | "rear";

export type SideFace = "left" | "right";

export type ElevationFace = ViewFace | SideFace;

export type ViewMode =
  "front" | "rear" | "left" | "right" | "side-by-side" | "4-wide" | "2x2" | "1x2" | "1x4";

export type RackWidthMm = 600 | 800;

export type RackSide = "left" | "right" | "both" | "top" | "bottom";

export type ExitDirection = "up" | "down" | "left" | "right" | "out";

export type CableCategory = "data" | "power" | "av" | "video" | "audio" | "lighting";

export type CableType =
  | "cat6"
  | "cat6a-utp"
  | "cat6a-shielded"
  | "cat6-slim"
  | "fiber-om3-om4"
  | "fiber-os2"
  | "hdmi"
  | "vga"
  | "usb"
  | "sata-sas"
  | "dac-twinax"
  | "power-ac"
  | "power-dc"
  | "coax"
  | "serial-rs232"
  | "serial-rs422"
  | "gpi-tally-db25"
  | "sdi-3g"
  | "sdi-12g"
  | "displayport"
  | "smpte-fiber"
  | "sync-coax"
  | "audio-xlr"
  | "audio-aes-ebu"
  | "audio-trs"
  | "audio-unbalanced"
  | "audio-speaker"
  | "audio-snake-db25"
  | "audio-install"
  | "dmx";

export type SdiStandard = "hd-sdi" | "3g-sdi" | "6g-sdi" | "12g-sdi";

export type AudioSignalLevel = "mic" | "line" | "speaker" | "aes-ebu" | "dmx";

export type AvProtocol =
  "dante" | "aes67" | "aes50" | "ndi" | "sacn" | "artnet" | "sdi" | "dmx" | "smpte-2110" | "madi";

export type CableLengthMode = "standard" | "custom";

export type CableLengthUnit = "metric" | "imperial";

export type CableTermination = "factory" | "field";

export type ExternalExitEdge = "top" | "bottom" | "left" | "right" | "rear";

export type CabinetEntryEdge = ExternalExitEdge;

export type CabinetEntryKind = "brush" | "grommet" | "knockout" | "conduit";

export type CabinetEntryPurpose = "any" | "data" | "power";

export type ExternalFlowDirection = "ingress" | "egress";

export interface CabinetCableEntrySpec {
  readonly id: string;
  readonly edge: CabinetEntryEdge;
  readonly kind?: CabinetEntryKind;
  readonly side?: SideFace;
  readonly face?: ViewFace | "both";
  readonly uStart?: number;
  readonly widthMm?: number;
  readonly areaMm2?: number;
  readonly purpose?: CabinetEntryPurpose;
  readonly label?: string;
}

export interface ExternalEndpointSpec {
  readonly external: true;
  readonly label: string;
  readonly exit?: ExternalExitEdge;
  readonly entryId?: string;
  readonly directionHint?: ExternalFlowDirection;
  readonly connector?: PortConnector;
  readonly direction?: PortDirection;
  readonly gender?: PortGender;
}

export type CableEndpoint = PortRef | ExternalEndpointSpec;

export function isExternalEndpoint(ep: CableEndpoint): ep is ExternalEndpointSpec {
  return "external" in ep && ep.external === true;
}

export interface ServiceLoopPolicy {
  readonly factoryMm?: number;
  readonly fieldMm?: number;
}

export interface CablePhysicalDefaults {
  readonly type: CableType;
  readonly category: CableCategory;
  readonly label: string;
  readonly standard: string;
  readonly odMm: number;
  readonly odRangeMm: readonly [number, number];
  readonly bendMultiplier: number;
  readonly dynamicBendMultiplier: number;
  readonly minBendRadiusMm: number;
  readonly bootClearanceMm: number;
  readonly defaultColor: string;
  readonly supportedConnectors: readonly PortConnector[];
  readonly standardLengthsMm: Readonly<{
    readonly imperial: readonly number[];
    readonly metric: readonly number[];
  }>;
  readonly minFactorySlackMm: number;
  readonly minFieldServiceLoopMm: number;
  readonly forbidsZipTie: boolean;
  readonly maxDistanceM?: number;
  readonly impedanceOhms?: number;
  readonly sdiStandard?: SdiStandard;
  readonly signalLevel?: AudioSignalLevel;
  readonly balanced?: boolean;
  readonly maxSpeedGbps?: number;
  readonly maxPowerWatts?: number;
  readonly maxBandwidthGbps?: number;
  readonly poeWatts?: number;
}

export type PortConnector =
  | "rj45"
  | "sfp"
  | "sfp+"
  | "sfp28"
  | "qsfp"
  | "qsfp+"
  | "qsfp28"
  | "qsfp-dd"
  | "lc"
  | "sc"
  | "hdmi"
  | "vga"
  | "usb-a"
  | "usb-c"
  | "sata"
  | "mini-sas"
  | "c8"
  | "c13"
  | "c14"
  | "c19"
  | "c20"
  | "nema-5-15"
  | "nema-5-20"
  | "nema-l5-30"
  | "usp-rps"
  | "dc-barrel"
  | "dc-terminal"
  | "sma"
  | "bnc"
  | "micro-bnc"
  | "din-1-0-2-3"
  | "db9"
  | "console"
  | "displayport"
  | "smpte-311m"
  | "opticalcon"
  | "xlr-3"
  | "xlr-4"
  | "xlr-5"
  | "trs"
  | "trs-3-5"
  | "ts"
  | "rca"
  | "speakon"
  | "db25"
  | "phoenix"
  | "ethercon"
  | "powercon-20a"
  | "powercon-true1"
  | "other";

export type PortDirection = "input" | "output" | "bidirectional";

export type PortGender = "male" | "female";

export type PortShape = "rect" | "circle" | "d-sub" | "flange";

export type PortRotationDeg = 0 | 90 | 180 | 270;

export interface PortStandardSpec {
  readonly connector: PortConnector;
  readonly label: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly cutoutWidthMm?: number;
  readonly cutoutHeightMm?: number;
  readonly cutoutDiameterMm?: number;
  readonly minPitchXMm: number;
  readonly minPitchYMm: number;
  readonly shape: PortShape;
  readonly allowRotation: boolean;
  readonly supportsGender?: boolean;
  readonly defaultGender?: PortGender;
  readonly standard: string;
}

export type ModuleBayKind = "interface" | "psu" | "fan" | "storage";

export interface DevicePowerSpec {
  readonly maxPowerWatts?: number;
  readonly poeBudgetWatts?: number;
  readonly psuCount?: number;
  readonly psuRedundant?: boolean;
  readonly psuHotSwap?: boolean;
  readonly heatDissipationBtuHr?: number;
  readonly upsBatteryBackup?: boolean;
  readonly upsCapacityVa?: number;
  readonly upsBatteryWh?: number;
  readonly upsRuntimeFullLoadMin?: number;
  readonly upsRuntimeHalfLoadMin?: number;
  readonly nominalVoltageV?: number;
  readonly maxInputAmps?: number;
}

export interface DevicePortSpec {
  readonly name: string;
  readonly connector?: PortConnector;
  readonly category?: CableCategory;
  readonly face?: ViewFace;
  readonly direction?: PortDirection;
  readonly gender?: PortGender;
  readonly supportedCables?: readonly CableType[];
  readonly maxSpeedGbps?: number;
  readonly maxPowerWatts?: number;
  readonly poeWatts?: number;
  readonly maxBandwidthGbps?: number;
  readonly outletBank?: string;
  readonly switched?: boolean;
  readonly batteryBacked?: boolean;
  readonly surgeProtected?: boolean;
  readonly impedanceOhms?: number;
  readonly sdiStandard?: SdiStandard;
  readonly signalLevel?: AudioSignalLevel;
  readonly balanced?: boolean;
  readonly phantomPower48v?: boolean;
  readonly avProtocol?: AvProtocol;
  readonly dmxUniverse?: number;
  readonly rotationDeg?: PortRotationDeg;
}

export type DriveBayFormFactor = "2.5" | "3.5" | "m.2";

export type DriveBayOrientation = "horizontal" | "vertical";

export type DriveMediaType = "hdd" | "ssd" | "nvme" | "sas" | "sata" | "empty";

export type DriveInterface = "sata" | "sas" | "nvme";

export interface StorageDriveSpec {
  readonly slug: string;
  readonly name: string;
  readonly formFactor: DriveBayFormFactor;
  readonly media: Exclude<DriveMediaType, "empty">;
  readonly interface: DriveInterface;
  readonly speedGbps?: number;
  readonly pcieGen?: number;
  readonly pcieLanes?: number;
  readonly defaultCapacity?: string;
}

export interface InlineDriveSpec {
  readonly slug?: string;
  readonly name?: string;
  readonly formFactor?: DriveBayFormFactor;
  readonly interface?: DriveInterface;
  readonly speedGbps?: number;
  readonly pcieGen?: number;
  readonly pcieLanes?: number;
  readonly adapter?: string;
}

export interface DriveBaySlotSpec {
  readonly bay: number;
  readonly populated?: boolean;
  readonly media?: DriveMediaType;
  readonly label?: string;
  readonly capacity?: string;
  readonly drive?: string | InlineDriveSpec;
  readonly adapter?: string;
  readonly line?: number;
  readonly column?: number;
}

export interface DriveBayArraySpec {
  readonly formFactor: DriveBayFormFactor;
  readonly acceptedFormFactors?: readonly DriveBayFormFactor[];
  readonly count: number;
  readonly rows?: number;
  readonly cols?: number;
  readonly orientation?: DriveBayOrientation;
  readonly face?: ViewFace;
  readonly hotSwap?: boolean;
  readonly dxMm?: number;
  readonly dyMm?: number;
  readonly widthMm?: number;
  readonly heightMm?: number;
  readonly media?: DriveMediaType;
  readonly supportedInterfaces?: readonly DriveInterface[];
  readonly maxSpeedGbps?: number;
  readonly pcieGen?: number;
  readonly pcieLanes?: number;
  readonly slots?: readonly DriveBaySlotSpec[];
}

export type CardFormFactor = "pcie" | "m.2" | "mini-pcie";

export type PcieBracketHeight = "full-height" | "low-profile";

export type PcieSlotWidth = 1 | 2 | 3 | 4;

export type PcieSlotOrientation = "horizontal" | "vertical";

export interface PcieSlotSpec {
  readonly id: string;
  readonly formFactor?: CardFormFactor;
  readonly height?: PcieBracketHeight;
  readonly orientation?: PcieSlotOrientation;
  readonly maxSlotWidth?: PcieSlotWidth;
  readonly lanes?: number;
  readonly pcieGen?: number;
  readonly maxPowerWatts?: number;
  readonly face?: ViewFace;
  readonly dxMm?: number;
  readonly dyMm?: number;
  readonly nx?: number;
  readonly ny?: number;
}

export interface AddInCardSpec {
  readonly slug: string;
  readonly name: string;
  readonly formFactor?: CardFormFactor;
  readonly height?: PcieBracketHeight;
  readonly slotWidth?: PcieSlotWidth;
  readonly lanes?: number;
  readonly pcieGen?: number;
  readonly powerWatts?: number;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly ports: readonly PortCoord[];
}

export interface InstalledCardSpec {
  readonly slot: string;
  readonly slug?: string;
  readonly name?: string;
  readonly formFactor?: CardFormFactor;
  readonly height?: PcieBracketHeight;
  readonly slotWidth?: PcieSlotWidth;
  readonly lanes?: number;
  readonly pcieGen?: number;
  readonly powerWatts?: number;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly ports?: readonly PortCoord[];
  readonly line?: number;
  readonly column?: number;
}

export type DeviceHorizontalAlign = "left" | "center" | "right";

export type DeviceMountKitStyle = "rack-ears" | "extended-ear" | "shelf";

export type DeviceMountKitEarSide = "left" | "right" | "both";

export interface DeviceMountKitSpec {
  readonly slug?: string;
  readonly name?: string;
  readonly style?: DeviceMountKitStyle;
  readonly spansFullWidth?: boolean;
  readonly earSide?: DeviceMountKitEarSide;
}

export type ModuleBayFace = ViewFace | "both";

export interface ModuleBaySpec {
  readonly id: string;
  readonly widthMm: number;
  readonly heightMm?: number;
  readonly maxBaySpan?: number;
  readonly acceptedFormFactors?: readonly string[];
  readonly face?: ModuleBayFace;
  readonly bayKind?: ModuleBayKind;
  readonly hotSwappable?: boolean;
  readonly dxMm?: number;
  readonly dyMm?: number;
}

export interface ModuleSpec {
  readonly slug: string;
  readonly name: string;
  readonly widthMm: number;
  readonly heightMm?: number;
  readonly baySpan?: number;
  readonly formFactor?: string;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly ports: readonly PortCoord[];
}

export interface InstalledModuleSpec {
  readonly bay: string;
  readonly slug?: string;
  readonly name?: string;
  readonly widthMm?: number;
  readonly heightMm?: number;
  readonly baySpan?: number;
  readonly formFactor?: string;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly ports?: readonly PortCoord[];
  readonly line?: number;
  readonly column?: number;
}

export type RackShelfMountStyle = "cantilever" | "four-post" | "sliding";

export type RackShelfSupportDirection = "below" | "flush" | "above";

export interface RackShelfSpec {
  readonly mountStyle?: RackShelfMountStyle;
  readonly supportDirection?: RackShelfSupportDirection;
  readonly supportU?: number;
  readonly deckThicknessMm?: number;
  readonly usableWidthMm?: number;
  readonly clearanceU?: number;
  readonly maxLoadKg?: number;
}

export interface ShelfItemCatalogSpec {
  readonly slug: string;
  readonly manufacturer?: string;
  readonly name: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly depthMm?: number;
  readonly weightKg?: number;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly driveBays?: DriveBayArraySpec | readonly DriveBayArraySpec[];
  readonly power?: DevicePowerSpec;
  readonly ports: readonly PortCoord[];
}

export interface ShelfItemSpec {
  readonly id: string;
  readonly slug?: string;
  readonly manufacturer?: string;
  readonly name?: string;
  readonly widthMm?: number;
  readonly heightMm?: number;
  readonly depthMm?: number;
  readonly weightKg?: number;
  readonly align?: DeviceHorizontalAlign;
  readonly xOffsetMm?: number;
  readonly face?: ViewFace;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly driveBays?: DriveBayArraySpec | readonly DriveBayArraySpec[];
  readonly power?: DevicePowerSpec;
  readonly ports?: readonly PortCoord[];
  readonly line?: number;
  readonly column?: number;
}

export interface ZeroUPduCatalogSpec {
  readonly slug: string;
  readonly manufacturer?: string;
  readonly name: string;
  readonly heightMm: number;
  readonly widthMm: number;
  readonly depthMm?: number;
  readonly weightKg?: number;
  readonly imageHref?: string;
  readonly power?: DevicePowerSpec;
  readonly ports: readonly PortCoord[];
}

export interface DeviceMetadata {
  readonly slug: string;
  readonly manufacturer?: string;
  readonly model: string;
  readonly uHeight: number;
  readonly isFullDepth: boolean;
  readonly widthMm?: number;
  readonly depthMm?: number;
  readonly mountKit?: DeviceMountKitSpec;
  readonly shelf?: RackShelfSpec;
  readonly interfaces: readonly DevicePortSpec[];
  readonly powerPorts?: readonly DevicePortSpec[];
  readonly consolePorts?: readonly DevicePortSpec[];
  readonly frontPorts?: readonly DevicePortSpec[];
  readonly rearPorts?: readonly DevicePortSpec[];
  readonly driveBays?: DriveBayArraySpec | readonly DriveBayArraySpec[];
  readonly pcieSlots?: readonly PcieSlotSpec[];
  readonly moduleBays?: readonly ModuleBaySpec[];
  readonly power?: DevicePowerSpec;
}

export interface PortCoord {
  readonly portId: string;
  readonly face: ViewFace;
  readonly connector?: PortConnector;
  readonly category?: CableCategory;
  readonly direction?: PortDirection;
  readonly gender?: PortGender;
  readonly supportedCables?: readonly CableType[];
  readonly maxSpeedGbps?: number;
  readonly maxPowerWatts?: number;
  readonly poeWatts?: number;
  readonly maxBandwidthGbps?: number;
  readonly outletBank?: string;
  readonly switched?: boolean;
  readonly batteryBacked?: boolean;
  readonly surgeProtected?: boolean;
  readonly impedanceOhms?: number;
  readonly sdiStandard?: SdiStandard;
  readonly signalLevel?: AudioSignalLevel;
  readonly balanced?: boolean;
  readonly phantomPower48v?: boolean;
  readonly avProtocol?: AvProtocol;
  readonly dmxUniverse?: number;
  readonly dxMm?: number;
  readonly dyMm?: number;
  readonly nx?: number;
  readonly ny?: number;
  readonly exitDir?: ExitDirection;
  readonly rotationDeg?: PortRotationDeg;
}

export interface PortOverlay {
  readonly slug: string;
  readonly uHeight: number;
  readonly ports: readonly PortCoord[];
}

export interface ResolvedPort {
  readonly key: string;
  readonly deviceId: string;
  readonly portId: string;
  readonly face: ViewFace;
  readonly xMm: number;
  readonly yMm: number;
  readonly exitDir: ExitDirection;
  readonly connector?: PortConnector;
  readonly category?: CableCategory;
  readonly direction?: PortDirection;
  readonly gender?: PortGender;
  readonly supportedCables?: readonly CableType[];
  readonly maxSpeedGbps?: number;
  readonly maxPowerWatts?: number;
  readonly poeWatts?: number;
  readonly maxBandwidthGbps?: number;
  readonly outletBank?: string;
  readonly switched?: boolean;
  readonly batteryBacked?: boolean;
  readonly surgeProtected?: boolean;
  readonly impedanceOhms?: number;
  readonly sdiStandard?: SdiStandard;
  readonly signalLevel?: AudioSignalLevel;
  readonly balanced?: boolean;
  readonly phantomPower48v?: boolean;
  readonly avProtocol?: AvProtocol;
  readonly dmxUniverse?: number;
  readonly rotationDeg?: PortRotationDeg;
}

export interface DevicePlacement {
  readonly id: string;
  readonly name?: string;
  readonly slug?: string;
  readonly uStart: number;
  readonly uHeight: number;
  readonly face: ViewFace;
  readonly isFullDepth?: boolean;
  readonly widthMm?: number;
  readonly depthMm?: number;
  readonly align?: DeviceHorizontalAlign;
  readonly xOffsetMm?: number;
  readonly mountKit?: DeviceMountKitSpec;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly color?: string;
  readonly ports?: readonly PortCoord[];
  readonly driveBays?: DriveBayArraySpec | readonly DriveBayArraySpec[];
  readonly pcieSlots?: readonly PcieSlotSpec[];
  readonly cards?: readonly InstalledCardSpec[];
  readonly moduleBays?: readonly ModuleBaySpec[];
  readonly modules?: readonly InstalledModuleSpec[];
  readonly shelf?: RackShelfSpec;
  readonly shelfItems?: readonly ShelfItemSpec[];
  readonly power?: DevicePowerSpec;
  readonly line?: number;
  readonly column?: number;
}

export type CableManagementKind =
  | "brush-passthrough"
  | "finger-duct"
  | "d-ring"
  | "vertical-duct"
  | "pdu-0u"
  | "velcro"
  | "zip-tie"
  | "lacing-bar"
  | "slack-spool"
  | "rails-cma"
  | "lighting";

export interface CableManagementItem {
  readonly id: string;
  readonly kind: CableManagementKind;
  readonly slug?: string;
  readonly face?: ViewFace | "both";
  readonly uStart?: number;
  readonly uHeight?: number;
  readonly side?: RackSide;
  readonly heightMm?: number;
  readonly widthMm?: number;
  readonly depthMm?: number;
  readonly areaMm2?: number;
  readonly label?: string;
  readonly color?: string;
  readonly imageHref?: string;
  readonly power?: DevicePowerSpec;
  readonly ports?: readonly PortCoord[];
  readonly line?: number;
  readonly column?: number;
}

export interface PortRef {
  readonly deviceId: string;
  readonly portId: string;
}

export interface CableAdapterSpec {
  readonly from: PortConnector;
  readonly to: PortConnector;
  readonly label?: string;
  readonly maxSpeedGbps?: number;
  readonly maxBandwidthGbps?: number;
  readonly maxPowerWatts?: number;
}

export interface CableCatalogSpec {
  readonly slug: string;
  readonly name: string;
  readonly manufacturer: string;
  readonly type: CableType;
  readonly lengthM: number;
  readonly fromConnector: PortConnector;
  readonly toConnector: PortConnector;
  readonly odMm?: number;
  readonly minBendRadiusMm?: number;
  readonly unidirectional?: boolean;
  readonly maxSpeedGbps?: number;
  readonly maxBandwidthGbps?: number;
  readonly impedanceOhms?: number;
  readonly sdiStandard?: SdiStandard;
  readonly maxDistanceM?: number;
}

export interface CableSpec {
  readonly id: string;
  readonly slug?: string;
  readonly type?: CableType;
  readonly category?: CableCategory;
  readonly from: CableEndpoint;
  readonly to: CableEndpoint;
  readonly color?: string;
  readonly odMm?: number;
  readonly minBendRadiusMm?: number;
  readonly unidirectional?: boolean;
  readonly gaugeAwg?: number;
  readonly speedGbps?: number;
  readonly powerWatts?: number;
  readonly bandwidthGbps?: number;
  readonly poeWatts?: number;
  readonly lengthMm?: number;
  readonly lengthMode?: CableLengthMode;
  readonly termination?: CableTermination;
  readonly serviceLoopMm?: number;
  readonly inRackSlackMm?: number;
  readonly slackHardwareId?: string;
  readonly impedanceOhms?: number;
  readonly sdiStandard?: SdiStandard;
  readonly maxDistanceM?: number;
  readonly fromAdapter?: CableAdapterSpec;
  readonly toAdapter?: CableAdapterSpec;
  readonly label?: string;
  readonly viaPassthroughId?: string;
  readonly onCma?: boolean;
  readonly line?: number;
  readonly column?: number;
}

export type EnclosureMaterial = "open" | "solid" | "mesh" | "perforated" | "glass" | "acrylic";

export type EnclosureFanPlacement = "top" | "bottom" | "center" | "front" | "rear" | "distributed";

export type EnclosureFanAirflow = "intake" | "exhaust";

export interface EnclosureFanSpec {
  readonly count: number;
  readonly diameterMm?: number;
  readonly placement?: EnclosureFanPlacement;
  readonly airflow?: EnclosureFanAirflow;
}

export type EnclosureHingeSide = "left" | "right" | "split";

export interface EnclosurePanelSpec {
  readonly material: EnclosureMaterial;
  readonly color?: string;
  readonly opacity?: number;
  readonly lockable?: boolean;
  readonly hingeSide?: EnclosureHingeSide;
  readonly fans?: EnclosureFanSpec;
  readonly label?: string;
}

export interface RackEnclosureSpec {
  readonly frontDoor?: EnclosurePanelSpec;
  readonly rearDoor?: EnclosurePanelSpec;
  readonly leftPanel?: EnclosurePanelSpec;
  readonly rightPanel?: EnclosurePanelSpec;
  readonly topPanel?: EnclosurePanelSpec;
  readonly cableEntries?: readonly CabinetCableEntrySpec[];
}

export type RackFinish =
  "matte-black" | "powder-coated" | "anodized-silver" | "brushed-aluminum" | "raw-steel" | "white";

export interface RackModelSpec {
  readonly slug: string;
  readonly manufacturer?: string;
  readonly name: string;
  readonly uHeight: number;
  readonly widthMm: RackWidthMm;
  readonly depthMm: number;
  readonly usableDepthMm: number;
  readonly sideCableClearanceMm?: number;
  readonly leftCableClearanceMm?: number;
  readonly rightCableClearanceMm?: number;
  readonly color?: string;
  readonly finish?: RackFinish;
  readonly enclosure: RackEnclosureSpec;
}

export interface RackSpec {
  readonly schemaVersion?: string;
  readonly name?: string;
  readonly model?: string;
  readonly uTotal: number;
  readonly widthMm: RackWidthMm;
  readonly depthMm?: number;
  readonly usableDepthMm?: number;
  readonly sideCableClearanceMm?: number;
  readonly leftCableClearanceMm?: number;
  readonly rightCableClearanceMm?: number;
  readonly color?: string;
  readonly finish?: RackFinish;
  readonly enclosure?: RackEnclosureSpec;
  readonly view?: ViewMode;
  readonly cableLengthUnit?: CableLengthUnit;
  readonly autoSnapStandardLength?: boolean;
  readonly serviceLoopPolicy?: ServiceLoopPolicy;
  readonly devices: readonly DevicePlacement[];
  readonly hardware: readonly CableManagementItem[];
  readonly cables: readonly CableSpec[];
}

export interface PortalMarker {
  readonly portalId: string;
  readonly cableId: string;
  readonly face: ViewFace;
  readonly xMm: number;
  readonly yMm: number;
  readonly targetFace: ViewFace;
  readonly label?: string;
}

export interface ExternalExitMarker {
  readonly edge: ExternalExitEdge;
  readonly xMm: number;
  readonly yMm: number;
  readonly label: string;
  readonly entryId?: string;
  readonly flow?: ExternalFlowDirection;
  readonly badgeXMm?: number;
  readonly badgeYMm?: number;
}

export type SlackRoutingMethod = "vertical-hairpin" | "spool-racetrack" | "lacing-fold";

export interface SlackLoopPlacement {
  readonly hardwareId?: string;
  readonly face: ViewFace;
  readonly xMm: number;
  readonly yMm: number;
  readonly radiusMm: number;
  readonly loopCount: number;
  readonly slackMm: number;
  readonly method?: SlackRoutingMethod;
  readonly svgPathD?: string;
  readonly slotIndex?: number;
  readonly visibleTurns?: number;
}

export type CableTieOrientation = "horizontal" | "vertical";

export type CableTieCategoryGroup = "power" | "data";

export type CableTieAnchorKind = "rail" | "lacing-bar";

export interface CableTiePoint {
  readonly kind: "velcro" | "zip-tie";
  readonly xMm: number;
  readonly yMm: number;
  readonly face: ViewFace;
  readonly side?: SideFace;
  readonly orientation?: CableTieOrientation;
  readonly spanMm?: number;
  readonly categoryGroup?: CableTieCategoryGroup;
  readonly cableIds?: readonly string[];
  readonly anchored?: boolean;
  readonly anchorKind?: CableTieAnchorKind;
}

export interface BundleTie extends CableTiePoint {
  readonly orientation: CableTieOrientation;
  readonly spanMm: number;
  readonly categoryGroup: CableTieCategoryGroup;
  readonly cableIds: readonly string[];
}

export interface CableLengthSummary {
  readonly cableId: string;
  readonly routedLengthMm: number;
  readonly serviceLoopMm: number;
  readonly requiredLengthMm: number;
  readonly purchasedLengthMm: number;
  readonly totalSlackMm: number;
  readonly excessSlackMm: number;
  readonly lengthMode: CableLengthMode;
  readonly termination: CableTermination;
  readonly isExternal: boolean;
  readonly isExplicitLength: boolean;
}

export interface RoutedSegment {
  readonly cableId: string;
  readonly category: CableCategory;
  readonly face: ViewFace;
  readonly side?: SideFace;
  readonly color: string;
  readonly odMm: number;
  readonly svgPathD: string;
  readonly portalMarkers: readonly PortalMarker[];
  readonly label?: string;
  readonly pathLengthMm?: number;
  readonly routedLengthMm?: number;
  readonly serviceLoopMm?: number;
  readonly purchasedLengthMm?: number;
  readonly excessSlackMm?: number;
  readonly lengthMode?: CableLengthMode;
  readonly externalExit?: ExternalExitMarker;
  readonly slackLoop?: SlackLoopPlacement;
  readonly tiePoints?: readonly CableTiePoint[];
}

export interface ChannelFillSummary {
  readonly channelId: string;
  readonly face: ViewFace | "both";
  readonly side?: RackSide;
  readonly uStart?: number;
  readonly cableCount: number;
  readonly usedAreaMm2: number;
  readonly capacityAreaMm2: number;
  readonly fillRatio: number;
  readonly exceedsWarning: boolean;
}

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface DiagnosticLocation {
  readonly xMm: number;
  readonly yMm: number;
  readonly face?: ElevationFace;
}

export interface Diagnostic {
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
  readonly cableId?: string;
  readonly location?: DiagnosticLocation;
  readonly line?: number;
  readonly column?: number;
}

export interface RouteInput {
  readonly rack: RackSpec;
  readonly ports: ReadonlyMap<string, ResolvedPort>;
  readonly hardware: readonly CableManagementItem[];
  readonly cables: readonly CableSpec[];
  readonly resolveDeviceMetadata?: (slug: string) => DeviceMetadata | undefined;
  readonly resolveRackModel?: (slug: string) => RackModelSpec | undefined;
  readonly resolveCable?: (slug: string) => CableCatalogSpec | undefined;
  readonly resolveZeroUPdu?: (slug: string) => ZeroUPduCatalogSpec | undefined;
}

export interface RouteResult {
  readonly segments: readonly RoutedSegment[];
  readonly diagnostics: readonly Diagnostic[];
  readonly channelFills: readonly ChannelFillSummary[];
  readonly cableSummaries?: readonly CableLengthSummary[];
  readonly bundleTies?: readonly BundleTie[];
}

export type RouterFn = (input: RouteInput) => RouteResult;

export type SvgLayerName =
  | "front"
  | "rear"
  | "left"
  | "right"
  | "labels"
  | "cables-data"
  | "cables-power"
  | "cables-av"
  | "cables-video"
  | "cables-audio"
  | "cables-lighting"
  | "cable-management"
  | "rails-cma"
  | "accessories"
  | "enclosure-panels"
  | "enclosure-doors"
  | "diagnostics";

export interface LayerVisibility {
  readonly front?: boolean;
  readonly rear?: boolean;
  readonly left?: boolean;
  readonly right?: boolean;
  readonly labels?: boolean;
  readonly "cables-data"?: boolean;
  readonly "cables-power"?: boolean;
  readonly "cables-av"?: boolean;
  readonly "cables-video"?: boolean;
  readonly "cables-audio"?: boolean;
  readonly "cables-lighting"?: boolean;
  readonly "cable-management"?: boolean;
  readonly "rails-cma"?: boolean;
  readonly accessories?: boolean;
  readonly "enclosure-panels"?: boolean;
  readonly "enclosure-doors"?: boolean;
  /** Shorthand alias for "enclosure-panels" (explicit key wins if both set). */
  readonly panels?: boolean;
  /** Shorthand alias for "enclosure-doors" (explicit key wins if both set). */
  readonly doors?: boolean;
  readonly diagnostics?: boolean;
}

export interface RenderOptions {
  readonly view?: ViewMode;
  readonly hiddenLayers?: readonly SvgLayerName[];
  readonly layers?: LayerVisibility;
  readonly allowHttpsImages?: boolean;
  readonly routeResult?: RouteResult;
  readonly router?: RouterFn;
  readonly resolveDeviceMetadata?: (slug: string) => DeviceMetadata | undefined;
  readonly resolveAddInCard?: (slug: string) => AddInCardSpec | undefined;
  readonly resolveStorageDrive?: (slug: string) => StorageDriveSpec | undefined;
  readonly resolveModule?: (slug: string) => ModuleSpec | undefined;
  readonly resolveShelfItem?: (slug: string) => ShelfItemCatalogSpec | undefined;
  readonly resolveRackModel?: (slug: string) => RackModelSpec | undefined;
  readonly resolveCable?: (slug: string) => CableCatalogSpec | undefined;
  readonly resolveZeroUPdu?: (slug: string) => ZeroUPduCatalogSpec | undefined;
  readonly title?: string;
}
