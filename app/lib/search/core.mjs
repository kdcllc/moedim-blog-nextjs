// Browser-safe search core wrapping MiniSearch. Types live in core.d.mts.
import MiniSearch from "minisearch";

const APOSTROPHES = "ʿʾʼ'’‘`";
const APOSTROPHE_RE = new RegExp(`[${APOSTROPHES}]`, "u");
const HEBREW_FINALS = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };
const MARK_RE = /\p{M}/u;

// Shared word definition: runs of letters/numbers/marks; apostrophes join when between two such runs.
const WORD_SOURCE = `[\\p{L}\\p{N}\\p{M}]+(?:[${APOSTROPHES}][\\p{L}\\p{N}\\p{M}]+)*`;

function wordSpans(text) {
  const spans = [];
  const re = new RegExp(WORD_SOURCE, "gu");
  let m;
  while ((m = re.exec(text)) !== null) {
    spans.push({ start: m.index, end: m.index + m[0].length });
  }
  return spans;
}

export function normalizeWithMap(text) {
  let out = "";
  const map = [];
  let i = 0;
  for (const ch of text) {
    let piece = "";
    for (const d of ch.normalize("NFKD")) {
      if (MARK_RE.test(d) || APOSTROPHE_RE.test(d)) continue;
      piece += HEBREW_FINALS[d] ?? d;
    }
    piece = piece.toLowerCase().replace(/ς/g, "σ");
    for (let k = 0; k < piece.length; k++) map.push(i);
    out += piece;
    i += ch.length;
  }
  return { text: out, map };
}

export function normalize(text) {
  return normalizeWithMap(text).text;
}

export function tokenize(text) {
  return wordSpans(text).map((s) => text.slice(s.start, s.end));
}

function normalizeTerms(terms) {
  return terms.map(normalize).filter((t) => t.length > 0);
}

function startsWithAny(word, terms) {
  const n = normalize(word);
  return terms.some((t) => n.startsWith(t));
}

function pushSegment(segs, text, match) {
  if (!text) return;
  const last = segs[segs.length - 1];
  if (last && last.match === match) last.text += text;
  else segs.push({ text, match });
}

export function highlight(text, terms) {
  const segs = [];
  if (!text) return segs;
  const nt = normalizeTerms(terms);
  if (nt.length === 0) return [{ text, match: false }];
  let pos = 0;
  for (const s of wordSpans(text)) {
    pushSegment(segs, text.slice(pos, s.start), false);
    pushSegment(segs, text.slice(s.start, s.end), startsWithAny(text.slice(s.start, s.end), nt));
    pos = s.end;
  }
  pushSegment(segs, text.slice(pos), false);
  return segs;
}

export function makeSnippet(text, terms, radius = 80) {
  if (!text) return [];
  const nt = normalizeTerms(terms);
  const spans = wordSpans(text);

  // Find the first matching word via the normalized text, mapped back to the original.
  let first = null;
  if (nt.length > 0) {
    const { text: ntext, map } = normalizeWithMap(text);
    for (const s of wordSpans(ntext)) {
      const word = ntext.slice(s.start, s.end);
      if (nt.some((t) => word.startsWith(t))) {
        const origIdx = map[s.start];
        first = spans.find((w) => origIdx >= w.start && origIdx < w.end) ?? null;
        if (first) break;
      }
    }
  }

  const widenStart = (idx) => {
    const w = spans.find((s) => idx > s.start && idx < s.end);
    return w ? w.start : idx;
  };
  const widenEnd = (idx) => {
    const w = spans.find((s) => idx > s.start && idx < s.end);
    return w ? w.end : idx;
  };

  if (!first) {
    const limit = 2 * radius;
    if (text.length <= limit) return [{ text, match: false }];
    let end = widenStart(limit);
    if (end === 0) end = widenEnd(limit);
    if (end >= text.length) return [{ text, match: false }];
    const cut = text.slice(0, end).trimEnd();
    return [
      { text: cut, match: false },
      { text: "…", match: false },
    ];
  }

  let start = widenStart(Math.max(0, first.start - radius));
  let end = widenEnd(Math.min(text.length, first.end + radius));
  const cutStart = start > 0;
  const cutEnd = end < text.length;
  let body = text.slice(start, end);
  if (cutStart) body = body.trimStart();
  if (cutEnd) body = body.trimEnd();

  const segs = [];
  if (cutStart) segs.push({ text: "…", match: false });
  segs.push(...highlight(body, nt));
  if (cutEnd) segs.push({ text: "…", match: false });
  return segs;
}

function compareId(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareNewest(a, b) {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? 1 : -1;
  }
  return compareId(a.id, b.id);
}

export function createSearchEngine(file) {
  if (!file || file.version !== 1) throw new Error("unsupported search index version");
  const docs = file.docs;
  const byId = new Map(docs.map((d) => [d.id, d]));

  const mini = new MiniSearch({
    idField: "id",
    fields: ["title", "tagText", "description", "body"],
    extractField: (doc, field) =>
      field === "tagText" ? doc.tags.map((t) => t.name).join(" ") : doc[field],
    tokenize,
    processTerm: (term) => normalize(term) || null,
  });
  mini.addAll(docs);

  const baseOptions = {
    boost: { title: 5, tagText: 3, description: 2, body: 1 },
    prefix: true,
    fuzzy: (term) => (term.length >= 5 ? 0.2 : false),
  };

  return {
    docs,

    search(query, options = {}) {
      const { tag = null, sort, limit } = options;
      const q = (query ?? "").trim();
      const passesTag = (doc) => tag === null || doc.tags.some((t) => t.slug === tag);
      let hits;

      if (q === "") {
        const mode = sort ?? "newest";
        const list = docs.filter(passesTag);
        list.sort(mode === "relevance" ? (a, b) => compareId(a.id, b.id) : compareNewest);
        hits = list.map((doc) => ({
          doc,
          score: 0,
          titleSegments: [{ text: doc.title, match: false }],
          snippet: [{ text: doc.description, match: false }],
        }));
      } else {
        const filter = (r) => passesTag(byId.get(r.id));
        const run = (combineWith) => mini.search(q, { ...baseOptions, combineWith, filter });
        let results = run("AND");
        const termCount = tokenize(q).filter((w) => normalize(w) !== "").length;
        if (results.length === 0 && termCount > 1) results = run("OR");

        const mode = sort ?? "relevance";
        const scored = results.map((r) => ({ doc: byId.get(r.id), score: r.score, terms: r.terms }));
        if (mode === "newest") scored.sort((a, b) => compareNewest(a.doc, b.doc));
        else scored.sort((a, b) => b.score - a.score || compareId(a.doc.id, b.doc.id));

        hits = scored.map(({ doc, score, terms }) => {
          let snippet = makeSnippet(doc.body, terms);
          if (!snippet.some((s) => s.match)) snippet = highlight(doc.description, terms);
          return { doc, score, titleSegments: highlight(doc.title, terms), snippet };
        });
      }

      return limit === undefined ? hits : hits.slice(0, limit);
    },

    facets(hits) {
      const counts = new Map();
      for (const h of hits) {
        for (const t of h.doc.tags) {
          const e = counts.get(t.slug);
          if (e) e.count++;
          else counts.set(t.slug, { name: t.name, slug: t.slug, count: 1 });
        }
      }
      return [...counts.values()].sort((a, b) => b.count - a.count || compareId(a.name, b.name));
    },
  };
}
