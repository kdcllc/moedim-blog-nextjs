"use client";

import { useEffect } from "react";
import { SAVE_POSTS_MESSAGE, shouldSavePosts } from "../../lib/offline/core.mjs";

interface NetworkInformationLike {
  saveData?: boolean;
}

type SaverNavigator = {
  onLine: boolean;
  serviceWorker?: {
    ready: Promise<{ active?: { postMessage(message: unknown): void } | null }>;
  };
} & { connection?: NetworkInformationLike };

interface SaverWindow {
  addEventListener(type: "online", listener: () => void): void;
  removeEventListener(type: "online", listener: () => void): void;
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
  setTimeout(callback: () => void, ms: number): number;
  clearTimeout(handle: number): void;
}

interface SaverEnv {
  navigator: SaverNavigator;
  window: SaverWindow;
}

/** Asks the active service worker to save all posts once idle and whenever the connection returns; returns a cleanup function. */
export function startOfflineSaver(env: SaverEnv): () => void {
  const { navigator: nav, window: win } = env;
  if (!nav.serviceWorker) return () => {};

  let cancelled = false;
  let idleHandle: number | undefined;
  let timeoutHandle: number | undefined;
  let registration: Awaited<NonNullable<SaverNavigator["serviceWorker"]>["ready"]> | undefined;

  const send = () => {
    try {
      if (cancelled || !registration?.active) return;
      if (!shouldSavePosts({ onLine: nav.onLine, saveData: nav.connection?.saveData })) return;
      registration.active.postMessage({ type: SAVE_POSTS_MESSAGE });
    } catch {
      // Saving is best effort.
    }
  };

  let pendingOnline = false;

  const onOnline = () => {
    if (!registration) {
      // Remember it; the send happens once the service worker is ready.
      pendingOnline = true;
      return;
    }
    send();
  };

  try {
    win.addEventListener("online", onOnline);
    nav.serviceWorker.ready
      .then((ready) => {
        if (cancelled) return;
        registration = ready;
        if (pendingOnline) {
          pendingOnline = false;
          send();
          return;
        }
        if (typeof win.requestIdleCallback === "function") {
          idleHandle = win.requestIdleCallback(send, { timeout: 5000 });
        } else {
          timeoutHandle = win.setTimeout(send, 2000);
        }
      })
      .catch(() => {});
  } catch {
    // Ignore: offline saving is optional.
  }

  return () => {
    cancelled = true;
    try {
      win.removeEventListener("online", onOnline);
      if (idleHandle !== undefined) win.cancelIdleCallback?.(idleHandle);
      if (timeoutHandle !== undefined) win.clearTimeout(timeoutHandle);
    } catch {
      // Ignore.
    }
  };
}

export default function OfflineSaver() {
  useEffect(() => startOfflineSaver({ navigator, window }), []);
  return null;
}
