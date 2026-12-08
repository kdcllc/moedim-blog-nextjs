/** A piece of a feast reference: plain text, or a link to the passage (`url` and `title` come together). */
export type ReferenceSegment = { text: string } | { text: string; url: string; title: string };

/** Reference segments for each feast, keyed by feast id; their `text` values concatenate to `reference`. Non-array input yields `{}`; a non-string `reference` yields `[]`; elements that are not objects with a string `id` are skipped. Build-time only: do not import from client code. */
export function feastReferenceLinks(feasts: readonly { id: string; reference: string }[]): Record<string, ReferenceSegment[]>;
