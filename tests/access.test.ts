import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { accessConfigFromEnv, verifyAccessToken } from "../src/lib/access";

const cfg = { teamDomain: "acme.cloudflareaccess.com", aud: "aud-123" };

let privateKey: CryptoKey;
let keys: ReturnType<typeof createLocalJWKSet>;
let otherKey: CryptoKey;

async function sign(
  claims: Record<string, unknown>,
  opts: { aud?: string; iss?: string; exp?: string; key?: CryptoKey } = {},
) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(opts.iss ?? `https://${cfg.teamDomain}`)
    .setAudience(opts.aud ?? cfg.aud)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "5m")
    .sign(opts.key ?? privateKey);
}

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  keys = createLocalJWKSet({ keys: [jwk] });
});

describe("verifyAccessToken", () => {
  it("returns the email for a valid token", async () => {
    const t = await sign({ email: "mike@example.com" });
    expect(await verifyAccessToken(t, cfg, keys)).toBe("mike@example.com");
  });

  it("rejects a token for another application", async () => {
    const t = await sign({ email: "mike@example.com" }, { aud: "someone-else" });
    expect(await verifyAccessToken(t, cfg, keys)).toBeNull();
  });

  it("rejects a token from another issuer", async () => {
    const t = await sign({ email: "mike@example.com" }, { iss: "https://evil.example.com" });
    expect(await verifyAccessToken(t, cfg, keys)).toBeNull();
  });

  it("rejects a token signed with a different key", async () => {
    const t = await sign({ email: "mike@example.com" }, { key: otherKey });
    expect(await verifyAccessToken(t, cfg, keys)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const t = await sign({ email: "mike@example.com" }, { exp: "-1m" });
    expect(await verifyAccessToken(t, cfg, keys)).toBeNull();
  });

  it("rejects a token with no email, such as a service token", async () => {
    const t = await sign({});
    expect(await verifyAccessToken(t, cfg, keys)).toBeNull();
  });

  it("rejects garbage", async () => {
    expect(await verifyAccessToken("not-a-jwt", cfg, keys)).toBeNull();
  });
});

describe("accessConfigFromEnv", () => {
  it("needs both values", () => {
    expect(accessConfigFromEnv({ CF_ACCESS_TEAM_DOMAIN: "a.cloudflareaccess.com" })).toBeNull();
    expect(accessConfigFromEnv({ CF_ACCESS_AUD: "x" })).toBeNull();
    expect(accessConfigFromEnv({})).toBeNull();
  });

  it("cleans up the team domain", () => {
    expect(
      accessConfigFromEnv({ CF_ACCESS_TEAM_DOMAIN: "https://a.cloudflareaccess.com/", CF_ACCESS_AUD: " x " }),
    ).toEqual({ teamDomain: "a.cloudflareaccess.com", aud: "x" });
  });
});
