"use client";

import { useState } from "react";

/** Product photo, or the first letter on a tint of the aisle color when there is no photo. */
export default function Thumb({ name, src, loc }: { name: string; src?: string | null; loc: string }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        className="thumb"
        data-loc={loc}
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <span className="thumb thumb-initial" data-loc={loc} aria-hidden="true">
      <span style={{ fontSize: "1.6em" }}>{initial}</span>
    </span>
  );
}
