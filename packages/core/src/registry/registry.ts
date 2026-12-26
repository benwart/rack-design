import type {
  AddInCardSpec,
  DeviceMetadata,
  ModuleSpec,
  PortOverlay,
  StorageDriveSpec,
} from "../types.js";
import {
  BUILTIN_ADD_IN_CARDS,
  BUILTIN_DEVICES,
  BUILTIN_MODULES,
  BUILTIN_STORAGE_DRIVES,
} from "./builtins.js";

export interface DeviceRegistryOptions {
  readonly includeBuiltins?: boolean;
}

export class DeviceRegistry {
  private readonly metadataBySlug = new Map<string, DeviceMetadata>();
  private readonly overlaysBySlug = new Map<string, PortOverlay>();
  private readonly addInCardsBySlug = new Map<string, AddInCardSpec>();
  private readonly storageDrivesBySlug = new Map<string, StorageDriveSpec>();
  private readonly modulesBySlug = new Map<string, ModuleSpec>();

  constructor(options: DeviceRegistryOptions = {}) {
    if (options.includeBuiltins ?? true) {
      for (const entry of BUILTIN_DEVICES) {
        this.registerMetadata(entry.metadata);
        this.registerOverlay(entry.overlay);
      }
      for (const card of BUILTIN_ADD_IN_CARDS) {
        this.registerAddInCard(card);
      }
      for (const drive of BUILTIN_STORAGE_DRIVES) {
        this.registerStorageDrive(drive);
      }
      for (const mod of BUILTIN_MODULES) {
        this.registerModule(mod);
      }
    }
  }

  registerMetadata(metadata: DeviceMetadata): void {
    this.metadataBySlug.set(metadata.slug, metadata);
  }

  registerOverlay(overlay: PortOverlay): void {
    this.overlaysBySlug.set(overlay.slug, overlay);
  }

  registerAddInCard(card: AddInCardSpec): void {
    this.addInCardsBySlug.set(card.slug, card);
  }

  registerStorageDrive(drive: StorageDriveSpec): void {
    this.storageDrivesBySlug.set(drive.slug, drive);
  }

  registerModule(mod: ModuleSpec): void {
    this.modulesBySlug.set(mod.slug, mod);
  }

  getMetadata(slug: string): DeviceMetadata | undefined {
    return this.metadataBySlug.get(slug);
  }

  getOverlay(slug: string): PortOverlay | undefined {
    return this.overlaysBySlug.get(slug);
  }

  getAddInCard(slug: string): AddInCardSpec | undefined {
    return this.addInCardsBySlug.get(slug);
  }

  getStorageDrive(slug: string): StorageDriveSpec | undefined {
    return this.storageDrivesBySlug.get(slug);
  }

  getModule(slug: string): ModuleSpec | undefined {
    return this.modulesBySlug.get(slug);
  }

  listSlugs(): readonly string[] {
    const slugs = new Set<string>([...this.metadataBySlug.keys(), ...this.overlaysBySlug.keys()]);
    return [...slugs].sort();
  }

  listAddInCardSlugs(): readonly string[] {
    return [...this.addInCardsBySlug.keys()].sort();
  }

  listStorageDriveSlugs(): readonly string[] {
    return [...this.storageDrivesBySlug.keys()].sort();
  }

  listModuleSlugs(): readonly string[] {
    return [...this.modulesBySlug.keys()].sort();
  }
}

export function createDefaultRegistry(): DeviceRegistry {
  return new DeviceRegistry({ includeBuiltins: true });
}
