import { clamp, round } from "es-toolkit/math";
import { words } from "es-toolkit/string";
import { DetectionLevel } from "./enums/detection-level";
import { storage } from "./helpers/storage-client";
import type { AnalysisResult } from "./types/analysis-result";
import type { DetectedAnalysisResult } from "./types/detected-analysis-result";
import type { ExtensionSettings } from "./types/extension-settings";
import type { RecordState } from "./types/record-state";
import type { Sensitivity } from "./types/sensitivity";
import type { SiteConfig } from "./types/site-config";
import type { SiteHandlerExtracted } from "./types/site-handler-extracted";
import type { SiteHandlers } from "./types/site-handlers";
import type { SiteKey } from "./types/site-key";

const BADGE_CLASS = "momus-ai-comment-badge";
const TEXT_CLASS = "momus-ai-comment-text";
const MARK_ATTR = "data-ai-comment-level";
const REASON_ATTR = "data-ai-comment-reasons";
const SCORE_ATTR = "data-ai-comment-score";

const DEFAULTS: ExtensionSettings = {
	enabled: true,
	sensitivity: 3,
	siteXEnabled: true,
	siteRedditEnabled: true,
	siteYoutubeEnabled: true,
	highlightLow: true,
	highlightMedium: true,
	highlightHigh: true,
	debugMode: false,
	scanIntervalMs: 3000,
};

const THRESHOLDS = [
	{ suspicious: 0, likely: 0, strong: 0 },
	{ suspicious: 3.0, likely: 4.5, strong: 6.0 },
	{ suspicious: 2.7, likely: 4.0, strong: 5.35 },
	{ suspicious: 2.4, likely: 3.5, strong: 4.7 },
	{ suspicious: 2.1, likely: 3.15, strong: 4.25 },
	{ suspicious: 1.8, likely: 2.8, strong: 3.8 },
] as const satisfies ReadonlyArray<{
	suspicious: number;
	likely: number;
	strong: number;
}>;

const normalizeSensitivity = (value: unknown): Sensitivity => {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return 3;
	return clamp(Math.round(parsed), 1, 5) as Sensitivity;
};

const SITE_CONFIG: SiteConfig = {
	x: { minChars: 36, minWords: 6, thresholdBoost: 0.1 },
	reddit: { minChars: 48, minWords: 7, thresholdBoost: -0.1 },
	youtube: { minChars: 34, minWords: 6, thresholdBoost: 0.0 },
};

const config: ExtensionSettings = {
	enabled: DEFAULTS.enabled,
	sensitivity: DEFAULTS.sensitivity,
	siteXEnabled: DEFAULTS.siteXEnabled,
	siteRedditEnabled: DEFAULTS.siteRedditEnabled,
	siteYoutubeEnabled: DEFAULTS.siteYoutubeEnabled,
	highlightLow: DEFAULTS.highlightLow,
	highlightMedium: DEFAULTS.highlightMedium,
	highlightHigh: DEFAULTS.highlightHigh,
	debugMode: DEFAULTS.debugMode,
	scanIntervalMs: DEFAULTS.scanIntervalMs,
};

const state = {
	records: new WeakMap<Element, RecordState>(),
	observer: null as MutationObserver | null,
	scanTimer: null as number | null,
	lastUrl: location.href,
	backupTimer: null as number | null,
};

const STRONG_PHRASES = [
	{ label: '"As an AI"', weight: 4.0, re: /\bas an ai\b/i },
	{
		label: '"As a language model"',
		weight: 4.0,
		re: /\bas a language model\b/i,
	},
	{
		label: "knowledge cutoff phrasing",
		weight: 3.8,
		re: /\b(?:as of|up to)\s+my\s+(?:last|latest)\s+(?:knowledge|training|update|cutoff)\b/i,
	},
	{
		label: '"Is there anything else"',
		weight: 3.3,
		re: /\bis there anything else\b/i,
	},
	{
		label: '"Based on the information provided"',
		weight: 3.2,
		re: /\bbased on the information provided\b/i,
	},
	{
		label: '"Hope this helps"',
		weight: 3.0,
		re: /\b(?:i\s+)?hope this helps\b/i,
	},
	{ label: '"Feel free to..."', weight: 2.7, re: /\bfeel free to\b/i },
	{
		label: '"Detailed breakdown"',
		weight: 2.6,
		re: /\b(?:detailed|comprehensive)\s+breakdown\b/i,
	},
	{
		label: '"Great question"',
		weight: 2.4,
		re: /\b(?:that'?s\s+a\s+)?great question\b/i,
	},
	{ label: '"Let me know if..."', weight: 2.4, re: /\blet me know if\b/i },
	{ label: '"Would you like..."', weight: 2.4, re: /\bwould you like\b/i },
	{
		label: '"You are absolutely right"',
		weight: 2.4,
		re: /\byou(?:'re| are)\s+absolutely right\b/i,
	},
	{
		label: '"Here is a..."',
		weight: 2.0,
		re: /\bhere is a\s+(?:quick|brief|short|detailed|comprehensive)\b/i,
	},
	{
		label: '"In conclusion" / "In summary"',
		weight: 2.4,
		re: /\b(?:in conclusion|in summary|to summarize)\b[,:]/i,
	},
	{
		label: '"It is worth noting that"',
		weight: 2.2,
		re: /\bit(?:'s| is)? worth noting that\b/i,
	},
	{
		label: "assistant-style opener",
		weight: 2.1,
		re: /(?:^|[\n.!?]\s+)(?:certainly|of course|absolutely)[!,.]/i,
	},
	{
		label: "apology/refusal framing",
		weight: 2.5,
		re: /\bi(?:'m| am)\s+sorry\b.{0,80}\b(?:cannot|can't|can not)\b/i,
	},
];

const SIGNIFICANCE_PHRASES = [
	{
		label: '"plays a pivotal/crucial role"',
		weight: 1.7,
		re: /\bplays?\s+a\s+(?:pivotal|crucial|key|vital|central|significant)\s+role\b/i,
	},
	{
		label: '"serves as" framing',
		weight: 1.5,
		re: /\b(?:serves?|stands?|acts?)\s+as\s+(?:a|an|the)\b/i,
	},
	{
		label: '"testament to"',
		weight: 1.5,
		re: /\b(?:a|an|is a)\s+testament to\b/i,
	},
	{
		label: '"underscores the importance"',
		weight: 1.5,
		re: /\bunderscor(?:e|es|ed|ing)\s+(?:the|its|their)\s+(?:importance|significance|role|value)\b/i,
	},
	{
		label: '"highlighting the importance"',
		weight: 1.5,
		re: /\bhighlight(?:ing|s?)\s+(?:the|its|their)\s+(?:importance|significance|role|value)\b/i,
	},
	{
		label: '"setting the stage for"',
		weight: 1.5,
		re: /\bsetting the stage for\b/i,
	},
	{
		label: '"marks a pivotal..."',
		weight: 1.5,
		re: /\bmarks?\s+a\s+pivotal\b/i,
	},
	{
		label: '"represents a shift"',
		weight: 1.4,
		re: /\brepresent(?:s|ing)\s+a\s+(?:significant\s+)?shift\b/i,
	},
	{
		label: '"evolving landscape"',
		weight: 1.4,
		re: /\bevolving landscape\b/i,
	},
	{
		label: '"reflects broader"',
		weight: 1.3,
		re: /\breflect(?:s|ing)\s+broader\b/i,
	},
	{
		label: '"contributes to the broader..."',
		weight: 1.3,
		re: /\bcontribut(?:es|ing)\s+to\s+(?:the\s+)?broader\b/i,
	},
	{
		label: '"valuable insights"',
		weight: 1.3,
		re: /\bvaluable insights?\b/i,
	},
	{ label: '"rich tapestry"', weight: 1.3, re: /\brich tapestry\b/i },
	{ label: '"focal point"', weight: 1.3, re: /\bfocal point\b/i },
	{ label: '"indelible mark"', weight: 1.4, re: /\bindelible mark\b/i },
	{ label: '"deeply rooted"', weight: 1.2, re: /\bdeeply rooted\b/i },
	{
		label: '"symbolizing..."',
		weight: 1.3,
		re: /\bsymboliz(?:e|es|ed|ing)\b/i,
	},
	{
		label: '"shaping the..."',
		weight: 1.3,
		re: /\bshap(?:e|es|ed|ing)\s+the\b/i,
	},
	{ label: '"key turning point"', weight: 1.5, re: /\bkey turning point\b/i },
];

const VAGUE_ATTRIBUTION = [
	{
		label: '"experts say/argue"',
		weight: 1.0,
		re: /\bexperts?\s+(?:say|argue|note|suggest|claim|believe)\b/i,
	},
	{
		label: '"many believe/argue"',
		weight: 1.0,
		re: /\bmany\s+(?:believe|argue|feel|think|suggest)\b/i,
	},
	{
		label: '"some critics / some argue"',
		weight: 1.0,
		re: /\bsome\s+(?:critics?|argue|suggest|believe|claim)\b/i,
	},
	{
		label: '"it has been suggested"',
		weight: 1.0,
		re: /\bit has been suggested\b/i,
	},
	{
		label: '"it is widely believed"',
		weight: 1.0,
		re: /\bit is widely\s+(?:believed|accepted|regarded)\b/i,
	},
	{ label: '"according to some"', weight: 1.0, re: /\baccording to some\b/i },
	{ label: '"various studies"', weight: 1.0, re: /\bvarious studies\b/i },
];

const NOTABILITY_ATTRIBUTION = [
	{
		label: '"independent coverage"',
		weight: 1.8,
		re: /\bindependent coverage\b/i,
	},
	{ label: '"profiled in"', weight: 1.5, re: /\bprofiled in\b/i },
	{
		label: '"leading expert"',
		weight: 1.5,
		re: /\b(?:written|authored)\s+by\s+a\s+leading expert\b/i,
	},
	{
		label: '"active social media presence"',
		weight: 1.6,
		re: /\bactive social media presence\b/i,
	},
	{
		label: '"media outlets" phrasing',
		weight: 1.4,
		re: /\b(?:local|regional|national|international|tech|business|music)\s+media outlets\b/i,
	},
	{
		label: "coverage-listing phrasing",
		weight: 1.4,
		re: /\b(?:featured in|covered by|cited in|mentioned in)\s+(?:the\s+)?[A-Z][\w&.-]+/,
	},
];

const KNOWLEDGE_GAP_PHRASES = [
	{
		label: '"while specific details are limited"',
		weight: 2.0,
		re: /\bwhile specific details are (?:limited|scarce)\b/i,
	},
	{
		label: '"not widely available/documented"',
		weight: 2.0,
		re: /\bnot widely (?:available|documented|disclosed)\b/i,
	},
	{
		label: '"provided/available sources"',
		weight: 2.1,
		re: /\bin the (?:provided|available) sources\b/i,
	},
	{
		label: '"available information"',
		weight: 1.8,
		re: /\bbased on (?:the )?available information\b/i,
	},
	{
		label: '"search results" disclaimer',
		weight: 2.0,
		re: /\bin the (?:available )?search results\b/i,
	},
];

const DIDACTIC_PHRASES = [
	{
		label: '"important/crucial to note"',
		weight: 1.6,
		re: /\bit(?:'s| is)\s+(?:important|critical|crucial)\s+to\s+(?:note|remember|consider)\b/i,
	},
	{ label: '"overall"', weight: 0.9, re: /(?:^|[\n.!?]\s+)overall[, ]/i },
	{ label: '"ensuring..."', weight: 1.2, re: /\bensur(?:e|es|ing)\b/i },
	{ label: '"align with"', weight: 1.2, re: /\balign(?:s|ed|ing)? with\b/i },
	{
		label: '"resonate with"',
		weight: 1.2,
		re: /\bresonat(?:e|es|ed|ing)? with\b/i,
	},
	{ label: '"encompassing"', weight: 1.2, re: /\bencompass(?:es|ed|ing)\b/i },
	{
		label: '"cultivating/fostering"',
		weight: 1.2,
		re: /\b(?:cultivat(?:e|es|ed|ing)|foster(?:ing|ed|s)?)\b/i,
	},
];

const PROMOTIONAL_PHRASES = [
	{
		label: '"boasts a/an/the"',
		weight: 1.4,
		re: /\bboasts?\s+(?:a|an|the)\b/i,
	},
	{
		label: '"enhancing its/their..."',
		weight: 1.3,
		re: /\benhanc(?:ing|es?)\s+(?:its|their|the)\b/i,
	},
	{ label: '"commitment to"', weight: 1.3, re: /\bcommitment to\b/i },
	{ label: '"natural beauty"', weight: 1.5, re: /\bnatural beauty\b/i },
	{
		label: '"nestled..." phrasing',
		weight: 1.5,
		re: /\bnestled(?: within| in)?\b/i,
	},
	{ label: '"in the heart of"', weight: 1.5, re: /\bin the heart of\b/i },
	{ label: '"worth visiting"', weight: 1.6, re: /\bworth visiting\b/i },
	{ label: '"gateway to"', weight: 1.5, re: /\bgateway to\b/i },
	{
		label: '"seamlessly connecting"',
		weight: 1.6,
		re: /\bseamlessly connecting\b/i,
	},
	{
		label: '"thoughtfully..." promotional phrasing',
		weight: 1.3,
		re: /\bthoughtfully\b/i,
	},
	{
		label: '"breathtaking/scenic"',
		weight: 1.2,
		re: /\b(?:breathtaking|scenic)\b/i,
	},
	{
		label: '"rich cultural heritage"',
		weight: 1.5,
		re: /\brich cultural heritage\b/i,
	},
];

const CHALLENGE_OUTLOOK_PHRASES = [
	{
		label: '"despite ... faces challenges"',
		weight: 1.8,
		re: /\bdespite\b.{0,90}\bfaces?\s+(?:several\s+)?challenges\b/is,
	},
	{
		label: '"despite these challenges"',
		weight: 1.7,
		re: /\bdespite these challenges\b/i,
	},
	{
		label: '"future outlook/prospects"',
		weight: 1.8,
		re: /\bfuture\s+(?:outlook|prospects?)\b/i,
	},
	{
		label: '"ongoing initiatives"',
		weight: 1.1,
		re: /\bongoing initiatives\b/i,
	},
	{
		label: '"continues to thrive/evolve"',
		weight: 1.3,
		re: /\bcontinues?\s+to\s+(?:thrive|evolve)\b/i,
	},
];

const AI_VOCAB = [
	{ label: "delve", re: /\bdelv(?:e|es|ed|ing)\b/i },
	{ label: "tapestry", re: /\btapestry\b/i },
	{ label: "vibrant", re: /\bvibrant\b/i },
	{ label: "pivotal", re: /\bpivotal\b/i },
	{ label: "underscore", re: /\bunderscor(?:e|es|ed|ing)\b/i },
	{ label: "testament", re: /\btestament\b/i },
	{ label: "fostering", re: /\bfoster(?:ing|ed|s)?\b/i },
	{ label: "garnered", re: /\bgarner(?:ed|ing|s)?\b/i },
	{ label: "intricate", re: /\bintric(?:ate|acy|acies)\b/i },
	{ label: "showcase", re: /\bshowcas(?:e|es|ed|ing)\b/i },
	{ label: "groundbreaking", re: /\bgroundbreaking\b/i },
	{ label: "nestled", re: /\bnestled\b/i },
	{ label: "renowned", re: /\brenowned\b/i },
	{ label: "multifaceted", re: /\bmultifaceted\b/i },
	{ label: "nuanced", re: /\bnuanced\b/i },
	{ label: "interplay", re: /\binterplay\b/i },
	{ label: "enduring", re: /\benduring\b/i },
	{ label: "valuable insights", re: /\bvaluable insights?\b/i },
	{ label: "evolving landscape", re: /\bevolving landscape\b/i },
	{ label: "rich tapestry", re: /\brich tapestry\b/i },
	{
		label: "landscape",
		re: /\b(?:political|social|cultural|economic|digital|competitive|media)\s+landscape\b|\blandscape of\b/i,
	},
	{
		label: "key",
		re: /\bkey\s+(?:role|moment|factor|issue|aspect|point|driver|theme|part)\b/i,
	},
	{ label: "align with", re: /\balign(?:s|ed|ing)? with\b/i },
	{ label: "emphasizing", re: /\bemphasiz(?:e|es|ed|ing)\b/i },
	{ label: "enhance", re: /\benhanc(?:e|es|ed|ing)\b/i },
	{ label: "highlight", re: /\bhighlight(?:s|ed|ing)?\b/i },
	{ label: "valuable", re: /\bvaluable\b/i },
	{ label: "crucial", re: /\bcrucial\b/i },
	{ label: "additionally", re: /(?:^|[\n.!?]\s+)additionally[, ]/i },
	{ label: "moreover", re: /(?:^|[\n.!?]\s+)moreover[, ]/i },
	{ label: "furthermore", re: /(?:^|[\n.!?]\s+)furthermore[, ]/i },
	{ label: "vital", re: /\bvital\b/i },
	{ label: "profound", re: /\bprofound\b/i },
	{ label: "seamlessly", re: /\bseamlessly\b/i },
	{ label: "diverse", re: /\bdiverse\b/i },
	{ label: "dynamic hub", re: /\bdynamic hub\b/i },
	{ label: "holds the distinction", re: /\bholds?\s+the\s+distinction\b/i },
	{ label: "cherished", re: /\bcherished\b/i },
	{ label: "flourish", re: /\bflourish(?:es|ed|ing)?\b/i },
];

const SITE_HANDLERS: SiteHandlers = {
	x: {
		isActive() {
			return location.hostname === "x.com";
		},
		getEntries() {
			// A quoted post is a nested article: its text belongs to another author.
			return document.querySelectorAll("article:not(article article)");
		},
		extract(entry: Element) {
			const textEl = entry.querySelector(
				'[data-testid="tweetText"], [dir="auto"][lang]:not(article article *)',
			);
			if (!textEl) return null;
			const text = normalizeText(
				(textEl as HTMLElement).innerText || textEl.textContent || "",
			);
			if (!text) return null;
			const timeLink =
				entry.querySelector('a[href*="/status/"] time')?.closest("a") ||
				entry.querySelector('a[href*="/status/"]');
			const authorRow =
				entry.querySelector('[data-testid="User-Name"] a[role="link"] > div') ||
				entry.querySelector('[data-testid="User-Name"] > div:first-child') ||
				entry.querySelector('[data-testid="User-Name"]') ||
				// On a post's own page, buttons follow the author block.
				entry.querySelector("[data-anchor-to-hovered-child]:has(+ div)") ||
				entry.querySelector("[data-anchor-to-hovered-child]")?.parentElement;
			const anchorEl = (authorRow || timeLink || textEl) as Element;
			return { text, textEl, anchorEl, dimTarget: entry };
		},
	},
	reddit: {
		isActive() {
			return location.hostname.endsWith("reddit.com");
		},
		getEntries() {
			return document.querySelectorAll("shreddit-comment");
		},
		extract(entry: Element) {
			const textEl =
				entry.querySelector('[id$="-comment-rtjson-content"]') ||
				entry.querySelector('[slot="comment"] [data-testid="comment"]') ||
				entry.querySelector('[slot="comment"]');
			if (!textEl) return null;
			const text = normalizeText(
				(textEl as HTMLElement).innerText || textEl.textContent || "",
			);
			if (!text) return null;
			const anchorEl =
				entry.querySelector('[slot="commentMeta"]') ||
				textEl.parentElement ||
				textEl;
			return { text, textEl, anchorEl: anchorEl as Element, dimTarget: entry };
		},
	},
	youtube: {
		isActive() {
			return (
				location.hostname.includes("youtube.com") &&
				location.pathname === "/watch"
			);
		},
		getEntries() {
			const viewModels = document.querySelectorAll("ytd-comment-view-model");
			if (viewModels.length > 0) {
				return viewModels;
			}
			return document.querySelectorAll("ytd-comment-thread-renderer");
		},
		extract(entry: Element) {
			const textEl =
				entry.querySelector("#content-text") ||
				entry.querySelector("yt-attributed-string#content-text") ||
				entry.querySelector("#expander #content-text");
			if (!textEl) return null;
			const text = normalizeText(
				(textEl as HTMLElement).innerText || textEl.textContent || "",
			);
			if (!text) return null;
			const anchorEl =
				entry.querySelector("#header-author") ||
				entry.querySelector("#author-text") ||
				entry.querySelector("#header") ||
				textEl;
			const dimTarget =
				entry.querySelector("#body") || entry.querySelector("#main") || entry;
			return { text, textEl, anchorEl, dimTarget };
		},
	},
};
const hydrateConfig = async () => {
	const stored = await storage.getMany(DEFAULTS);
	Object.assign(config, stored, {
		sensitivity: normalizeSensitivity(stored.sensitivity),
	});
};

const init = async () => {
	await hydrateConfig();
	setupObservers();
	setupNavigationHooks();
	scheduleScan(40);

	storage.onChanged((changes) => {
		let shouldRescan = false;

		if (changes.enabled) {
			config.enabled = Boolean(changes.enabled.newValue);
			if (!config.enabled) {
				clearDecorations();
			} else {
				shouldRescan = true;
			}
		}

		if (changes.sensitivity) {
			config.sensitivity = normalizeSensitivity(changes.sensitivity.newValue);
			shouldRescan = true;
		}

		if (changes.siteXEnabled) {
			config.siteXEnabled = Boolean(changes.siteXEnabled.newValue);
			shouldRescan = true;
		}

		if (changes.siteRedditEnabled) {
			config.siteRedditEnabled = Boolean(changes.siteRedditEnabled.newValue);
			shouldRescan = true;
		}

		if (changes.siteYoutubeEnabled) {
			config.siteYoutubeEnabled = Boolean(changes.siteYoutubeEnabled.newValue);
			shouldRescan = true;
		}

		if (changes.highlightLow) {
			config.highlightLow = Boolean(changes.highlightLow.newValue);
			shouldRescan = true;
		}

		if (changes.highlightMedium) {
			config.highlightMedium = Boolean(changes.highlightMedium.newValue);
			shouldRescan = true;
		}

		if (changes.highlightHigh) {
			config.highlightHigh = Boolean(changes.highlightHigh.newValue);
			shouldRescan = true;
		}

		if (changes.debugMode) {
			config.debugMode = Boolean(changes.debugMode.newValue);
			shouldRescan = true;
		}

		if (changes.scanIntervalMs) {
			config.scanIntervalMs = clampScanInterval(
				Number(changes.scanIntervalMs.newValue),
			);
			resetBackupTimer();
		}

		if (shouldRescan) {
			rescanAll();
		}
	});
};

const setupObservers = () => {
	if (state.observer) return;

	const startObserver = () => {
		if (!document.body || state.observer) return;
		state.observer = new MutationObserver(() => scheduleScan(140));
		state.observer.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
		});
	};

	if (document.body) {
		startObserver();
	} else {
		window.addEventListener("DOMContentLoaded", startObserver, {
			once: true,
		});
	}

	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") {
			scheduleScan(80);
		}
	});

	window.addEventListener("yt-navigate-finish", () => scheduleScan(120));
	window.addEventListener("momus:urlchange", () => handleUrlChange());

	resetBackupTimer();
};

const clampScanInterval = (value: number): number => {
	if (!Number.isFinite(value)) return DEFAULTS.scanIntervalMs;
	return clamp(Math.round(value), 500, 15000);
};

const resetBackupTimer = () => {
	if (state.backupTimer !== null) {
		clearInterval(state.backupTimer);
	}

	state.backupTimer = window.setInterval(() => {
		if (config.enabled && document.visibilityState === "visible") {
			scheduleScan(0);
		}
	}, clampScanInterval(config.scanIntervalMs));
};

const isSiteEnabled = (site: SiteKey): boolean => {
	if (site === "x") return config.siteXEnabled;
	if (site === "reddit") return config.siteRedditEnabled;
	return config.siteYoutubeEnabled;
};

const shouldHighlightLevel = (
	level: Exclude<DetectionLevel, DetectionLevel.None>,
) => {
	if (level === DetectionLevel.Low) return config.highlightLow;
	if (level === DetectionLevel.Medium) return config.highlightMedium;
	return config.highlightHigh;
};

const setupNavigationHooks = () => {
	window.addEventListener("popstate", handleUrlChange);
	window.addEventListener("hashchange", handleUrlChange);

	const urlChangeCapableWindow = window as Window & { onurlchange?: unknown };
	if (typeof urlChangeCapableWindow.onurlchange !== "undefined") {
		window.addEventListener("urlchange", handleUrlChange);
	}

	const historyWithFlag = history as History & {
		__aiCommentHighlighterPatched?: boolean;
	};
	if (historyWithFlag.__aiCommentHighlighterPatched) return;

	historyWithFlag.__aiCommentHighlighterPatched = true;

	const originalPushState = history.pushState.bind(history);
	const originalReplaceState = history.replaceState.bind(history);

	history.pushState = function (
		data: unknown,
		unused: string,
		url?: string | URL | null,
	) {
		const value = originalPushState.apply(this, [data, unused, url]);
		handleUrlChange();
		return value;
	};

	history.replaceState = function (
		data: unknown,
		unused: string,
		url?: string | URL | null,
	) {
		const value = originalReplaceState.apply(this, [data, unused, url]);
		handleUrlChange();
		return value;
	};
};

const handleUrlChange = () => {
	if (state.lastUrl === location.href) return;
	state.lastUrl = location.href;
	window.setTimeout(() => {
		clearDecorations();
		scheduleScan(120);
	}, 80);
};

const scheduleScan = (delay: number): void => {
	if (state.scanTimer !== null) {
		clearTimeout(state.scanTimer);
	}
	state.scanTimer = window.setTimeout(scanPage, delay);
};

const scanPage = () => {
	if (!config.enabled) return;

	const activeSite = getActiveSite();
	if (!activeSite) return;
	if (!isSiteEnabled(activeSite)) {
		clearDecorations();
		return;
	}

	const handler = SITE_HANDLERS[activeSite];
	const entries = handler.getEntries();

	for (const entry of Array.from(entries)) {
		processEntry(activeSite, entry, handler);
	}
};

const processEntry = (
	siteKey: SiteKey,
	entry: Element,
	handler: SiteHandlers[SiteKey],
) => {
	const extracted = handler.extract(entry);
	if (!extracted) {
		clearEntry(entry);
		return;
	}

	const fingerprint = makeFingerprint(extracted.text);
	const existing = state.records.get(entry);

	if (existing && existing.fingerprint === fingerprint) {
		return;
	}

	const result = analyzeText(extracted.text, siteKey);

	if (!result || result.level === DetectionLevel.None) {
		clearEntry(entry, extracted);
		state.records.set(entry, {
			fingerprint,
			level: DetectionLevel.None,
			badge: null,
			textEl: extracted.textEl,
			dimTarget: extracted.dimTarget,
		});
		return;
	}

	applyDecorations(
		entry,
		extracted,
		fingerprint,
		result as DetectedAnalysisResult,
	);
};

const analyzeText = (text: string, siteKey: SiteKey): AnalysisResult | null => {
	const normalized = normalizeText(text);
	const siteConfig = SITE_CONFIG[siteKey] || SITE_CONFIG.reddit;

	if (
		!normalized ||
		normalized.length < siteConfig.minChars ||
		words(normalized).length < siteConfig.minWords
	) {
		return null;
	}

	const reasons = [];
	let score = 0;
	let strongSignals = 0;
	let mediumSignals = 0;
	let weakSignals = 0;

	for (const pattern of STRONG_PHRASES) {
		if (pattern.re.test(normalized)) {
			score += pattern.weight;
			reasons.push(pattern.label);
			strongSignals += 1;
		}
	}

	for (const pattern of SIGNIFICANCE_PHRASES) {
		if (pattern.re.test(normalized)) {
			score += pattern.weight;
			reasons.push(pattern.label);
			mediumSignals += 1;
		}
	}

	let attributionHits = 0;
	for (const pattern of VAGUE_ATTRIBUTION) {
		if (pattern.re.test(normalized)) {
			attributionHits += 1;
			reasons.push(pattern.label);
		}
	}
	if (attributionHits > 0) {
		score += Math.min(attributionHits, 2);
		mediumSignals += attributionHits;
	}

	let notabilityHits = 0;
	for (const pattern of NOTABILITY_ATTRIBUTION) {
		if (pattern.re.test(normalized)) {
			score += pattern.weight;
			reasons.push(pattern.label);
			notabilityHits += 1;
		}
	}
	mediumSignals += notabilityHits;

	let knowledgeHits = 0;
	for (const pattern of KNOWLEDGE_GAP_PHRASES) {
		if (pattern.re.test(normalized)) {
			score += pattern.weight;
			reasons.push(pattern.label);
			knowledgeHits += 1;
		}
	}
	strongSignals += knowledgeHits;

	let didacticHits = 0;
	for (const pattern of DIDACTIC_PHRASES) {
		if (pattern.re.test(normalized)) {
			score += pattern.weight;
			reasons.push(pattern.label);
			didacticHits += 1;
		}
	}
	mediumSignals += didacticHits;

	let promotionalHits = 0;
	for (const pattern of PROMOTIONAL_PHRASES) {
		if (pattern.re.test(normalized)) {
			score += pattern.weight;
			reasons.push(pattern.label);
			promotionalHits += 1;
		}
	}
	mediumSignals += promotionalHits;

	let outlookHits = 0;
	for (const pattern of CHALLENGE_OUTLOOK_PHRASES) {
		if (pattern.re.test(normalized)) {
			score += pattern.weight;
			reasons.push(pattern.label);
			outlookHits += 1;
		}
	}
	mediumSignals += outlookHits;

	const structural = analyzeStructure(normalized);
	if (structural.length > 0) {
		for (const item of structural) {
			score += item.weight;
			reasons.push(item.label);
		}
		mediumSignals += structural.length;
	}

	const vocabHits = [];
	for (const pattern of AI_VOCAB) {
		if (pattern.re.test(normalized)) {
			vocabHits.push(pattern.label);
		}
	}

	if (vocabHits.length >= 1) {
		const vocabScore = Math.min(vocabHits.length * 0.65, 3.2);
		score += vocabScore;
		reasons.push(`AI vocabulary: ${vocabHits.join(", ")}`);
		weakSignals += vocabHits.length;
	}

	const threshold = THRESHOLDS[config.sensitivity] || THRESHOLDS[3];
	const adjusted = round(score, 1);
	const qualifies =
		strongSignals >= 1 ||
		mediumSignals >= 2 ||
		(mediumSignals >= 1 && weakSignals >= 2) ||
		weakSignals >= 3 ||
		adjusted >= threshold.likely;

	if (!qualifies) {
		return { level: DetectionLevel.None, score: adjusted, reasons };
	}

	const suspicious = threshold.suspicious + siteConfig.thresholdBoost;
	const likely = threshold.likely + siteConfig.thresholdBoost;
	const strong = threshold.strong + siteConfig.thresholdBoost;

	let level: DetectionLevel = DetectionLevel.None;
	if (adjusted >= strong) {
		level = DetectionLevel.High;
	} else if (adjusted >= likely) {
		level = DetectionLevel.Medium;
	} else if (adjusted >= suspicious) {
		level = DetectionLevel.Low;
	}

	return {
		level,
		score: adjusted,
		reasons,
	};
};

const analyzeStructure = (
	text: string,
): Array<{ label: string; weight: number }> => {
	const hits: Array<{ label: string; weight: number }> = [];
	const sentenceCount = (text.match(/[.!?]+(?:\s|$)/g) || []).length;
	const paragraphCount = text.split(/\n{2,}/).filter(Boolean).length;

	const emDashCount = (text.match(/—/g) || []).length;
	if (emDashCount >= 3) {
		hits.push({ label: `em dash overuse (${emDashCount})`, weight: 1.3 });
	} else if (emDashCount === 2) {
		hits.push({ label: "multiple em dashes", weight: 0.8 });
	}

	const transitionStarts =
		text.match(
			/(?:^|[.!?]\s+)(?:additionally|furthermore|moreover|however|in addition)[,\s]/gim,
		) || [];
	if (transitionStarts.length >= 2) {
		hits.push({ label: "stacked transition openers", weight: 1.35 });
	} else if (transitionStarts.length === 1) {
		hits.push({ label: "formal transition opener", weight: 1.0 });
	}

	if (
		/\bnot only\b.{1,90}\bbut\b/is.test(text) ||
		/\bnot just\b.{1,90}\bbut\b/is.test(text)
	) {
		hits.push({ label: '"not only/not just ... but"', weight: 1.2 });
	}

	if (
		/\bnot\b.{1,50}\bbut\b/is.test(text) ||
		/\bnot\b.{1,50}\bit'?s\b/is.test(text)
	) {
		hits.push({ label: "negative parallelism framing", weight: 1.2 });
	}

	if (/\b(?:boasts?|features?|offers?)\s+(?:a|an|the)\b/i.test(text)) {
		hits.push({
			label: "copulative avoidance via boasts/features/offers",
			weight: 1.15,
		});
	}

	const trailingAnalysis =
		text.match(
			/,\s*(?:highlighting|underscoring|emphasizing|reflecting|symbolizing|contributing|ensuring|demonstrating|showcasing|embodying)\b/gi,
		) || [];
	if (trailingAnalysis.length >= 2) {
		hits.push({ label: "multiple trailing analysis clauses", weight: 1.45 });
	} else if (trailingAnalysis.length === 1) {
		hits.push({ label: "trailing analysis clause", weight: 0.9 });
	}

	const triplets =
		text.match(
			/\b[\w'-]+(?:\s+[\w'-]+){0,2},\s+[\w'-]+(?:\s+[\w'-]+){0,2},?\s+and\s+[\w'-]+(?:\s+[\w'-]+){0,2}\b/gi,
		) || [];
	if (triplets.length >= 2) {
		hits.push({ label: "repeated rule-of-three phrasing", weight: 1.35 });
	} else if (triplets.length === 1) {
		hits.push({ label: "rule-of-three phrasing", weight: 0.9 });
	}

	const suchAsLists =
		text.match(
			/\bsuch as\s+[\w"'()-]+(?:,\s*[\w"'()-]+){1,},?\s+and\s+[\w"'()-]+/gi,
		) || [];
	if (suchAsLists.length >= 1) {
		hits.push({
			label: '"such as ..." exhaustive list framing',
			weight: 1.05,
		});
	}

	const falseRanges =
		text.match(
			/\bfrom\s+[\w'"()/-]+(?:\s+[\w'"()/-]+){0,4}\s+to\s+[\w'"()/-]+(?:\s+[\w'"()/-]+){0,4}\b/gi,
		) || [];
	if (falseRanges.length >= 2) {
		hits.push({
			label: 'multiple "from ... to ..." rhetorical ranges',
			weight: 1.1,
		});
	}

	const listItems = text.match(/(?:^|\n)\s*(?:[-*]|\d+\.)\s+\S+/gm) || [];
	if (listItems.length >= 3) {
		hits.push({ label: "formatted list in a casual comment", weight: 2.1 });
	} else if (listItems.length === 2) {
		hits.push({
			label: "formatted mini-list in a casual comment",
			weight: 1.2,
		});
	}

	const numberedOutline = text.match(/\b\d+\.\s+[A-Z][^:]{2,40}:\s+/g) || [];
	if (numberedOutline.length >= 2) {
		hits.push({ label: "outline-style numbered headers", weight: 1.4 });
	}

	const titleCaseHeadings =
		text.match(/(?:^|\n)(?:[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,5}):/gm) || [];
	if (titleCaseHeadings.length >= 1) {
		hits.push({
			label: "title-case heading in a casual comment",
			weight: 1.0,
		});
	}

	if (paragraphCount >= 2 && sentenceCount >= 4 && text.length >= 280) {
		hits.push({ label: "essay-like multi-paragraph comment", weight: 1.1 });
	} else if (sentenceCount >= 4 && text.length >= 220) {
		hits.push({ label: "essay-like polished comment", weight: 0.85 });
	}

	if (/[“”‘’]/.test(text)) {
		hits.push({
			label: "curly quotes/apostrophes in casual comment",
			weight: 0.8,
		});
	}

	if (/[\u{1F300}-\u{1FAFF}]/u.test(text)) {
		hits.push({ label: "emoji-decorated writing", weight: 1.0 });
	}

	return hits;
};

const applyDecorations = (
	entry: Element,
	extracted: SiteHandlerExtracted,
	fingerprint: string,
	result: DetectedAnalysisResult,
) => {
	clearEntry(entry, extracted);

	const highlighted = shouldHighlightLevel(result.level);
	if (highlighted) {
		extracted.textEl.classList.add(TEXT_CLASS);
		extracted.textEl.setAttribute(MARK_ATTR, result.level);
	}

	if (config.debugMode) {
		extracted.textEl.setAttribute(REASON_ATTR, result.reasons.join(" | "));
		extracted.textEl.setAttribute(SCORE_ATTR, String(result.score));
		(extracted.textEl as HTMLElement).title = buildTooltip(result);
	} else {
		extracted.textEl.removeAttribute(REASON_ATTR);
		extracted.textEl.removeAttribute(SCORE_ATTR);
		extracted.textEl.removeAttribute("title");
	}

	const badge = document.createElement("span");
	badge.className = BADGE_CLASS;
	badge.setAttribute("data-level", result.level);
	badge.textContent = buildBadgeText(result);
	if (config.debugMode) {
		badge.title = buildTooltip(result);
	} else {
		badge.removeAttribute("title");
	}

	if (extracted.anchorEl) {
		extracted.anchorEl
			.querySelectorAll(`:scope > .${BADGE_CLASS}`)
			.forEach((node: Element) => {
				node.remove();
			});
		extracted.anchorEl.appendChild(badge);
	}

	state.records.set(entry, {
		fingerprint,
		level: result.level,
		badge,
		textEl: extracted.textEl,
		dimTarget: extracted.dimTarget,
	});
};

const clearDecorations = () => {
	document.querySelectorAll(`.${BADGE_CLASS}`).forEach((node) => {
		node.remove();
	});
	document
		.querySelectorAll(`.${TEXT_CLASS}, [${REASON_ATTR}]`)
		.forEach((node) => {
			node.classList.remove(TEXT_CLASS);
			node.removeAttribute(MARK_ATTR);
			node.removeAttribute(REASON_ATTR);
			node.removeAttribute(SCORE_ATTR);
			node.removeAttribute("title");
		});
	state.records = new WeakMap();
};

const clearEntry = (
	entry: Element,
	extracted?: { textEl?: Element | null; dimTarget?: Element | null } | null,
) => {
	const record = state.records.get(entry);
	const textEl = extracted?.textEl ? extracted.textEl : record?.textEl;
	const badge = record?.badge;

	if (badge?.isConnected) {
		badge.remove();
	}

	if (textEl) {
		textEl.classList.remove(TEXT_CLASS);
		textEl.removeAttribute(MARK_ATTR);
		textEl.removeAttribute(REASON_ATTR);
		textEl.removeAttribute(SCORE_ATTR);
		textEl.removeAttribute("title");
	}
};

const rescanAll = () => {
	clearDecorations();
	state.records = new WeakMap();
	scheduleScan(20);
};

const getActiveSite = (): SiteKey | null => {
	for (const [key, handler] of Object.entries(SITE_HANDLERS)) {
		if (handler.isActive()) return key as SiteKey;
	}
	return null;
};

const makeFingerprint = (text: string): string => {
	const normalized = normalizeText(text);
	return `${normalized.length}:${normalized.slice(0, 90)}:${normalized.slice(-90)}`;
};

const buildBadgeText = (result: {
	level: DetectedAnalysisResult["level"];
	score: number;
}): string => {
	if (config.debugMode) {
		return `${getBadgeLabel(result.level)} (${result.score})`;
	}
	return getBadgeLabel(result.level);
};

const buildTooltip = (
	result: Pick<AnalysisResult, "score" | "reasons">,
): string => {
	if (!config.debugMode) {
		return "";
	}
	return `Score: ${result.score}\nSignals:\n- ${result.reasons.join("\n- ")}`;
};

const getBadgeLabel = (
	level: Exclude<DetectionLevel, DetectionLevel.None>,
): string => {
	switch (level) {
		case DetectionLevel.High:
			return "AI-generated";
		case DetectionLevel.Medium:
			return "Likely AI-generated";
		case DetectionLevel.Low:
			return "Possibly AI-generated";
		default:
			return "Unknown";
	}
};

const normalizeText = (text: string | null | undefined): string =>
	(text || "")
		.replace(/\u00a0/g, " ")
		.replace(/\r/g, "")
		.replace(/[ \t\f\v]+/g, " ")
		.replace(/\n{3,}/g, "\n\n")
		.trim();

void init();
