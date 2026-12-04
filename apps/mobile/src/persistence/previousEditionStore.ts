import { previousEdition } from "@poseidon/shared/previousEdition";
import * as SecureStore from "expo-secure-store";

function priorKey(key: string): string | undefined {
  return key.startsWith("poseidon.")
    ? previousEdition.storage + key.slice("poseidon".length)
    : undefined;
}

// Keep native key material inside SecureStore. Read old items until an explicit write replaces
// them, and remove both spellings when a device, grant or token is revoked.
export async function readSecureItem(key: string, options?: SecureStore.SecureStoreOptions) {
  const value = await SecureStore.getItemAsync(key, options);
  const prior = priorKey(key);
  return value === null && prior ? SecureStore.getItemAsync(prior, options) : value;
}
export async function deleteSecureItem(key: string, options?: SecureStore.SecureStoreOptions) {
  const prior = priorKey(key);
  if (prior) await SecureStore.deleteItemAsync(prior, options);
  await SecureStore.deleteItemAsync(key, options);
}
