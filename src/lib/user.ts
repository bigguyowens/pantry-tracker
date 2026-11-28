/**
 * Who is making this request. Cloudflare Access sets this header after sign-in.
 * Locally there is no header, so fall back to DEV_USER.
 */
export function currentUser(req: Request): string {
  const email = req.headers.get("cf-access-authenticated-user-email");
  if (email) return email;
  return process.env.DEV_USER ?? "local";
}
