/** Path of the offline fallback page. */
export const OFFLINE_URL: "/offline";

/** Name of the runtime cache that holds visited and saved pages. */
export const PAGES_CACHE: "pages";

/** URL of the generated search index, which lists every post. */
export const SEARCH_INDEX_URL: "/search-index.json";

/** `type` of the message that asks the service worker to save posts for offline reading. */
export const SAVE_POSTS_MESSAGE: "moedim:save-posts";

/** Maximum number of posts fetched in parallel while saving. */
export const SAVE_CONCURRENCY: 4;

/** A post listed in the search index. */
export interface IndexedPost {
  url: string;
  title: string;
}

/** A post found in the pages cache, with its canonical path and display title. */
export interface SavedPost {
  path: string;
  title: string;
}

/** Environment flags that gate saving; an absent field means "allowed". */
export interface SaveEnv {
  onLine?: boolean;
  saveData?: boolean;
}

/** The message posted to the service worker to save posts. */
export interface SavePostsMessage {
  type: typeof SAVE_POSTS_MESSAGE;
}

/** Lists the posts of a search index (kind "post", url `/posts/<slug>`), sorted and de-duplicated by url; skips slugs containing `%` and urls that do not round-trip through postPathFromCacheKey; malformed input yields []. */
export function postsFromIndex(index: unknown): IndexedPost[];

/** Returns the decoded `/posts/<slug>` for a same-origin post URL (one trailing `/` or `.html` allowed; query and hash ignored), else null (also for empty, nested, double-`.html` or `%`/`?`/`#`-bearing slugs). */
export function postPathFromCacheKey(requestUrl: string, origin: string): string | null;

/** Returns the canonical, de-duplicated post paths of `allUrls`, in order, whose exact canonical cache key is not among the cached request URLs; non-post entries are skipped. */
export function missingPostUrls(allUrls: string[], cachedRequestUrls: string[], origin: string): string[];

/** True only for an object whose `type` is SAVE_POSTS_MESSAGE. */
export function isSavePostsMessage(data: unknown): data is SavePostsMessage;

/** False when offline or when data saving is requested, else true. */
export function shouldSavePosts(env: SaveEnv): boolean;

/** Lists the posts whose exact canonical key is among the cached URLs, titled from the index (slug when unknown) and sorted by title then path. */
export function savedPostsFromCache(cachedRequestUrls: string[], index: unknown, origin: string): SavedPost[];

/** Returns the cached request URLs, in order, of posts no longer in the index; [] when the index lists no posts. */
export function stalePostKeys(cachedRequestUrls: string[], index: unknown, origin: string): string[];
