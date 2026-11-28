"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Camera barcode scanner. Safari has no BarcodeDetector, so this uses ZXing.
 * Calls onScan once per detected code, then stops the camera.
 */
export default function Scanner({
  onScan,
  onClose,
}: {
  onScan: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let controls: { stop: () => void } | undefined;

    (async () => {
      try {
        // Loaded on demand so the scanner code stays out of the main bundle.
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
          videoRef.current!,
          (result) => {
            if (result && !stopped) {
              stopped = true;
              controls?.stop();
              onScan(result.getText());
            }
          },
        );
        if (stopped) controls.stop();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Camera not available");
      }
    })();

    return () => {
      stopped = true;
      controls?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="card">
      <video ref={videoRef} playsInline muted />
      {error && <p className="warn">{error}</p>}
      <div className="row" style={{ marginTop: 8 }}>
        <span className="muted grow">Point the camera at a barcode.</span>
        <button className="ghost" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
