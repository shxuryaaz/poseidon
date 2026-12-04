import { DEFAULT_HOSTED_APP_URL, NATIVE_APP_URL } from "@poseidon/shared/connectAuth";

import {
  buildPairingAppLink,
  getPairingTokenFromUrl,
  resolveRemotePairingTarget,
  setPairingTokenOnUrl,
} from "@poseidon/shared/remote";

export interface HostedPairingRequest {
  readonly host: string;
  readonly token: string;
  readonly label: string;
}

export type HostedAppChannel = "latest" | "nightly";

export function configuredHostedAppUrl(): string {
  const configured = import.meta.env.VITE_HOSTED_APP_URL?.trim();
  if (configured) return configured;
  if (typeof window === "undefined" || !window.location) return NATIVE_APP_URL;
  const { protocol, origin } = window.location;
  if (/^poseidon(?:-[a-z]+)?:$/.test(protocol)) return protocol + "//";
  if (window.desktopBridge) {
    return import.meta.env.DEV || import.meta.env.VITE_RELEASE_CHANNEL === "dev"
      ? "poseidon-dev://"
      : NATIVE_APP_URL;
  }
  return /^https?:$/.test(protocol) ? origin : NATIVE_APP_URL;
}

function configuredBackendUrl(): string {
  return import.meta.env.VITE_HTTP_URL?.trim() || import.meta.env.VITE_WS_URL?.trim() || "";
}

function configuredHostedAppChannel(): HostedAppChannel | null {
  const channel = import.meta.env.VITE_HOSTED_APP_CHANNEL?.trim().toLowerCase();
  return channel === "latest" || channel === "nightly" ? channel : null;
}

function originFromUrl(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function isHostedStaticApp(url?: URL): boolean {
  if (configuredBackendUrl()) {
    return false;
  }

  if (configuredHostedAppChannel()) {
    return true;
  }

  if (url === undefined && (typeof window === "undefined" || window.location === undefined)) {
    return false;
  }

  const configured = import.meta.env.VITE_HOSTED_APP_URL?.trim();
  const hostedOrigin = configured ? originFromUrl(configured) : null;
  return hostedOrigin !== null && (url ?? new URL(window.location.href)).origin === hostedOrigin;
}

export function readHostedPairingRequest(url: URL = new URL(window.location.href)) {
  const host = url.searchParams.get("host")?.trim() ?? "";
  const token = getPairingTokenFromUrl(url)?.trim() ?? "";
  const label = url.searchParams.get("label")?.trim() ?? "";

  if (!host || !token) {
    return null;
  }

  return {
    host,
    token,
    label,
  } satisfies HostedPairingRequest;
}

export function hasHostedPairingRequest(url: URL = new URL(window.location.href)): boolean {
  return readHostedPairingRequest(url) !== null;
}

export function buildHostedPairingUrl(input: {
  readonly host: string;
  readonly token: string;
  readonly label?: string | null;
}): string {
  const destination = configuredHostedAppUrl();
  const native = /^poseidon(?:-[a-z]+)?:\/\/$/.test(destination);
  const origin = native
    ? resolveRemotePairingTarget({ host: input.host, pairingCode: input.token }).httpBaseUrl
    : destination;
  const url = new URL("/pair", origin);
  url.searchParams.set("host", input.host);

  const label = input.label?.trim();
  if (label) {
    url.searchParams.set("label", label);
  }

  const pairingUrl = setPairingTokenOnUrl(url, input.token).toString();
  if (!native) return pairingUrl;
  const link = buildPairingAppLink(pairingUrl);
  return destination === NATIVE_APP_URL ? link : destination + link.slice(NATIVE_APP_URL.length);
}

export function buildHostedChannelSelectionUrl(input: {
  readonly channel: HostedAppChannel;
}): string {
  const origin =
    import.meta.env.VITE_HOSTED_APP_URL?.trim() ||
    (typeof window !== "undefined" && /^https?:$/.test(window.location.protocol)
      ? window.location.origin
      : DEFAULT_HOSTED_APP_URL);
  const url = new URL("/__poseidon/channel", origin);
  url.searchParams.set("channel", input.channel);
  return url.toString();
}
