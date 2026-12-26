import type {
  AddInCardSpec,
  DeviceMetadata,
  ModuleSpec,
  PortOverlay,
  ShelfItemCatalogSpec,
  StorageDriveSpec,
} from "../types.js";
import {
  BUILTIN_ADD_IN_CARDS,
  BUILTIN_DEVICES,
  BUILTIN_MODULES,
  BUILTIN_SHELF_ITEMS,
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
  private readonly shelfItemsBySlug = new Map<string, ShelfItemCatalogSpec>();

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
      for (const item of BUILTIN_SHELF_ITEMS) {
        this.registerShelfItem(item);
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

  registerShelfItem(item: ShelfItemCatalogSpec): void {
    this.shelfItemsBySlug.set(item.slug, item);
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

  getShelfItem(slug: string): ShelfItemCatalogSpec | undefined {
    return this.shelfItemsBySlug.get(slug);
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

  listShelfItemSlugs(): readonly string[] {
    return [...this.shelfItemsBySlug.keys()].sort();
  }
}

export function createDefaultRegistry(): DeviceRegistry {
  return new DeviceRegistry({ includeBuiltins: true });
}
