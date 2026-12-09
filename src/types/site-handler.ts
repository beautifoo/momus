import type { SiteHandlerExtracted } from "./site-handler-extracted";

export interface SiteHandler {
	extract(entry: Element): SiteHandlerExtracted | null;
	getEntries(): NodeListOf<Element>;
	isActive(): boolean;
}
