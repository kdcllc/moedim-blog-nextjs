/** A tag attached to a document: display name plus the URL slug precomputed by the index generator. */
export interface SearchTag {
  name: string;
  slug: string;
}

/** Whether a document is a blog post or a static page. */
export type SearchDocKind = "post" | "page";

/** One searchable document; `date` is ISO YYYY-MM-DD for posts and null for pages, `body` is plain text (no markdown or HTML). */
export interface SearchDoc {
  id: string;
  kind: SearchDocKind;
  url: string;
  title: string;
  description: string;
  date: string | null;
  tags: SearchTag[];
  body: string;
  coverImage?: string;
  readingTime?: string;
}

/** The serialized search index file produced at build time. */
export interface SearchIndexFile {
  version: 1;
  docs: SearchDoc[];
}

/** Result ordering: by match score, or by date descending. */
export type SortMode = "relevance" | "newest";

/**
 * Options for a search call.
 * Defaults: `tag` is null (no tag filter); `sort` is "relevance" when the query is
 * non-empty and "newest" when it is empty; `limit` is undefined (no limit, all hits).
 */
export interface SearchOptions {
  tag?: string | null;
  sort?: SortMode;
  limit?: number;
}

/** A run of text, flagged when it matches a query term. */
export interface SnippetSegment {
  text: string;
  match: boolean;
}

/** One search result with its score and highlighted title and snippet segments. */
export interface SearchHit {
  doc: SearchDoc;
  score: number;
  titleSegments: SnippetSegment[];
  snippet: SnippetSegment[];
}

/** A tag with the number of hits carrying it. */
export interface TagFacet {
  name: string;
  slug: string;
  count: number;
}

/** A search engine built over an index file. */
export interface SearchEngine {
  readonly docs: SearchDoc[];
  search(query: string, options?: SearchOptions): SearchHit[];
  facets(hits: SearchHit[]): TagFacet[];
}

/** Normalizes text for matching (case folding, diacritic stripping and related rules; see normalize in core.mjs). */
export function normalize(text: string): string;

/** Normalizes text and returns, for each output character, its index in the original text. */
export function normalizeWithMap(text: string): { text: string; map: number[] };

/** Splits text into normalized search tokens. */
export function tokenize(text: string): string[];

/** Builds a search engine over the documents of an index file. */
export function createSearchEngine(file: SearchIndexFile): SearchEngine;

/** Splits text into segments, flagging those that match any of the given terms. */
export function highlight(text: string, terms: string[]): SnippetSegment[];

/** Builds a highlighted snippet around the first match; `radius` (characters of context each side) defaults to 80. */
export function makeSnippet(text: string, terms: string[], radius?: number): SnippetSegment[];
