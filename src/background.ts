import { clamp } from "es-toolkit/math";
import browser from "webextension-polyfill";
import { storage } from "./helpers/storage-client";
import type { BackgroundSettings } from "./types/background-settings";
import type { Sensitivity } from "./types/sensitivity";

const defaultBackgroundSettings = {
	enabled: true,
	sensitivity: 3,
} as const satisfies BackgroundSettings;

const normalizeSensitivity = (value: unknown): Sensitivity => {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return 3;
	return clamp(Math.round(parsed), 1, 5) as Sensitivity;
};

const MENU_IDS = {
	toggleEnabled: "quell-toggle-enabled",
	toggleDim: "quell-toggle-dim",
	cycleSensitivity: "quell-cycle-sensitivity",
	openOptions: "quell-open-options",
} as const;

const readSettings = async (): Promise<BackgroundSettings> => ({
	enabled: await storage.get("enabled", defaultBackgroundSettings.enabled),
	sensitivity: normalizeSensitivity(
		await storage.get("sensitivity", defaultBackgroundSettings.sensitivity),
	),
});

const cycleSensitivity = async (current: Sensitivity): Promise<Sensitivity> => {
	if (current >= 5) return 1;
	return (current + 1) as Sensitivity;
};

const createMenus = async (settings: BackgroundSettings) => {
	await browser.contextMenus.removeAll();
	browser.contextMenus.create({
		id: MENU_IDS.toggleEnabled,
		title: `${settings.enabled ? "Disable" : "Enable"} Quell`,
		contexts: ["all"],
	});
	browser.contextMenus.create({
		id: MENU_IDS.cycleSensitivity,
		title: `Sensitivity: ${settings.sensitivity}/5 (cycle)`,
		contexts: ["all"],
	});
	browser.contextMenus.create({
		id: MENU_IDS.openOptions,
		title: "Open Quell settings",
		contexts: ["action", "all"],
	});
};

const initMenus = async () => {
	const settings = await readSettings();
	await createMenus(settings);
};

browser.runtime.onInstalled.addListener(() => {
	void initMenus();
});

browser.runtime.onStartup.addListener(() => {
	void initMenus();
});

browser.contextMenus.onClicked.addListener((info) => {
	void (async () => {
		const settings = await readSettings();

		if (info.menuItemId === MENU_IDS.toggleEnabled) {
			await storage.set({ enabled: !settings.enabled });
		}

		if (info.menuItemId === MENU_IDS.cycleSensitivity) {
			const next = await cycleSensitivity(settings.sensitivity);
			await storage.set({ sensitivity: next });
		}

		if (info.menuItemId === MENU_IDS.openOptions) {
			await browser.runtime.openOptionsPage();
		}
	})();
});

storage.onChanged((changes) => {
	if (changes.enabled) {
		void browser.contextMenus.update(MENU_IDS.toggleEnabled, {
			title: `${changes.enabled.newValue ? "Disable" : "Enable"} Quell`,
		});
	}

	if (changes.sensitivity) {
		const next = normalizeSensitivity(changes.sensitivity.newValue);
		void browser.contextMenus.update(MENU_IDS.cycleSensitivity, {
			title: `Sensitivity: ${next}/5 (cycle)`,
		});
	}
});
