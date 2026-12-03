#!/usr/bin/env node
// Bible reference helper for the bible-refs skill. No dependencies.
//
//   node ~/.claude/skills/bible-refs/bibleref.mjs "<reference>" [--from en|ru|heb] [--json]
//
// Parses an English or Russian reference ("John 3:16", "Ps 23:1-3", "Ин. 3:16", "Пс 22,1"),
// converts it between English (KJV/ESV), Russian Synodal and Hebrew/Greek verse numbering with
// the bundled maps in data/ (refresh them with build-data.mjs), and prints labels plus reader
// links (https://bible.moedim.dev/<Book>/<C>/<V>[?lang=ru]; override with BIBLE_REFS_SITE).
// Several references may be separated by ";" — each is resolved on its own.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), 'data');
const SITE_URL = (process.env.BIBLE_REFS_SITE ?? 'https://bible.moedim.dev').replace(/\/+$/, '');
const load = (name) => JSON.parse(readFileSync(resolve(DATA, name), 'utf8'));

// ------------------------------------------------------------------ catalog (bundled, from bible-app)

const CATALOG = load('books.json');
const OT = CATALOG.ot;
const NT = CATALOG.nt;
const BOOKS = [...OT, ...NT];
const RU_NAME = CATALOG.russian;

// Short forms: [English SBL-style, Russian Synodal-style]; extra input aliases follow.
const SHORT = {
  'Genesis': ['Gen', 'Быт.', 'ge gn bereshit', 'бт'],
  'Exodus': ['Exod', 'Исх.', 'ex exo shemot', ''],
  'Leviticus': ['Lev', 'Лев.', 'lv vayikra', ''],
  'Numbers': ['Num', 'Чис.', 'nm nu bamidbar', 'числ'],
  'Deuteronomy': ['Deut', 'Втор.', 'dt de devarim', ''],
  'Joshua': ['Josh', 'Нав.', 'jos', 'иисуснавин навин'],
  'Judges': ['Judg', 'Суд.', 'jdg jg', 'судьи'],
  'Ruth': ['Ruth', 'Руф.', 'ru rth', 'руфь'],
  '1 Samuel': ['1 Sam', '1 Цар.', '1sa 1sm', '1сам'],
  '2 Samuel': ['2 Sam', '2 Цар.', '2sa 2sm', '2сам'],
  '1 Kings': ['1 Kgs', '3 Цар.', '1ki 1kg', ''],
  '2 Kings': ['2 Kgs', '4 Цар.', '2ki 2kg', ''],
  '1 Chronicles': ['1 Chr', '1 Пар.', '1ch 1chron', '1паралипоменон'],
  '2 Chronicles': ['2 Chr', '2 Пар.', '2ch 2chron', '2паралипоменон'],
  'Ezra': ['Ezra', 'Езд.', 'ezr', 'ездра'],
  'Nehemiah': ['Neh', 'Неем.', 'ne', ''],
  'Esther': ['Esth', 'Есф.', 'est es', 'есфирь'],
  'Job': ['Job', 'Иов', 'jb', 'иов'],
  'The Psalms': ['Ps', 'Пс.', 'psa pss psalm psalms', 'псалом псалмы псалтирь'],
  'Proverbs': ['Prov', 'Притч.', 'pr prv', 'притчи прит'],
  'Ecclesiastes': ['Eccl', 'Еккл.', 'ecc qoh qohelet', 'екклесиаст эккл'],
  'The Song of Solomon': ['Song', 'Песн.', 'sos songofsongs cant canticles', 'песнь песньпесней'],
  'Isaiah': ['Isa', 'Ис.', 'is', 'исаия'],
  'Jeremiah': ['Jer', 'Иер.', 'je jr', 'иеремия'],
  'Lamentations': ['Lam', 'Плач.', 'la', 'плач'],
  'Ezekiel': ['Ezek', 'Иез.', 'eze ezk', 'иезекииль'],
  'Daniel': ['Dan', 'Дан.', 'dn da', 'даниил'],
  'Hosea': ['Hos', 'Ос.', 'ho', 'осия'],
  'Joel': ['Joel', 'Иоил.', 'jl', 'иоиль'],
  'Amos': ['Amos', 'Ам.', 'am', 'амос'],
  'Obadiah': ['Obad', 'Авд.', 'ob', 'авдий'],
  'Jonah': ['Jonah', 'Ион.', 'jon jnh', 'иона'],
  'Micah': ['Mic', 'Мих.', 'mi', 'михей'],
  'Nahum': ['Nah', 'Наум.', 'na', ''],
  'Habakkuk': ['Hab', 'Авв.', 'hb', 'аввакум'],
  'Zephaniah': ['Zeph', 'Соф.', 'zep zp', 'софония'],
  'Haggai': ['Hag', 'Агг.', 'hg', 'аггей'],
  'Zechariah': ['Zech', 'Зах.', 'zec zc', 'захария'],
  'Malachi': ['Mal', 'Мал.', 'ml', 'малахия'],
  'Matthew': ['Matt', 'Мф.', 'mt mat', 'матфей мат матф'],
  'Mark': ['Mark', 'Мк.', 'mk mrk mr', 'марк мар'],
  'Luke': ['Luke', 'Лк.', 'lk luk', 'лука лук'],
  'John': ['John', 'Ин.', 'jn jhn joh', 'иоанн иоан'],
  'Acts': ['Acts', 'Деян.', 'ac act', 'деяния'],
  'Romans': ['Rom', 'Рим.', 'ro rm', 'римлянам'],
  '1 Corinthians': ['1 Cor', '1 Кор.', '1co', '1коринфянам'],
  '2 Corinthians': ['2 Cor', '2 Кор.', '2co', '2коринфянам'],
  'Galatians': ['Gal', 'Гал.', 'ga', 'галатам'],
  'Ephesians': ['Eph', 'Еф.', 'ep', 'ефесянам'],
  'Philippians': ['Phil', 'Флп.', 'php pp', 'фил филиппийцам флп'],
  'Colossians': ['Col', 'Кол.', 'co', 'колоссянам'],
  '1 Thessalonians': ['1 Thess', '1 Фес.', '1th', '1фессалоникийцам'],
  '2 Thessalonians': ['2 Thess', '2 Фес.', '2th', '2фессалоникийцам'],
  '1 Timothy': ['1 Tim', '1 Тим.', '1ti', '1тимофею'],
  '2 Timothy': ['2 Tim', '2 Тим.', '2ti', '2тимофею'],
  'Titus': ['Titus', 'Тит.', 'tit ti', 'титу'],
  'Philemon': ['Phlm', 'Флм.', 'phm philem', 'филимону'],
  'Hebrews': ['Heb', 'Евр.', 'he', 'евреям'],
  'James': ['Jas', 'Иак.', 'jm', 'иаков'],
  '1 Peter': ['1 Pet', '1 Пет.', '1pe 1pt', '1петр'],
  '2 Peter': ['2 Pet', '2 Пет.', '2pe 2pt', '2петр'],
  '1 John': ['1 John', '1 Ин.', '1jn 1jo', '1иоанн'],
  '2 John': ['2 John', '2 Ин.', '2jn 2jo', '2иоанн'],
  '3 John': ['3 John', '3 Ин.', '3jn 3jo', '3иоанн'],
  'Jude': ['Jude', 'Иуд.', 'jud jd', 'иуда'],
  'Revelation': ['Rev', 'Откр.', 're revelations apocalypse', 'откровение апокалипсис'],
};

// Alias key: lowercase, no dots/spaces/hyphens, ё→е, leading ordinal words → digit.
function key(s) {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/^the\s+/, '')
    .replace(/^(iii|third|третье|третья|3-?е|3-?я)\s+/, '3')
    .replace(/^(ii|second|второе|вторая|2-?е|2-?я)\s+/, '2')
    .replace(/^(i|first|первое|первая|1-?е|1-?я)\s+/, '1')
    .replace(/[\s.\-–]/g, '');
}

const ALIAS = new Map();
const addAlias = (a, book) => a && !ALIAS.has(key(a)) && ALIAS.set(key(a), book);
for (const b of BOOKS) {
  const [en, ru, enx, rux] = SHORT[b];
  [b, b.replace(/^The /, ''), en, ru, RU_NAME[b], ...enx.split(' '), ...rux.split(' ')].forEach((a) => addAlias(a, b));
  // Russian titles without their "Книга ..."/"Послание ..." prefix ("Иисуса Навина", "к Римлянам")
  addAlias(RU_NAME[b].replace(/^(Книга( пророка)?|Евангелие от|Послание( к)?|.+ послание( к)?|.+ книга)\s+/, ''), b);
}
addAlias('песниПесней', 'The Song of Solomon');

// ------------------------------------------------------------------ versification maps

function expand(side) {
  // "9:22-39,10:1" → [[9,22],...]; "" / "title" → []
  const out = [];
  let chapter = null;
  for (const seg of side.split(',').filter((s) => s && s !== 'title')) {
    const m = seg.match(/^(?:(\d+):)?(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    if (m[1]) chapter = +m[1];
    for (let v = +m[2]; v <= +(m[3] ?? m[2]); v++) out.push([chapter, v]);
  }
  return out;
}

// For a map file of "A=B" entries returns {fwd, back}: Map<book, Map<"c:v", "c:v"[]>> both ways.
function loadMap(path) {
  const books = load(path).books;
  const fwd = new Map();
  const back = new Map();
  const put = (m, b, k, v) => {
    if (!m.has(b)) m.set(b, new Map());
    const bm = m.get(b);
    if (!bm.has(k)) bm.set(k, []);
    if (!bm.get(k).includes(v)) bm.get(k).push(v);
  };
  for (const [book, entries] of Object.entries(books)) {
    for (const e of entries) {
      const [l, r] = e.split('=');
      const L = expand(l).map((x) => x.join(':'));
      const R = expand(r).map((x) => x.join(':'));
      if (L.length === R.length) L.forEach((x, i) => (put(fwd, book, x, R[i]), put(back, book, R[i], x)));
      else L.forEach((x) => R.forEach((y) => (put(fwd, book, x, y), put(back, book, y, x))));
      if (R.length === 0) L.forEach((x) => fwd.has(book) && fwd.get(book).has(x) || put(fwd, book, x, null));
      if (L.length === 0) R.forEach((y) => back.has(book) && back.get(book).has(y) || put(back, book, y, null));
    }
  }
  return { fwd, back };
}

const HEB_EN = loadMap('versification.json'); // hebrew(=original) → english
const RU_ORIG = loadMap('versification-ru.json'); // russian → original

const via = (m, book, ref) => {
  const hit = m.get(book)?.get(ref);
  return hit ? hit.filter(Boolean) : [ref];
};
const flat = (refs, f) => [...new Set(refs.flatMap(f))];

function toAll(book, from, refs) {
  let orig;
  if (from === 'en') orig = flat(refs, (r) => via(HEB_EN.back, book, r));
  else if (from === 'ru') orig = flat(refs, (r) => via(RU_ORIG.fwd, book, r));
  else orig = refs;
  const en = from === 'en' ? refs : flat(orig, (r) => via(HEB_EN.fwd, book, r));
  const ru = from === 'ru' ? refs : flat(orig, (r) => via(RU_ORIG.back, book, r));
  return { en, ru, heb: orig };
}

// ------------------------------------------------------------------ verse inventory (from the texts)

// Real verses of the English and Russian texts: highest verse per chapter (data/verse-counts.json).
const COUNTS = load('verse-counts.json');
const inventories = {};
function inventory(lang) {
  inventories[lang] ??= new Map(
    Object.entries(COUNTS[lang]).map(([book, chs]) => [book, new Map(Object.entries(chs).map(([c, v]) => [+c, v]))]),
  );
  return inventories[lang];
}
const SYSTEM_NAME = { en: 'English', ru: 'Russian Synodal', heb: 'Hebrew/Greek' };

function checkExists(book, from, chapter, refs) {
  if (from === 'heb') return; // no single Hebrew verse inventory: the maps alone decide
  const chapters = inventory(from).get(book);
  if (!chapters) return;
  if (!chapters.has(chapter)) throw new Error(`${book.replace(/^The /, "")} has no chapter ${chapter} in ${SYSTEM_NAME[from]} numbering (it has ${chapters.size})`);
  for (const r of refs) {
    const [c, v] = r.split(':').map(Number);
    const max = chapters.get(c);
    if (!max || v > max) throw new Error(`${book.replace(/^The /, "")} ${c}:${v} does not exist in ${SYSTEM_NAME[from]} numbering (chapter ${c} has ${max ?? 0} verses)`);
  }
}

// ------------------------------------------------------------------ parsing

function parse(input, fromOpt) {
  const s = input.trim().replace(/[–—]/g, '-');
  const m = s.match(/^((?:[1-3]\s*-?\s*[еяe]?\s*)?[^\d]+?)\s*\.?\s*(\d+(?:\s*[:,.]\s*\d+)?(?:\s*[-,]\s*\d+(?:\s*:\s*\d+)?)*)\s*$/i)
    ?? s.match(/^([1-3]?\s*[^\d]+?)\s*$/);
  if (!m) throw new Error(`Cannot parse "${input}"`);
  const book = ALIAS.get(key(m[1]));
  if (!book) throw new Error(`Unknown book "${m[1].trim()}" in "${input}"`);
  const cyrillic = /[а-яё]/i.test(input);
  const from = fromOpt ?? (cyrillic ? 'ru' : 'en');
  const body = (m[2] ?? '').replace(/\s+/g, '');
  if (!body) throw new Error(`"${input}" has no chapter`);

  // Russian "3,16" means chapter 3 verse 16 when there is no colon
  const norm = !body.includes(':') && cyrillic && /^\d+[,.]\d+/.test(body) ? body.replace(/^(\d+)[,.]/, '$1:') : body.replace(/^(\d+)\.(\d+)/, '$1:$2');
  if (!norm.includes(':')) {
    if (/[-,]/.test(norm)) throw new Error(`Whole-chapter ranges ("${input}") are not supported: give one chapter or verses`);
    return { book, from, chapter: +norm, refs: [] };
  }
  const refs = [];
  let chapter = +norm.split(':')[0];
  const firstChapter = chapter;
  for (const part of norm.slice(norm.indexOf(':') + 1).split(',')) {
    const [a, b] = part.split('-');
    const start = a.includes(':') ? a.split(':').map(Number) : [chapter, +a];
    chapter = start[0];
    if (!b) { refs.push(start.join(':')); continue; }
    const end = b.includes(':') ? b.split(':').map(Number) : [chapter, +b];
    if (end[0] !== start[0]) {
      throw new Error(`Cross-chapter range "${input}": split it per chapter, e.g. "Joel 2:28-32; 3:1-5"`);
    }
    for (let v = start[1]; v <= end[1]; v++) refs.push(`${chapter}:${v}`);
  }
  return { book, from, chapter: firstChapter, refs };
}

// ------------------------------------------------------------------ formatting

function byChapter(refs) {
  const groups = new Map();
  for (const r of refs) {
    const [c, v] = r.split(':').map(Number);
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(v);
  }
  for (const vs of groups.values()) vs.sort((a, b) => a - b);
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
}

function ranges(vs, dash) {
  const out = [];
  for (let i = 0; i < vs.length; i++) {
    let j = i;
    while (j + 1 < vs.length && vs[j + 1] === vs[j] + 1) j++;
    out.push(i === j ? `${vs[i]}` : `${vs[i]}${dash}${vs[j]}`);
    i = j;
  }
  return out.join(dash === '-' ? ',' : ', ');
}

const refText = (refs, chapter) =>
  chapter === '(none)' ? '— (no counterpart)' :
  refs.length === 0 ? `${chapter}` : byChapter(refs).map(([c, vs]) => `${c}:${ranges(vs, '–')}`).join('; ');

function enFull(book, refs, wcCount = 0) {
  const name = book.replace(/^The /, '');
  const single = wcCount ? wcCount === 1 : byChapter(refs).length <= 1;
  return name === 'Psalms' && single ? 'Psalm' : name;
}

function links(book, enRefs, chapter) {
  const groups = byChapter(enRefs);
  const [c, vs] = groups[0] ?? [chapter, []];
  const path = `/${book.replace(/^the\s+/i, '').replace(/\s+/g, '-')}/${c}${vs.length ? `/${ranges(vs, '-')}` : ''}`;
  return { en: `${SITE_URL}${path}`, ru: `${SITE_URL}${path}?lang=ru`, partial: groups.length > 1 };
}

function resolveOne(input, fromOpt) {
  const p = parse(input, fromOpt);
  const all = p.refs.length ? toAll(p.book, p.from, p.refs) : { en: [], ru: [], heb: [] };
  checkExists(p.book, p.from, p.chapter, p.refs);
  // Whole chapter: map every real verse of the chapter and keep the chapters they land in
  // (Ps 23 → Пс 22; Пс 9 → Ps 9–10; Ps 147 → Пс 146–147). Hebrew/Greek input has no verse inventory,
  // so it samples verses 1-3 plus the verses the maps list, in two hops (original → target).
  let wc = null;
  const chapters = (refs) => [...new Set(refs.map((r) => +r.split(':')[0]))].sort((a, b) => a - b);
  if (!p.refs.length && p.from !== 'heb') {
    const max = inventory(p.from).get(p.book)?.get(p.chapter) ?? 1;
    const every = toAll(p.book, p.from, Array.from({ length: max }, (_, i) => `${p.chapter}:${i + 1}`));
    wc = { en: chapters(every.en), ru: chapters(every.ru), heb: chapters(every.heb) };
    wc[p.from] = [p.chapter];
  } else if (!p.refs.length) {
    const hop = (chs, m) =>
      chapters(chs.flatMap((c) => {
        const listed = [...(m.get(p.book)?.keys() ?? [])].filter((r) => +r.split(':')[0] === c);
        return flat([1, 2, 3].map((v) => `${c}:${v}`).concat(listed), (r) => via(m, p.book, r));
      }));
    const heb = { en: hop([p.chapter], HEB_EN.back), ru: hop([p.chapter], RU_ORIG.fwd), heb: [p.chapter] }[p.from];
    wc = {
      heb,
      en: p.from === 'en' ? [p.chapter] : hop(heb, HEB_EN.fwd),
      ru: p.from === 'ru' ? [p.chapter] : hop(heb, RU_ORIG.back),
    };
  }
  const sys = (refs) => (refs === all.en ? 'en' : refs === all.ru ? 'ru' : 'heb');
  const chapterOf = (refs) => (p.refs.length ? (refs.length ? null : '(none)') : wc[sys(refs)].join('–'));
  const [enShort, ruShort] = SHORT[p.book];
  const L = links(p.book, all.en, wc ? wc.en[0] : p.chapter);
  if (wc && wc.en.length > 1) L.partial = true;
  const differs = (a, b) => a.join() !== b.join();
  const res = {
    input,
    numbering: p.from,
    book: p.book,
    testament: OT.includes(p.book) ? 'ot' : 'nt',
    english: { full: `${enFull(p.book, all.en, wc?.en.length)} ${refText(all.en, chapterOf(all.en))}`, short: `${enShort} ${refText(all.en, chapterOf(all.en))}`, refs: all.en },
    russian: { full: `${RU_NAME[p.book]} ${refText(all.ru, chapterOf(all.ru))}`, short: `${ruShort} ${refText(all.ru, chapterOf(all.ru))}`, refs: all.ru },
    original: { label: `${OT.includes(p.book) ? 'Hebrew' : 'Greek'} ${refText(all.heb, chapterOf(all.heb))}`, refs: all.heb },
    links: L,
    notes: [],
  };
  if (p.refs.length && differs(all.en, all.ru)) res.notes.push('Russian Synodal numbering differs from English here.');
  if (p.refs.length && differs(all.en, all.heb)) res.notes.push(`${res.original.label.split(' ')[0]} numbering differs from English here.`);
  if (p.refs.length && all.en.length === 0) res.notes.push('No English counterpart (e.g. a psalm heading): the link opens the chapter.');
  if (p.refs.length && all.ru.length === 0) res.notes.push('No Russian Synodal counterpart for this verse.');
  if (wc && (wc.ru.join() !== wc.en.join() || wc.heb.join() !== wc.en.join())) {
    res.notes.push('Chapter numbering differs between systems; chapter boundaries may not line up exactly — cite verse ranges for precision.');
  }
  if (L.partial) res.notes.push('Spans several chapters in English numbering: the link opens the first chapter only.');
  res.markdown = {
    en: `[${res.english.full}](${L.en})`,
    ru: `[${res.russian.full}](${L.ru})`,
    enShort: `[${res.english.short}](${L.en})`,
    ruShort: `[${res.russian.short}](${L.ru})`,
  };
  return res;
}

// ------------------------------------------------------------------ CLI

const argv = process.argv.slice(2);
const json = argv.includes('--json');
const fi = argv.indexOf('--from');
const from = fi >= 0 ? argv[fi + 1] : undefined;
if (from && !['en', 'ru', 'heb'].includes(from)) {
  console.error('--from must be en, ru or heb');
  process.exit(2);
}
const input = argv.filter((a, i) => !a.startsWith('--') && !(fi >= 0 && i === fi + 1)).join(' ');
if (!input.trim()) {
  console.error('Usage: node ~/.claude/skills/bible-refs/bibleref.mjs "<reference>[; <reference>...]" [--from en|ru|heb] [--json]');
  process.exit(2);
}

// "; " separates references; a bare "; 10:1" continues the previous book
const results = [];
let lastBook = null;
let failed = false;
for (let part of input.split(';').map((x) => x.trim()).filter(Boolean)) {
  if (/^\d+[:,.]/.test(part) && lastBook) part = `${lastBook} ${part}`;
  try {
    const r = resolveOne(part, from);
    lastBook = part.replace(/\s*\d+(?:[:,.].*)?$/, '');
    results.push(r);
  } catch (e) {
    failed = true;
    results.push({ input: part, error: e.message });
  }
}

if (json) console.log(JSON.stringify(results, null, 2));
else {
  for (const r of results) {
    if (r.error) { console.log(`ERROR  ${r.error}\n`); continue; }
    console.log(`Input     ${r.input}  (${{ en: 'English', ru: 'Russian Synodal', heb: 'Hebrew/Greek' }[r.numbering]} numbering)`);
    console.log(`English   ${r.english.full}   |  ${r.english.short}`);
    console.log(`Russian   ${r.russian.full}   |  ${r.russian.short}`);
    console.log(`Original  ${r.original.label}`);
    console.log(`Link EN   ${r.links.en}`);
    console.log(`Link RU   ${r.links.ru}`);
    for (const n of r.notes) console.log(`Note      ${n}`);
    console.log('');
  }
}
process.exit(failed ? 1 : 0);
