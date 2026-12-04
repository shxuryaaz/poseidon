import { isLoopbackHost } from "./preview.ts";
import { parseUrl } from "./url.ts";

declare const __POSEIDON_HOSTED_LINK_ORIGIN__: string | undefined;
const hostedApp =
  typeof __POSEIDON_HOSTED_LINK_ORIGIN__ === "string"
    ? __POSEIDON_HOSTED_LINK_ORIGIN__
    : typeof process !== "undefined"
      ? process.env.POSEIDON_HOSTED_APP_URL
      : undefined;
const hostedOrigin = hostedApp ? parseUrl(hostedApp) : null;

export function providerAuthReturnUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const desktop = ["poseidon:", "poseidon-dev:"].includes(url.protocol) && url.host === "app";
    const web =
      ["http:", "https:"].includes(url.protocol) &&
      (isLoopbackHost(url.hostname) ||
        (hostedOrigin?.protocol === "https:" && url.origin === hostedOrigin.origin));
    if (
      url.username ||
      url.password ||
      (!desktop && !web) ||
      (url.pathname !== "/welcome" &&
        url.pathname !== "/settings" &&
        !url.pathname.startsWith("/settings/"))
    )
      return undefined;
    for (const key of Array.from(url.searchParams.keys())) {
      if (
        url.pathname === "/welcome" ||
        !["machine", "project", "checkout", "environmentId", "instanceId"].includes(key)
      ) {
        url.searchParams.delete(key);
      }
    }
    if (url.pathname !== "/welcome" || !/^#agents:[\w-]+$/u.test(url.hash)) url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}
