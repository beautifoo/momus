import type { SiteConfigEntry } from "./site-config-entry";
import type { SiteKey } from "./site-key";

export type SiteConfig = Record<SiteKey, SiteConfigEntry>;
