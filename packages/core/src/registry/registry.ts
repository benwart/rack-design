import type { DeviceMetadata, PortOverlay } from "../types.js";
import { BUILTIN_DEVICES } from "./builtins.js";

export interface DeviceRegistryOptions {
  readonly includeBuiltins?: boolean;
}

export class DeviceRegistry {
  private readonly metadataBySlug = new Map<string, DeviceMetadata>();
  private readonly overlaysBySlug = new Map<string, PortOverlay>();

  constructor(options: DeviceRegistryOptions = {}) {
    if (options.includeBuiltins ?? true) {
      for (const entry of BUILTIN_DEVICES) {
        this.registerMetadata(entry.metadata);
        this.registerOverlay(entry.overlay);
      }
    }
  }

  registerMetadata(metadata: DeviceMetadata): void {
    this.metadataBySlug.set(metadata.slug, metadata);
  }

  registerOverlay(overlay: PortOverlay): void {
    this.overlaysBySlug.set(overlay.slug, overlay);
  }

  getMetadata(slug: string): DeviceMetadata | undefined {
    return this.metadataBySlug.get(slug);
  }

  getOverlay(slug: string): PortOverlay | undefined {
    return this.overlaysBySlug.get(slug);
  }

  listSlugs(): readonly string[] {
    const slugs = new Set<string>([...this.metadataBySlug.keys(), ...this.overlaysBySlug.keys()]);
    return [...slugs].sort();
  }
}

export function createDefaultRegistry(): DeviceRegistry {
  return new DeviceRegistry({ includeBuiltins: true });
}
