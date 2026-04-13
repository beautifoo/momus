import type { BackgroundSettings } from "./background-settings";

export interface ExtensionSettings extends BackgroundSettings {
	debugMode: boolean;
	highlightHigh: boolean;
	highlightLow: boolean;
	highlightMedium: boolean;
	scanIntervalMs: number;
	siteRedditEnabled: boolean;
	siteXEnabled: boolean;
	siteYoutubeEnabled: boolean;
}
