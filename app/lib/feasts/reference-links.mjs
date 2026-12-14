import { findPassageRefs } from "../scripture/scripture.mjs";

/**
 * Build-time only: split each feast's reference into plain and linked segments.
 * Keep this out of "use client" files so the lookbehind regexes never ship to the browser.
 */
export function feastReferenceLinks(feasts) {
  const out = {};
  if (!Array.isArray(feasts)) return out;
  for (const feast of feasts) {
    if (!feast || typeof feast !== "object" || typeof feast.id !== "string") continue;
    const reference = feast.reference;
    const segments = [];
    if (typeof reference === "string") {
      let pos = 0;
      for (const ref of findPassageRefs(reference)) {
        if (ref.start > pos) segments.push({ text: reference.slice(pos, ref.start) });
        segments.push({
          text: ref.text,
          url: ref.url,
          title: ref.source === "apocrypha" ? `Read ${ref.text} on Bible Gateway` : `Read ${ref.text} in the Hebrew Bible Reader`,
        });
        pos = ref.end;
      }
      if (pos < reference.length) segments.push({ text: reference.slice(pos) });
    }
    out[feast.id] = segments;
  }
  return out;
}
