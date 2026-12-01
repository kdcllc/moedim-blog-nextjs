// Heading slugs and table-of-contents entries. One slug rule is shared by the post renderer
// (heading ids) and the table of contents (links), so the two always agree. Pure ESM; the only import is the markdown-to-jsx parser, and TOC_MIN is re-exported from the import-free constants.mjs.

import { parser, RuleType } from "markdown-to-jsx";

export { TOC_MIN } from "./constants.mjs";

/** Slug of one heading's text: lowercase, no diacritics, letters/digits joined by single hyphens. */
export function headingSlug(text) {
  const slug = String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

/** Returns a slugger giving unique slugs: repeats get -2, -3, ... and never reuse a taken slug. */
export function createSlugger() {
  const used = new Set();
  return (text) => {
    const base = headingSlug(text);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  };
}

/** Strips inline markdown from a heading's source text, leaving the text it renders as. */
export function headingPlainText(markdownInline) {
  const kept = [];
  const keep = (s) => `\uE000${kept.push(s) - 1}\uE001`;
  return String(markdownInline)
    .replace(/(?<!\\)(`+)([\s\S]*?[^`])\1(?!`)/g, (_, _t, code) => keep(code))
    .replace(/\\([\\`*_{}[\]()#+\-.!<>~|"'$%&,/:;=?@^])/g, (_, ch) => keep(ch))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<((?:https?|mailto|ftp):[^\s<>]+|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)>/g, "$1")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "$1")
    .replace(/(\*{1,3})(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/(?<![\p{L}\p{N}])(_{1,3})(?=\S)([\s\S]*?\S)\1(?![\p{L}\p{N}])/gu, "$2")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === "#") {
        const cp = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\uE000(\d+)\uE001/g, (_, n) => kept[Number(n)])
    .trim();
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–" };

/** The plain text a parsed heading node renders: text and code nodes, link and emphasis text included, images excluded. */
export function headingNodeText(node) {
  if (node.type === RuleType.text || node.type === RuleType.codeInline || node.type === RuleType.footnoteReference) return node.text ?? "";
  if (node.type === RuleType.image || !Array.isArray(node.children)) return "";
  return node.children.map(headingNodeText).join("");
}

/** Collects heading nodes depth-first in document order, at any nesting (quotes, lists, tables, html). */
function collectHeadings(nodes, out) {
  for (const node of nodes) {
    if (Array.isArray(node)) {
      collectHeadings(node, out);
      continue;
    }
    if (!node || typeof node !== "object") continue;
    if (node.type === RuleType.heading) out.push(node);
    for (const value of Object.values(node)) if (Array.isArray(value)) collectHeadings(value, out);
  }
  return out;
}

/** Headings (h1-h6) in document order, parsed by markdown-to-jsx, with ids from one slugger run. */
export function extractHeadings(markdown) {
  // markdown-to-jsx's compiler renders inline (no headings) unless the source looks like blocks; AnnotatedMarkdown does not force block.
  if (!/(\n|^[-*]\s|^#|^ {2,}|^-{2,}|^>\s)/.test(String(markdown))) return [];
  const slug = createSlugger();
  // The same preparation the compiler applies in block mode before parsing: no leading or trailing newlines, then a blank line.
  const source = `${String(markdown).replace(/[\r\n]+$/, "").replace(/^\n+/, "")}\n\n`;
  return collectHeadings(parser(source), []).map((node) => {
    const text = headingNodeText(node);
    return { depth: node.level, text, id: slug(text) };
  });
}

/** The h2 and h3 headings with non-empty text, for the table of contents. */
export function tocEntries(markdown) {
  return extractHeadings(markdown).filter((h) => (h.depth === 2 || h.depth === 3) && h.text !== "");
}
