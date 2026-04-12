import { STORAGE_PREFIX } from "../constants/storage-prefix";

export const prefixedStorageKey = <Key extends string>(
	key: Key,
): `${typeof STORAGE_PREFIX}:${Key}` => `${STORAGE_PREFIX}:${key}`;
