/** The fields the series module reads; other fields are passed through untouched. */
export interface SeriesPost {
  slug: string;
  date: string;
  series?: string;
}

/** A named series with its posts in reading order (date ascending, ties by slug). */
export interface Series<T extends SeriesPost> {
  name: string;
  slug: string;
  posts: T[];
}

/** A post's place within its series. */
export interface SeriesContext<T extends SeriesPost> {
  name: string;
  /** The series slug. */
  slug: string;
  /** 0-based position of the post within `parts`. */
  index: number;
  total: number;
  parts: T[];
  prev: T | undefined;
  next: T | undefined;
}

/** URL-friendly slug of a series name; "" for a non-string. */
export function seriesSlug(name: string): string;

/** Groups posts by their `series` value, sorted by name; posts without a series are skipped. Never mutates its input. */
export function getSeries<T extends SeriesPost>(posts: readonly T[]): Series<T>[];

/** The place of the post with slug `slug` in its series, or null when the post is unknown or has no series. */
export function seriesContext<T extends SeriesPost>(posts: readonly T[], slug: string): SeriesContext<T> | null;
