import { matchers, type Transform, type VercelConfig } from "@vercel/config/v1";

const HOSTED_WEB_CHANNEL_COOKIE = "poseidon_web_channel";
const CLEAN_CHANNEL_QUERY_TRANSFORMS = [
  { type: "request.query", op: "delete", target: { key: "channel" } },
] satisfies Transform[];

function channelCookie(channel: "latest" | "nightly"): string {
  return [
    `${HOSTED_WEB_CHANNEL_COOKIE}=${channel}`,
    "Path=/",
    "Max-Age=31536000",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
  ].join("; ");
}

export function webDeploymentRoutes(env: Readonly<Record<string, string | undefined>>) {
  const localRoutes = [
    {
      src: "/\\.well-known/apple-app-site-association",
      dest: "/.well-known/apple-app-site-association.json",
    },
    { handle: "filesystem" },
    { src: "/(.*)", dest: "/index.html" },
  ] satisfies NonNullable<VercelConfig["routes"]>;

  const keys = [
    "POSEIDON_WEB_ROUTER_ORIGIN",
    "POSEIDON_WEB_LATEST_ORIGIN",
    "POSEIDON_WEB_NIGHTLY_ORIGIN",
  ] as const;
  if (!keys.some((key) => env[key])) return localRoutes;
  const origin = (key: (typeof keys)[number]) => {
    const value = env[key];
    const url = value && URL.canParse(value) ? new URL(value) : undefined;
    if (!url || url.protocol !== "https:" || url.href !== url.origin + "/") {
      throw new Error(`Set ${key} to the HTTPS origin of your deployment.`);
    }
    return url;
  };
  const router = origin(keys[0]);
  const latest = origin(keys[1]);
  const nightly = origin(keys[2]);
  if (new Set([router.host, latest.host, nightly.host]).size !== 3) {
    throw new Error("The router, latest, and nightly deployments must use separate hosts.");
  }

  const host = matchers.host(router.host);
  return [
    {
      src: "/__poseidon/channel",
      has: [host, matchers.query("channel", "nightly")],
      transforms: CLEAN_CHANNEL_QUERY_TRANSFORMS,
      headers: { Location: "/", "Set-Cookie": channelCookie("nightly") },
      status: 302,
    },
    {
      src: "/__poseidon/channel",
      has: [host],
      transforms: CLEAN_CHANNEL_QUERY_TRANSFORMS,
      headers: { Location: "/", "Set-Cookie": channelCookie("latest") },
      status: 302,
    },
    {
      src: "/(.*)",
      has: [host, matchers.cookie(HOSTED_WEB_CHANNEL_COOKIE, "nightly")],
      dest: `${nightly.origin}/$1`,
    },
    { src: "/(.*)", has: [host], dest: `${latest.origin}/$1` },
    ...localRoutes,
  ] satisfies NonNullable<VercelConfig["routes"]>;
}

export const config: VercelConfig = {
  buildCommand:
    'vp run --filter @poseidon/web build && node ../../scripts/apply-web-brand-assets.ts --channel "${VITE_HOSTED_APP_CHANNEL:-latest}"',
  git: {
    deploymentEnabled: false,
  },
  installCommand:
    "npm install -g vite-plus && vp install --ignore-scripts --filter '@poseidon/scripts...' --filter '@poseidon/web...'",
  routes: webDeploymentRoutes(process.env),
};
