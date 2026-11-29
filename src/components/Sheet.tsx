"use client";

import { useEffect } from "react";

/**
 * Bottom sheet. Tap the dimmed area or press Escape to close.
 * `aisle` colors the strip along the top (a storage place such as "fridge").
 */
export default function Sheet({
  title,
  aisle = "other",
  onClose,
  children,
}: {
  title: string;
  aisle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        data-loc={aisle}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h3 className="grow">{title}</h3>
          <button className="ghost" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
