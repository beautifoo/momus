import type { SiteHandler } from "./site-handler";
import type { SiteKey } from "./site-key";

export type SiteHandlers = Record<SiteKey, SiteHandler>;
