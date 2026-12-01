"use client";

import { useEffect, useState } from "react";

export default function UpdateNotice() {
  const [updated, setUpdated] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    // Only a page already controlled by a worker can see a *new* one take over.
    if (!sw || !sw.controller) return;
    const onChange = () => setUpdated(true);
    sw.addEventListener("controllerchange", onChange, { once: true });
    return () => sw.removeEventListener("controllerchange", onChange);
  }, []);

  const visible = updated && !dismissed;

  return (
    <div
      className={
        visible
          ? "fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-[calc(1rem+env(safe-area-inset-left))] z-50 flex max-w-[calc(100vw-7rem)] flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-3 text-sm text-ink shadow-lg sm:max-w-sm"
          : undefined
      }
    >
      {/* Always mounted so screen readers register the live region before the message is injected. */}
      <span role="status" aria-live="polite">
        {visible ? "A new version of this site is available." : null}
      </span>
      {visible && (
        <span className="flex gap-2">
          <button type="button" className="btn" onClick={() => location.reload()}>
            Reload
          </button>
          <button type="button" className="btn-outline" onClick={() => setDismissed(true)}>
            Dismiss
          </button>
        </span>
      )}
    </div>
  );
}
