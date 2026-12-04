import { previousEdition } from "@poseidon/shared/previousEdition";

const current = "poseidon";
const themeKeys = new Set([
  "poseidon:theme",
  "poseidon:theme-halves:v1",
  "poseidon:environment-themes:v1",
]);

function migrateTheme(key: string, value: string): string {
  if (!themeKeys.has(key)) return value;
  const oldTheme = previousEdition.shortStorage + "-chat";
  const nextTheme = current + "-chat";
  if (value === oldTheme || value === oldTheme + "-dark") return value.replace(oldTheme, nextTheme);
  return value
    .replaceAll('"' + oldTheme + '"', '"' + nextTheme + '"')
    .replaceAll('"' + oldTheme + '-dark"', '"' + nextTheme + '-dark"');
}

function migratePreferences(storage: Storage) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) {
    if (!key) continue;
    const separator = key.search(/[:.]/);
    if (separator < 0) continue;
    const prefix = key.slice(0, separator);
    if (prefix !== previousEdition.storage && prefix !== previousEdition.shortStorage) continue;
    const next = current + key.slice(separator);
    const value = storage.getItem(key);
    if (value === null) continue;
    if (storage.getItem(next) === null) storage.setItem(next, migrateTheme(next, value));
    storage.removeItem(key);
  }
}

// A database name cannot be changed without copying its contents, which can include a device's
// non-extractable CryptoKey. Existing clients reopen their own store; fresh clients use the new name.
const storedNames = new Set<string>();
export function clientDatabaseName(name: string): string {
  const previous = previousEdition.storage + name.slice(current.length);
  return storedNames.has(previous) && !storedNames.has(name) ? previous : name;
}

export async function preparePreviousEditionStorage(): Promise<void> {
  for (const kind of ["localStorage", "sessionStorage"] as const) {
    try {
      migratePreferences(window[kind]);
    } catch {
      // Privacy settings can deny DOM storage, and a full store should retry on the next startup.
    }
  }
  if (typeof indexedDB === "undefined") return;
  try {
    for (const entry of await indexedDB.databases()) {
      if (entry.name) storedNames.add(entry.name);
    }
  } catch {
    // Older WebViews may support IndexedDB without exposing its database inventory.
    for (const suffix of [
      ":connection-runtime",
      ":cloud-auth",
      ":browser-history:v1",
      ":project-favicons",
    ]) {
      storedNames.add(previousEdition.storage + suffix);
    }
  }
}
