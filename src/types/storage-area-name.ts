import type browser from "webextension-polyfill";

export type StorageAreaName = Exclude<
	Extract<keyof browser.Storage.Static, string>,
	"onChanged"
>;
