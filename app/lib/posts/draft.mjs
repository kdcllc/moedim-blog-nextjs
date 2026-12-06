// The draft contract: the one rule for deciding whether a post under posts/ is an unpublished draft. Plain ESM with no
// imports and no environment access (no process, no fs), so it loads in browsers, vm test loaders, import() from
// CommonJS and require() of ESM on Node 22.
//
// A post is a draft when its frontmatter `draft` field is the YAML boolean true, or a string whose trimmed,
// lower-cased value is exactly "true". Every other value is not a draft: absent, undefined, null, false, "false",
// "", "yes", 1. A `data` that is null, undefined or not an object is not a draft either; isDraft never throws for plain data (gray-matter output has no getters).
// Default: a post without the field is published (absent means not a draft).
//
// Drafts are excluded from every build output: pages, listings, tags, series, feasts, related posts, RSS, llms.txt,
// the search index, the sitemap, OG images and the newsletter. This holds in every environment, including `next dev`
// (there is no preview mode).
//
// app/components/PostsService.ts holds a mirrored copy of this rule, guarded by a parity test (task 07), because vm
// test loaders cannot load ESM imports from it.

/** The frontmatter key that marks a post as a draft. */
export const DRAFT_FIELD = "draft";

/** True when the gray-matter `data` object marks the post as a draft; false for everything else; never throws for plain data. */
export function isDraft(data) {
  if (data === null || typeof data !== "object") return false;
  const value = data[DRAFT_FIELD];
  if (value === true) return true;
  return typeof value === "string" && value.trim().toLowerCase() === "true";
}
