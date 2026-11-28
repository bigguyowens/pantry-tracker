/**
 * Who is making this request. The middleware verifies the Cloudflare Access
 * token and sets this header from it. Clients cannot set it: the middleware
 * deletes any incoming copy.
 */
export function currentUser(req: Request): string {
  return req.headers.get("x-pantry-user") ?? "unknown";
}
