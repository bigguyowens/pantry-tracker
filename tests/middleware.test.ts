import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "../src/middleware";

const req = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`https://pantry.example.com${path}`, { headers });

afterEach(() => vi.unstubAllEnvs());

describe("middleware", () => {
  it("refuses everything in production when Access is not configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await middleware(req("/"));
    expect(res.status).toBe(503);
    expect((await middleware(req("/api/items"))).status).toBe(503);
  });

  it("keeps the health check open", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await middleware(req("/api/health"))).status).toBe(200);
  });

  it("opens up only when explicitly allowed", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ALLOW_UNAUTHENTICATED", "true");
    vi.stubEnv("DEV_USER", "tester");
    const res = await middleware(req("/"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-request-x-pantry-user")).toBe("tester");
  });

  it("rejects a request with no token once Access is configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CF_ACCESS_TEAM_DOMAIN", "acme.cloudflareaccess.com");
    vi.stubEnv("CF_ACCESS_AUD", "aud-123");
    expect((await middleware(req("/"))).status).toBe(401);
  });

  it("rejects a bad token, and a spoofed user header does not help", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CF_ACCESS_TEAM_DOMAIN", "acme.cloudflareaccess.com");
    vi.stubEnv("CF_ACCESS_AUD", "aud-123");
    const res = await middleware(
      req("/api/items", { "cf-access-jwt-assertion": "forged", "x-pantry-user": "admin@evil.com" }),
    );
    expect(res.status).toBe(401);
  });

  it("strips a client-supplied user header even when the request passes", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_USER", "local");
    const res = await middleware(req("/", { "x-pantry-user": "admin@evil.com" }));
    expect(res.headers.get("x-middleware-request-x-pantry-user")).toBe("local");
  });
});
