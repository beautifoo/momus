import { clamp } from "es-toolkit/math";
import { DetectionLevel } from "./enums/detection-level";
import { storage } from "./helpers/storage-client";
import type { ExtensionSettings } from "./types/extension-settings";
import type { PreviewLevel } from "./types/preview-level";
import type { Sensitivity } from "./types/sensitivity";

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

const enabledInput = document.getElementById("enabled") as HTMLInputElement;
const sensitivityInput = document.getElementById(
	"sensitivity",
) as HTMLInputElement;
const sensitivityValueEl = document.getElementById(
	"sensitivityValue",
) as HTMLOutputElement;
const siteXInput = document.getElementById("siteXEnabled") as HTMLInputElement;
const siteRedditInput = document.getElementById(
	"siteRedditEnabled",
) as HTMLInputElement;
const siteYoutubeInput = document.getElementById(
	"siteYoutubeEnabled",
) as HTMLInputElement;
const highlightLowInput = document.getElementById(
	"highlightLow",
) as HTMLInputElement;
const highlightMediumInput = document.getElementById(
	"highlightMedium",
) as HTMLInputElement;
const highlightHighInput = document.getElementById(
	"highlightHigh",
) as HTMLInputElement;
const previewLevelInput = document.getElementById(
	"previewLevel",
) as HTMLSelectElement;
const previewBadgeEl = document.getElementById(
	"previewBadge",
) as HTMLSpanElement;
const previewTextEl = document.getElementById(
	"previewText",
) as HTMLParagraphElement;
const debugModeInput = document.getElementById("debugMode") as HTMLInputElement;
const scanIntervalInput = document.getElementById(
	"scanIntervalMs",
) as HTMLInputElement;
const scanIntervalValueEl = document.getElementById(
	"scanIntervalValue",
) as HTMLOutputElement;
const resetButton = document.getElementById("resetButton") as HTMLButtonElement;
const statusEl = document.getElementById("status") as HTMLDivElement;

const normalizeSensitivity = (value: unknown): Sensitivity => {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return 3;
	return clamp(Math.round(parsed), 1, 5) as Sensitivity;
};

const clampScanInterval = (value: number): number => {
	if (!Number.isFinite(value)) return DEFAULTS.scanIntervalMs;
	return clamp(Math.round(value), 500, 15000);
};

const readSettings = async (): Promise<ExtensionSettings> => {
	const stored = await storage.getMany(DEFAULTS);
	return {
		...stored,
		sensitivity: normalizeSensitivity(stored.sensitivity),
		scanIntervalMs: clampScanInterval(stored.scanIntervalMs),
	};
};

const writeSettings = async (
	partial: Partial<ExtensionSettings>,
): Promise<boolean> => {
	const payload: Partial<ExtensionSettings> = {};

	if (partial.enabled !== undefined) {
		payload.enabled = partial.enabled;
	}
	if (partial.sensitivity !== undefined) {
		payload.sensitivity = normalizeSensitivity(partial.sensitivity);
	}
	if (partial.siteXEnabled !== undefined) {
		payload.siteXEnabled = partial.siteXEnabled;
	}
	if (partial.siteRedditEnabled !== undefined) {
		payload.siteRedditEnabled = partial.siteRedditEnabled;
	}
	if (partial.siteYoutubeEnabled !== undefined) {
		payload.siteYoutubeEnabled = partial.siteYoutubeEnabled;
	}
	if (partial.highlightLow !== undefined) {
		payload.highlightLow = partial.highlightLow;
	}
	if (partial.highlightMedium !== undefined) {
		payload.highlightMedium = partial.highlightMedium;
	}
	if (partial.highlightHigh !== undefined) {
		payload.highlightHigh = partial.highlightHigh;
	}
	if (partial.debugMode !== undefined) {
		payload.debugMode = partial.debugMode;
	}
	if (partial.scanIntervalMs !== undefined) {
		payload.scanIntervalMs = clampScanInterval(partial.scanIntervalMs);
	}

	try {
		await storage.set(payload);
		setStatus("Saved", "ok");
		return true;
	} catch (error) {
		console.error("Failed to save settings", error);
		setStatus("Failed to save settings", "error");
		return false;
	}
};

const setStatus = (message: string, kind: "ok" | "error") => {
	statusEl.textContent = message;
	statusEl.dataset.kind = kind;
	window.setTimeout(() => {
		if (statusEl.textContent === message) {
			statusEl.textContent = "";
			delete statusEl.dataset.kind;
		}
	}, 1600);
};

const getCurrentPreviewLevel = (): PreviewLevel => {
	const value = previewLevelInput.value;
	if (value === DetectionLevel.Low) {
		return DetectionLevel.Low;
	}
	if (value === DetectionLevel.Medium) {
		return DetectionLevel.Medium;
	}
	if (value === DetectionLevel.High) {
		return DetectionLevel.High;
	}
	return DetectionLevel.Medium;
};

const levelLabel = (level: PreviewLevel): string => {
	if (level === DetectionLevel.High) return "AI-generated";
	if (level === DetectionLevel.Medium) return "Likely AI-generated";
	return "Possibly AI-generated";
};

const updatePreview = () => {
	sensitivityValueEl.textContent = `${normalizeSensitivity(Number(sensitivityInput.value))} / 5`;

	const level = getCurrentPreviewLevel();
	const highlighted =
		(level === DetectionLevel.Low && highlightLowInput.checked) ||
		(level === DetectionLevel.Medium && highlightMediumInput.checked) ||
		(level === DetectionLevel.High && highlightHighInput.checked);

	previewBadgeEl.setAttribute("data-level", level);
	previewBadgeEl.textContent = levelLabel(level);

	if (!enabledInput.checked) {
		previewTextEl.textContent = "Quell is disabled globally.";
	} else if (!highlighted) {
		previewTextEl.textContent = "This level will show a badge only.";
	} else {
		previewTextEl.textContent = "This level will be highlighted.";
	}

	previewTextEl.dataset.dimmed = "false";
	scanIntervalValueEl.textContent = `${clampScanInterval(Number(scanIntervalInput.value))} ms`;
};

const applySettingsToForm = (settings: ExtensionSettings) => {
	enabledInput.checked = settings.enabled;
	sensitivityInput.value = String(settings.sensitivity);
	sensitivityValueEl.textContent = `${settings.sensitivity} / 5`;
	siteXInput.checked = settings.siteXEnabled;
	siteRedditInput.checked = settings.siteRedditEnabled;
	siteYoutubeInput.checked = settings.siteYoutubeEnabled;
	highlightLowInput.checked = settings.highlightLow;
	highlightMediumInput.checked = settings.highlightMedium;
	highlightHighInput.checked = settings.highlightHigh;
	debugModeInput.checked = settings.debugMode;
	scanIntervalInput.value = String(settings.scanIntervalMs);
	scanIntervalValueEl.textContent = `${settings.scanIntervalMs} ms`;
	updatePreview();
};

const wireChangeHandlers = () => {
	enabledInput.addEventListener("change", () => {
		void writeSettings({ enabled: enabledInput.checked });
		updatePreview();
	});

	sensitivityInput.addEventListener("input", () => {
		updatePreview();
	});

	sensitivityInput.addEventListener("change", () => {
		void writeSettings({
			sensitivity: normalizeSensitivity(sensitivityInput.value),
		});
	});

	siteXInput.addEventListener("change", () => {
		void writeSettings({ siteXEnabled: siteXInput.checked });
	});

	siteRedditInput.addEventListener("change", () => {
		void writeSettings({ siteRedditEnabled: siteRedditInput.checked });
	});

	siteYoutubeInput.addEventListener("change", () => {
		void writeSettings({ siteYoutubeEnabled: siteYoutubeInput.checked });
	});

	highlightLowInput.addEventListener("change", () => {
		void writeSettings({ highlightLow: highlightLowInput.checked });
		updatePreview();
	});

	highlightMediumInput.addEventListener("change", () => {
		void writeSettings({ highlightMedium: highlightMediumInput.checked });
		updatePreview();
	});

	highlightHighInput.addEventListener("change", () => {
		void writeSettings({ highlightHigh: highlightHighInput.checked });
		updatePreview();
	});

	debugModeInput.addEventListener("change", () => {
		void writeSettings({ debugMode: debugModeInput.checked });
	});

	scanIntervalInput.addEventListener("input", () => {
		updatePreview();
	});

	scanIntervalInput.addEventListener("change", () => {
		void writeSettings({
			scanIntervalMs: clampScanInterval(Number(scanIntervalInput.value)),
		});
		updatePreview();
	});

	previewLevelInput.addEventListener("change", () => {
		updatePreview();
	});

	resetButton.addEventListener("click", () => {
		if (!window.confirm("Reset all settings to defaults?")) return;
		void (async () => {
			const ok = await writeSettings(DEFAULTS);
			if (!ok) return;
			applySettingsToForm(DEFAULTS);
		})();
	});
};

const init = async () => {
	wireChangeHandlers();
	try {
		const settings = await readSettings();
		applySettingsToForm(settings);
	} catch (error) {
		console.error("Failed to load settings", error);
		setStatus("Failed to load settings", "error");
	}
};

void init();
