/**
 * Handheld barcode scanners (like the Eyoyo EY-H2) act as a keyboard: they type
 * the digits very fast, then press Enter. This tells that apart from a person typing.
 */
export type Wedge = { buf: string; last: number };

export const emptyWedge: Wedge = { buf: "", last: 0 };

export function wedgeKey(
  state: Wedge,
  key: string,
  now: number,
  gapMs = 200,
): { state: Wedge; code?: string } {
  const buf = now - state.last > gapMs ? "" : state.buf;
  if (/^\d$/.test(key)) return { state: { buf: buf + key, last: now } };
  if (key === "Enter") {
    return { state: { buf: "", last: now }, code: buf.length >= 6 ? buf : undefined };
  }
  if (key === "Shift") return { state: { buf, last: now } };
  return { state: { buf: "", last: now } };
}
