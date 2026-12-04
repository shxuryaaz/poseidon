import { randomUUID } from "./lib/utils";
import { expect, it } from "vite-plus/test";
import { previousEdition } from "@poseidon/shared/previousEdition";
import { clientDatabaseName, preparePreviousEditionStorage } from "./previousEditionStorage";

it("keeps settings and the same non-exportable key after an update", async () => {
  const suffix = ":upgrade-proof-" + randomUUID();
  const oldKey = previousEdition.storage + suffix;
  const currentKey = "poseidon" + suffix;
  const existing = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(oldKey, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("keys");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    localStorage.setItem(oldKey, "saved preferences");
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
    ]);
    await new Promise<void>((resolve, reject) => {
      const tx = existing.transaction("keys", "readwrite");
      tx.objectStore("keys").put(key, "saved");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await preparePreviousEditionStorage();
    expect(localStorage.getItem(currentKey)).toBe("saved preferences");
    expect(localStorage.getItem(oldKey)).toBeNull();
    expect(clientDatabaseName(currentKey)).toBe(oldKey);
    expect(clientDatabaseName("poseidon" + suffix + "-fresh")).toBe("poseidon" + suffix + "-fresh");
    const keyAfter = await new Promise<CryptoKey>((resolve, reject) => {
      const request = existing.transaction("keys").objectStore("keys").get("saved");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    expect(keyAfter.extractable).toBe(false);
    const input = new Uint8Array([10, 20, 30]);
    const algorithm = { name: "AES-GCM", iv: crypto.getRandomValues(new Uint8Array(12)) };
    expect(new Uint8Array(await crypto.subtle.encrypt(algorithm, keyAfter, input))).toEqual(
      new Uint8Array(await crypto.subtle.encrypt(algorithm, key, input)),
    );
  } finally {
    existing.close();
    indexedDB.deleteDatabase(oldKey);
    localStorage.removeItem(oldKey);
    localStorage.removeItem(currentKey);
  }
});
