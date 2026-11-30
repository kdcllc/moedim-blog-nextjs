// Pure offline-reading helpers shared by the service worker, the offline page and the saver. Types live in core.d.mts.
// No imports and no environment access: callers pass in everything the helpers need.

export const OFFLINE_URL = "/offline";
export const PAGES_CACHE = "pages";
export const SEARCH_INDEX_URL = "/search-index.json";
export const SAVE_POSTS_MESSAGE = "moedim:save-posts";
export const SAVE_CONCURRENCY = 4;

const POST_URL_RE = /^\/posts\/[^/?#%]+$/;
const POSTS_PREFIX = "/posts/";
const INDEX_BASE = "https://x.invalid";

function isObject(value) {
  return typeof value === "object" && value !== null;
}

function normalizeOrigin(origin) {
  if (typeof origin !== "string") return "";
  try { return new URL(origin).origin; } catch { return ""; }
}

export function postsFromIndex(index) {
  try {
    const docs = isObject(index) && Array.isArray(index.docs) ? index.docs : [];
    const byUrl = new Map();
    for (const doc of docs) {
      if (!isObject(doc) || doc.kind !== "post") continue;
      if (typeof doc.url !== "string" || typeof doc.title !== "string") continue;
      if (!POST_URL_RE.test(doc.url) || byUrl.has(doc.url)) continue;
      if (postPathFromCacheKey(new URL(doc.url, INDEX_BASE).href, INDEX_BASE) !== doc.url) continue;
      byUrl.set(doc.url, { url: doc.url, title: doc.title });
    }
    return [...byUrl.values()].sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  } catch {
    return [];
  }
}

export function postPathFromCacheKey(requestUrl, origin) {
  try {
    const base = normalizeOrigin(origin);
    const url = new URL(requestUrl, base);
    if (url.origin !== base || !url.pathname.startsWith(POSTS_PREFIX)) return null;
    let slug = url.pathname.slice(POSTS_PREFIX.length);
    if (slug.endsWith("/")) slug = slug.slice(0, -1);
    else if (slug.endsWith(".html")) slug = slug.slice(0, -".html".length);
    if (slug === "" || slug.includes("/") || slug.endsWith(".html")) return null;
    const decoded = decodeURIComponent(slug);
    if (/[/?#%]/.test(decoded)) return null;
    return POSTS_PREFIX + decoded;
  } catch {
    return null;
  }
}

// The exact cache key a canonical post path is stored under.
function canonicalKey(path, base) {
  return new URL(path, base).href;
}

// Canonical paths of the posts whose exact canonical key is among the cached request URLs.
function cachedPaths(cachedRequestUrls, origin) {
  const base = normalizeOrigin(origin);
  const paths = new Set();
  for (const key of Array.isArray(cachedRequestUrls) ? cachedRequestUrls : []) {
    const path = postPathFromCacheKey(key, base);
    if (path !== null && canonicalKey(path, base) === key) paths.add(path);
  }
  return paths;
}

export function missingPostUrls(allUrls, cachedRequestUrls, origin) {
  try {
    const base = normalizeOrigin(origin);
    const have = cachedPaths(cachedRequestUrls, base);
    const seen = new Set();
    const missing = [];
    for (const entry of Array.isArray(allUrls) ? allUrls : []) {
      let url;
      try { url = new URL(entry, base); } catch (e) { if (typeof entry === "string") continue; throw e; }
      const path = postPathFromCacheKey(url.href, base);
      if (path === null || seen.has(path)) continue;
      seen.add(path);
      if (!have.has(path)) missing.push(path);
    }
    return missing;
  } catch {
    return [];
  }
}

export function isSavePostsMessage(data) {
  return isObject(data) && data.type === SAVE_POSTS_MESSAGE;
}

export function shouldSavePosts(env) {
  const e = isObject(env) ? env : {};
  return !(e.onLine === false || e.saveData === true);
}

export function savedPostsFromCache(cachedRequestUrls, index, origin) {
  try {
    const titles = new Map(postsFromIndex(index).map((p) => [p.url, p.title]));
    const saved = [...cachedPaths(cachedRequestUrls, origin)].map((path) => ({
      path,
      title: titles.get(path) ?? path.slice(POSTS_PREFIX.length),
    }));
    return saved.sort((a, b) => a.title.localeCompare(b.title) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  } catch {
    return [];
  }
}

export function stalePostKeys(cachedRequestUrls, index, origin) {
  try {
    const known = new Set(postsFromIndex(index).map((p) => p.url));
    if (known.size === 0) return [];
    return (Array.isArray(cachedRequestUrls) ? cachedRequestUrls : []).filter((key) => {
      const path = postPathFromCacheKey(key, origin);
      return path !== null && !known.has(path);
    });
  } catch {
    return [];
  }
}
