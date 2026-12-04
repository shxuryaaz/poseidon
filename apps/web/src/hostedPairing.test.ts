import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  buildHostedPairingUrl,
  configuredHostedAppUrl,
  isHostedStaticApp,
  hasHostedPairingRequest,
  readHostedPairingRequest,
} from "./hostedPairing";

describe("hostedPairing", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps a self-hosted browser on its current origin without enabling cloud-only mode", () => {
    vi.stubGlobal("window", { location: new URL("http://192.168.1.44:5903/session") });
    vi.stubEnv("VITE_HOSTED_APP_URL", "");
    expect(configuredHostedAppUrl()).toBe("http://192.168.1.44:5903");
    expect(isHostedStaticApp()).toBe(false);
    const link = new URL(
      buildHostedPairingUrl({ host: "https://mine.example", token: "test-token" }),
    );
    expect(link.origin).toBe("http://192.168.1.44:5903");
    expect(link.hash).toBe("#token=test-token");
    expect(link.searchParams.has("token")).toBe(false);
  });

  it("opens the native private workspace for desktop pairing", () => {
    vi.stubEnv("VITE_HOSTED_APP_URL", "");
    vi.stubGlobal("window", { desktopBridge: {}, location: new URL("poseidon://app/") });
    expect(configuredHostedAppUrl()).toBe("poseidon://");
    const link = new URL(
      buildHostedPairingUrl({ host: "https://mine.example", token: "test-token" }),
    );
    expect(link.protocol).toBe("poseidon:");
    expect(link.hostname).toBe("pair");
    const inner = new URL(link.searchParams.get("pairingUrl")!);
    expect(inner.hostname).toBe("mine.example");
    expect(readHostedPairingRequest(inner)).toEqual({
      host: "https://mine.example",
      label: "",
      token: "test-token",
    });
  });

  it("reads hosted pairing host and query token parameters", () => {
    const url = new URL("https://app.poseidon.example/pair?host=100.64.1.2:3773&token=ABCD1234");

    expect(readHostedPairingRequest(url)).toEqual({
      host: "100.64.1.2:3773",
      token: "ABCD1234",
      label: "",
    });
    expect(hasHostedPairingRequest(url)).toBe(true);
  });

  it("prefers hash tokens so generated hosted links do not put credentials in search params", () => {
    vi.stubEnv("VITE_HOSTED_APP_URL", "https://preview.poseidon.example");

    const url = new URL(
      buildHostedPairingUrl({
        host: "https://backend.example.com:3773",
        token: "pairing-token",
        label: "Workstation",
      }),
    );

    expect(url.origin).toBe("https://preview.poseidon.example");
    expect(url.pathname).toBe("/pair");
    expect(url.searchParams.get("host")).toBe("https://backend.example.com:3773");
    expect(url.searchParams.get("label")).toBe("Workstation");
    expect(url.searchParams.has("token")).toBe(false);
    expect(url.hash).toBe("#token=pairing-token");
  });
});
