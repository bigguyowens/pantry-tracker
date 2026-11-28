import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export type AccessConfig = { teamDomain: string; aud: string };

/**
 * Cloudflare Access settings from env. Both values come from the Access
 * application: the team domain looks like `myteam.cloudflareaccess.com`, and
 * the AUD tag is on the application's overview page.
 */
export function accessConfigFromEnv(env: Record<string, string | undefined> = process.env): AccessConfig | null {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const aud = env.CF_ACCESS_AUD?.trim();
  return teamDomain && aud ? { teamDomain, aud } : null;
}

let cached: { domain: string; keys: JWTVerifyGetKey } | null = null;

function remoteKeys(domain: string): JWTVerifyGetKey {
  if (!cached || cached.domain !== domain) {
    cached = {
      domain,
      keys: createRemoteJWKSet(new URL(`https://${domain}/cdn-cgi/access/certs`)),
    };
  }
  return cached.keys;
}

/**
 * Check the token Cloudflare Access attaches to every request. Returns the
 * signed-in user's email, or null if the token is missing, forged, expired,
 * issued for another application, or has no email (service tokens).
 * `keys` is only for tests.
 */
export async function verifyAccessToken(
  token: string,
  cfg: AccessConfig,
  keys?: JWTVerifyGetKey,
): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, keys ?? remoteKeys(cfg.teamDomain), {
      issuer: `https://${cfg.teamDomain}`,
      audience: cfg.aud,
    });
    return typeof payload.email === "string" && payload.email ? payload.email : null;
  } catch {
    return null;
  }
}
