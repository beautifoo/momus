import browser from "webextension-polyfill";

import type { ExtensionSettings } from "../types/extension-settings";
import type { StorageAreaName } from "../types/storage-area-name";

type StorageSchema = ExtensionSettings;
type StorageKey = keyof StorageSchema;

type StorageChangeMap = Partial<{
	[K in StorageKey]: {
		oldValue?: StorageSchema[K];
		newValue?: StorageSchema[K];
	};
}>;

class StorageClient {
	private areaName: StorageAreaName;

	constructor(areaName: StorageAreaName) {
		this.areaName = areaName;
	}

	private get area() {
		return browser.storage[this.areaName];
	}

	async get<K extends StorageKey>(
		key: K,
		fallback: StorageSchema[K],
	): Promise<StorageSchema[K]> {
		const result = await this.area.get({ [key]: fallback });
		return result[key] as StorageSchema[K];
	}

	async getMany<K extends StorageKey>(
		defaults: K extends never ? never : Pick<StorageSchema, K>,
	): Promise<Pick<StorageSchema, K>> {
		const result = await this.area.get(defaults);
		return result as Pick<StorageSchema, K>;
	}

	async getAll(): Promise<StorageSchema> {
		const result = await this.area.get(null);
		return result as unknown as StorageSchema;
	}

	async set(items: Partial<StorageSchema>): Promise<void> {
		await this.area.set(items);
	}

	async remove(key: StorageKey): Promise<void> {
		await this.area.remove(key);
	}

	async removeMany(keys: StorageKey[]): Promise<void> {
		await this.area.remove(keys);
	}

	onChanged(listener: (changes: StorageChangeMap) => void): void {
		browser.storage.onChanged.addListener((changes, areaName) => {
			if (areaName !== this.areaName) return;

			listener(changes as StorageChangeMap);
		});
	}
}

export const storage = new StorageClient("sync");
