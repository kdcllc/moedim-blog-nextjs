// Apocrypha reference finder and Bible Gateway (NRSVue) link builder. Types live in apocrypha.d.mts.
// No imports and no environment access: callers pass in plain text. The verse-list grammar mirrors scripture.mjs.

function entry(name, chapters, short, aliases = [], extraAbbrevs = []) {
  return Object.freeze({
    name,
    aliases: Object.freeze(aliases),
    abbrevs: Object.freeze([short, ...extraAbbrevs]),
    short,
    chapters,
    gateway: name,
  });
}

export const APOCRYPHA = Object.freeze([
  entry("1 Esdras", 9, "1 Esd"),
  entry("2 Esdras", 16, "2 Esd"),
  entry("Tobit", 14, "Tob"),
  entry("Judith", 16, "Jdt"),
  entry("Greek Esther", 10, "Add Esth", ["Additions to Esther"]),
  entry("Wisdom of Solomon", 19, "Wis", ["Wisdom"]),
  entry("Sirach", 51, "Sir", ["Ecclesiasticus", "Ben Sira"]),
  entry("Baruch", 5, "Bar"),
  entry("Letter of Jeremiah", 1, "Ep Jer", ["Epistle of Jeremiah"]),
  entry("Prayer of Azariah", 1, "Pr Azar", ["Song of the Three Jews"]),
  entry("Susanna", 1, "Sus"),
  entry("Bel and the Dragon", 1, "Bel"),
  entry("Prayer of Manasseh", 1, "Pr Man"),
  entry("1 Maccabees", 16, "1 Macc", [], ["1 Mac"]),
  entry("2 Maccabees", 15, "2 Macc", [], ["2 Mac"]),
  entry("3 Maccabees", 7, "3 Macc", [], ["3 Mac"]),
  entry("4 Maccabees", 18, "4 Macc", [], ["4 Mac"]),
]);

const ROMAN = { I: "1", II: "2", III: "3", IV: "4" };

// "<number>|<base>" -> { book, abbrev, needsVerse }.
const FORMS = new Map();

function addForm(form, bookEntry, abbrev) {
  const match = /^([1-4]) (.+)$/.exec(form);
  const number = match ? match[1] : "";
  const base = match ? match[2] : form;
  // Abbreviations and single-word, unnumbered names are ambiguous in prose: they need chapter:verse.
  const needsVerse = abbrev || (!number && !base.includes(" "));
  FORMS.set(`${number}|${base}`, { book: bookEntry, abbrev, needsVerse });
}

for (const bookEntry of APOCRYPHA) {
  addForm(bookEntry.name, bookEntry, false);
  for (const alias of bookEntry.aliases) addForm(alias, bookEntry, false);
  for (const abbrev of bookEntry.abbrevs) addForm(abbrev, bookEntry, true);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const BASES = [...new Set([...FORMS.keys()].map((key) => key.slice(key.indexOf("|") + 1)))]
  .sort((a, b) => b.length - a.length || a.localeCompare(b))
  .map(escapeRegExp)
  .join("|");

// groups: 1 numeral prefix, 2 book base, 3 optional dot, 4 number, 5 verse, 6 verse suffix,
// 7 verseEnd, 8 verseEnd suffix, 9 bare range end.
const REF = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:(IV|III|II|I|[1-4])[ \\u00a0]?)?(${BASES})(\\.)?(?:(?<=\\.)[ \\u00a0]?|[ \\u00a0])(\\d+)` +
    `(?::[ \\u00a0]?(\\d+)([a-c])?(?:[-\\u2013](\\d+)([a-c])?)?|[-\\u2013](\\d+))?`,
  "gu",
);

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

const VERSE_SPEC = /^\d+(-\d+)?(,\d+(-\d+)?)*$/;

// (Duplicated from scripture.mjs: this module keeps no imports.) A verse spec is usable only when strictly ascending with no zeros: ends exceed starts, each item starts after the previous item ends.
function ascendingSpec(spec) {
  let prev = 0;
  for (const item of spec.split(",")) {
    const [a, b] = item.split("-").map(Number);
    if (a < 1 || a <= prev || (b !== undefined && b <= a)) return false;
    prev = b === undefined ? a : b;
  }
  return true;
}

const GATEWAY_URL = "https://www.biblegateway.com/passage/?search=";

// Bible Gateway NRSVue link. `verse` is a number or a verse spec string; absent/invalid -> chapter. Unknown book -> null.
export function apocryphaUrl(bookName, chapter, verse, verseEnd) {
  const found = APOCRYPHA.find((candidate) => candidate.name === bookName);
  if (!found) return null;
  let passage = `${found.gateway} ${chapter}`;
  if (typeof verse === "number") {
    if (Number.isInteger(verse) && verse >= 1) {
      passage += Number.isInteger(verseEnd) && verseEnd > verse ? `:${verse}-${verseEnd}` : `:${verse}`;
    }
  } else if (typeof verse === "string" && VERSE_SPEC.test(verse) && ascendingSpec(verse)) {
    passage += `:${verse}`;
  }
  return `${GATEWAY_URL}${encodeURIComponent(passage)}&version=NRSVUE`;
}

const LIST_ITEM = /,[ \u00a0]?(\d+)([a-c])?(?:[-\u2013](\d+)([a-c])?)?/uy;

function trailingOk(text, end) {
  const next = text.charAt(end);
  if (next === "") return true;
  if (LETTER_OR_DIGIT.test(next)) return false;
  if (next === ":" && /\d/.test(text.charAt(end + 1))) return false;
  return true;
}

// Same-chapter verse list continuation after the first verse/range. Returns { end, items } (items are spec strings).
function readVerseList(text, end, lastNumber) {
  const items = [];
  let position = end;
  let last = lastNumber;
  for (;;) {
    LIST_ITEM.lastIndex = position;
    const match = LIST_ITEM.exec(text);
    if (!match) break;
    const first = Number(match[1]);
    const second = match[3] === undefined ? undefined : Number(match[3]);
    if (!(first > last)) break;
    if (second !== undefined && !(second > first)) break;
    const itemEnd = position + match[0].length;
    if (!trailingOk(text, itemEnd)) break;
    const after = text.slice(itemEnd).match(/^[ \t\r\n\u00a0]*(\S)?/u)[1];
    if (after !== undefined && /\p{L}/u.test(after)) break;
    items.push(second === undefined ? String(first) : `${first}-${second}`);
    last = second ?? first;
    position = itemEnd;
  }
  return { end: position, items };
}

export function findApocryphaRefs(text) {
  if (typeof text !== "string") return [];
  const refs = [];
  REF.lastIndex = 0;
  let match;
  while ((match = REF.exec(text)) !== null) {
    const [whole, prefix, base, dot, numberText, verseText, , verseEndText, verseEndSuffix, rangeEndText] = match;
    const index = match.index;
    const number = prefix ? (ROMAN[prefix] ?? prefix) : "";
    const form = FORMS.get(`${number}|${base}`);
    let end = index + whole.length;

    let chapter;
    let chapterEnd;
    let verse;
    let verseEnd;
    let valid = form !== undefined && (form.abbrev || !dot);

    if (valid) {
      const chapters = form.book.chapters;
      const value = Number(numberText);
      if (verseText !== undefined) {
        // chapter:verse[-verseEnd]
        chapter = value;
        verse = Number(verseText);
        verseEnd = verseEndText === undefined ? undefined : Number(verseEndText);
        if (verseEnd !== undefined && !(verseEnd > verse)) {
          end -= verseEndText.length + (verseEndSuffix ? verseEndSuffix.length : 0) + 1;
          verseEnd = undefined;
        }
        valid = chapter >= 1 && chapter <= chapters && verse >= 1;
      } else if (chapters === 1) {
        // One-chapter book: a bare number is a verse in chapter 1, but only after an abbreviation or multi-word name.
        chapter = 1;
        verse = value;
        verseEnd = rangeEndText === undefined ? undefined : Number(rangeEndText);
        if (verseEnd !== undefined && !(verseEnd > verse)) {
          end -= rangeEndText.length + 1;
          verseEnd = undefined;
        }
        valid = (form.abbrev || !form.needsVerse) && verse >= 1;
      } else {
        // Chapter only (numbered or multi-word full names), optionally a chapter range.
        chapter = value;
        chapterEnd = rangeEndText === undefined ? undefined : Number(rangeEndText);
        if (chapterEnd !== undefined && !(chapterEnd > chapter && chapterEnd <= chapters)) {
          end -= rangeEndText.length + 1;
          chapterEnd = undefined;
        }
        valid = !form.needsVerse && chapter >= 1 && chapter <= chapters;
      }
    }
    if (valid && !trailingOk(text, end)) valid = false;

    if (!valid) {
      // Retry from the book name when a bare numeral is not part of the book, but never fall back from a known
      // numbered book ("3 Maccabees" prefix failing validation must not become a bare-name match).
      REF.lastIndex = prefix ? index + whole.indexOf(base, prefix.length) + (form ? base.length : 0) : index + 1;
      continue;
    }

    let verses;
    if (verse !== undefined) {
      const list = readVerseList(text, end, verseEnd ?? verse);
      end = list.end;
      verses = [verseEnd !== undefined ? `${verse}-${verseEnd}` : String(verse), ...list.items].join(",");
    }

    refs.push({
      start: index,
      end,
      text: text.slice(index, end),
      book: form.book.name,
      chapter,
      ...(chapterEnd !== undefined ? { chapterEnd } : {}),
      ...(verse !== undefined ? { verse } : {}),
      ...(verseEnd !== undefined ? { verseEnd } : {}),
      ...(verses !== undefined ? { verses } : {}),
      url: apocryphaUrl(form.book.name, chapter, verses),
      source: "apocrypha",
    });
    REF.lastIndex = end;
  }
  return refs;
}
