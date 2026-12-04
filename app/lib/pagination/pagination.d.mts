/** Posts shown per page (home page and /page/N). */
export declare const POSTS_PER_PAGE: 5;

/** One page of items plus the navigation facts a pager needs. */
export interface PaginationResult<T> { items: T[]; page: number; perPage: number; totalItems: number; totalPages: number; hasPrev: boolean; hasNext: boolean; prevHref: string | null; nextHref: string | null }

/** Number of pages (always >= 1). A `total` that is not a finite number >= 0 counts as 0. Throws RangeError unless `perPage` is an integer >= 1. */
export declare function pageCount(total: number, perPage?: number): number;

/** "/" for page 1, "/page/N" for N >= 2. Throws RangeError unless `page` is an integer >= 1. */
export declare function pageHref(page: number): string;

/** A new array of the page's items with paging facts, or null when `page` is not an integer within 1..pageCount. Never mutates `items`. */
export declare function paginate<T>(items: readonly T[], page: number, perPage?: number): PaginationResult<T> | null;

/** generateStaticParams for /page/[page]: pages 2..N as strings; empty when there is one page (page 1 is served at "/"). */
export declare function staticPageParams(total: number, perPage?: number): { page: string }[];

/** The page number for a route param, or null unless it is a canonical integer string >= 2. */
export declare function parsePageParam(raw: unknown): number | null;

/** Page numbers and "gap" markers for a numbered pager (all pages when totalPages <= 7); `current` is clamped. */
export declare function pageWindow(current: number, totalPages: number): (number | "gap")[];
