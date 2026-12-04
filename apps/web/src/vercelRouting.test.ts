import { describe, expect, it } from "vite-plus/test";
import { webDeploymentRoutes } from "../vercel";

const channels = {
  POSEIDON_WEB_ROUTER_ORIGIN: "https://router.example",
  POSEIDON_WEB_LATEST_ORIGIN: "https://stable.example",
  POSEIDON_WEB_NIGHTLY_ORIGIN: "https://nightly.example",
};

describe("web deployment routing", () => {
  it("serves links, static assets, and nested app routes on the same host by default", () => {
    const rules = webDeploymentRoutes({});
    expect(rules).toEqual([
      {
        src: "/\\.well-known/apple-app-site-association",
        dest: "/.well-known/apple-app-site-association.json",
      },
      { handle: "filesystem" },
      { src: "/(.*)", dest: "/index.html" },
    ]);
  });

  it("routes only the configured host to its own stable or nightly deployment", () => {
    const rules = webDeploymentRoutes(channels);
    const host = { type: "host", value: "router.example" };
    expect(rules.slice(0, 4)).toEqual([
      expect.objectContaining({
        has: [host, expect.objectContaining({ type: "query" })],
        status: 302,
      }),
      expect.objectContaining({ has: [host], status: 302 }),
      expect.objectContaining({
        has: [host, expect.objectContaining({ type: "cookie" })],
        dest: "https://nightly.example/$1",
      }),
      expect.objectContaining({ has: [host], dest: "https://stable.example/$1" }),
    ]);
    expect(rules.slice(4)).toEqual(webDeploymentRoutes({}));
  });

  it.each([
    { POSEIDON_WEB_LATEST_ORIGIN: "https://stable.example" },
    { ...channels, POSEIDON_WEB_LATEST_ORIGIN: "https://router.example" },
    { ...channels, POSEIDON_WEB_LATEST_ORIGIN: "http://stable.example" },
    { ...channels, POSEIDON_WEB_LATEST_ORIGIN: "https://stable.example/path" },
    { ...channels, POSEIDON_WEB_LATEST_ORIGIN: "https://person:secret@stable.example" },
  ])("rejects incomplete settings, proxy loops and invalid origins", (env) => {
    expect(() => webDeploymentRoutes(env)).toThrow();
  });
});
