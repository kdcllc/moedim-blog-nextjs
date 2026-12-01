/** The fields `relatedPosts` reads; other fields are passed through untouched. */
export interface RelatablePost {
  slug: string;
  date: string;
  tags?: string[];
}

/** Options for `relatedPosts`. */
export interface RelatedOptions {
  /** Maximum number of posts to return (default 3). */
  limit?: number;
  /** Slugs that must never be returned. */
  exclude?: readonly string[];
}

/**
 * Posts most related to `slug`: shared tags weighted by rarity, ties broken by closeness in date,
 * remaining slots filled with the newest posts. Never returns `slug` or an excluded slug; never mutates its input.
 */
export function relatedPosts<T extends RelatablePost>(
  posts: readonly T[],
  slug: string,
  options?: RelatedOptions,
): T[];
