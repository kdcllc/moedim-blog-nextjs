import type { Metadata } from "next";

/** Env var names read for search-console verification (frozen): google, bing, yandex, baidu. */
export const VERIFICATION_ENV: Readonly<{ google: string; bing: string; yandex: string; baidu: string }>;

/** Metadata `verification` from the four env vars (trimmed; blank ignored); undefined when none is set. Never throws. */
export function verificationMetadata(env?: Record<string, string | undefined> | null): Metadata["verification"];
