---
name: bible-refs
description: Create correct Bible verse references in English and/or Russian (Synodal) — labels, short forms, and Hebrew Bible Reader links (bible.moedim.dev) — converting verse numbers between English (KJV/ESV), Russian Synodal and Hebrew/Greek numbering. Use whenever you write, translate, check or link a Scripture reference ("John 3:16", "Пс. 22:1", "Ин. 3:16") in docs, UI copy, tests, commit/PR text, articles or chat, or when the user asks for a reference "in Russian", "in English", "bilingual", or "with a link".
---

# Bible references (English · Русский)

Scripture references look simple but the numbering differs between traditions: Psalm 23 is
**Пс. 22** in the Synodal Bible, Joel 2:28 is **Hebrew 3:1**, Malachi 4:1 is **Hebrew 3:19**,
Romans 16:25–27 is **Рим. 14:24–26**. Never convert numbers from memory — run the helper, which
uses the bundled maps in `data/` (taken from the Hebrew Bible Reader app: STEPBible TVTMS for
English↔Hebrew/Greek, Copenhagen Alliance `rsc.json` for Russian↔original) and real English and
Russian verse counts. Works in any folder; needs only Node.

## 1. Resolve the reference

```bash
node ~/.claude/skills/bible-refs/bibleref.mjs "<ref>[; <ref> ...]" [--from en|ru|heb] [--json]
```

- **Input numbering** is auto-detected: Cyrillic → Russian Synodal, otherwise English.
  Use `--from heb` for a Hebrew (Masoretic) / Greek reference, `--from en` for a Russian-named
  book cited in English numbering.
- Accepts full names, common abbreviations and ordinals in both languages: `Ps 23:1-3`,
  `1 Kgs 4:21`, `First Corinthians 13:4`, `Пс 22,1`, `3 Цар. 4:21`, `Первое послание к Коринфянам 13`,
  `Иисуса Навина 1:9`. Lists: `Rom 8:28, 31-39; 12:1-2` (a bare `; 12:1` continues the book).
- **Russian kings books follow the Synodal convention**: 1–2 Цар = 1–2 Samuel, 3–4 Цар = 1–2 Kings.
  `1Сам`/`2Сам` (modern translations) are also accepted as Samuel.
- A whole chapter (`Ps 23`) is mapped verse by verse, so `Пс 9` → `Psalms 9–10`.
- Exit code 1 with `ERROR` lines when a book is unknown, a verse does not exist in that numbering,
  or a range crosses chapters (split it: `Joel 2:28-32; 3:1-5`). Report the error to the user —
  don't guess a replacement.
- Windows: `node "$HOME\.claude\skills\bible-refs\bibleref.mjs" "<ref>"` (PowerShell) or
  `node "%USERPROFILE%\.claude\skills\bible-refs\bibleref.mjs" "<ref>"` (cmd).
- Links default to `https://bible.moedim.dev`; set `BIBLE_REFS_SITE` to point them elsewhere
  (same `/<Book>/<C>/<V>?lang=ru` path shape).

Output (text; `--json` gives the same fields plus `markdown.en|ru|enShort|ruShort`):

```
Input     Пс 22:1  (Russian Synodal numbering)
English   Psalm 23:1   |  Ps 23:1
Russian   Псалтырь 22:1   |  Пс. 22:1
Original  Hebrew 23:1
Link EN   https://bible.moedim.dev/Psalms/23/1
Link RU   https://bible.moedim.dev/Psalms/23/1?lang=ru
Note      Russian Synodal numbering differs from English here.
```

## 2. Pick the form for the audience

| Audience / place | Use | Example |
|---|---|---|
| English prose, docs, PR text | English full, en dash ranges | Psalm 23:1–3 |
| English notes, tables, tight UI | English short (SBL style) | Ps 23:1–3 |
| Russian prose | Russian full (app's Synodal title) | Псалтырь 22:1–3 |
| Russian notes, tables | Russian short, with period | Пс. 22:1–3 |
| Bilingual | English first, Russian in parentheses | Psalm 23:1 (Пс. 22:1) |
| Hebrew-text discussion | add the original when it differs | Joel 2:28 (Heb. 3:1) |

Formatting rules (both languages):
- Chapter and verse separated by a **colon**; ranges with an **en dash** `–` in prose
  (hyphen `-` only inside URLs); lists of verses with `, `; separate chapters/books with `; `.
- Russian short forms take a period (`Ин.`, `1 Кор.`) except `Иов`; put a no-break space
  (U+00A0) between the abbreviation and the number in typeset Russian text (`Ин. 3:16`).
- Psalms: "Psalm 23" for one psalm, "Psalms 9–10" for several; Russian is always "Псалтырь"/"Пс.".
- Book titles: English catalog names without a leading "The"; Russian = the Synodal titles in
  `data/books.json` (the helper prints both).
- When numbers differ between traditions **and the reader could look either one up**, show both
  (`Psalm 51:1 (Пс. 50:3)`); otherwise give only the audience's numbering.

## 3. Links into the Hebrew Bible Reader

- Path: `https://bible.moedim.dev/<Book-Slug>/<chapter>[/<verses>]`, slug = English title without
  "The", spaces → hyphens (`1-Kings`, `Song-of-Solomon`, `Psalms`). Verses: `1-3`, `28,31-39`.
- **Paths always use English numbering, even for Russian readers**; add `?lang=ru` to open the
  Russian text. So `Пс. 22:1` links to `/Psalms/23/1?lang=ru` — never `/Psalms/22/1`.
- One chapter per link. A reference spanning chapters (in English numbering) gets one link per
  chapter; the helper notes when its link covers only the first chapter.
- Markdown: `[Пс. 22:1](https://bible.moedim.dev/Psalms/23/1?lang=ru)`;
  HTML: `<a href="https://bible.moedim.dev/Psalms/23/1?lang=ru" lang="ru">Пс. 22:1</a>`.
- Inside the bible-app repo itself, app code should not hand-build these: use `placeLabel` /
  `placePath` (`src/utils/bookmarks.ts`), `chapterPath` (`src/utils/seo.ts`) and `russianBookName`
  (`src/utils/bookCatalog.ts`).

## 4. Before you finish

- Every reference you wrote went through the helper (or was copied from its output).
- Any `Note` lines (numbering differs / no counterpart / partial link) were handled: dual
  numbering shown where it matters, extra links added, or the gap stated in the text.
- Quoting verse text: take it from a real source (in the bible-app repo: `data/texts/en-*-wl.txt`
  for ESV, `ru-*-wl.txt` for Synodal; elsewhere the reader link) at the verse the helper gave for
  that language — not from memory. The skill bundles no Bible text.

## Known numbering differences (for orientation only — always run the helper)

| English | Russian Synodal | Hebrew/Greek |
|---|---|---|
| Psalms 10–147 (most) | one lower: Ps 23 = Пс. 22; Ps 119 = Пс. 118 | as English (+1 verse where a heading is numbered) |
| Psalm 9–10 | Пс. 9 (9:22–39 = Ps 10) | 9–10 |
| Psalm 147:1–11 / 147:12–20 | Пс. 146 / Пс. 147 | 147 |
| Joel 2:28–32; 3 | Иоил. 2:28–32; 3 | Joel 3:1–5; 4 |
| Malachi 4:1–6 | Мал. 4:1–6 | Mal 3:19–24 |
| 1 Kings 4:21–34 | 3 Цар. 4:21–34 | 1 Kgs 5:1–14 |
| Song 6:13 | Песн. 7:1 | Song 7:1 |
| Romans 16:25–27 | Рим. 14:24–26 | Rom 16:25–27 |
| 2 Corinthians 13:12–14 | 2 Кор. 13:12–13 | 2 Cor 13:12–13 |

Details (in the bible-app repo): `reports/russian-versification.md`, README "Verse numbering".

## Refreshing the data

The data is a snapshot of the bible-app repo (date in `data/*.json` → `generated`). After the
app's book names, versification maps or texts change, run from anywhere:

```bash
node ~/.claude/skills/bible-refs/build-data.mjs <path-to-bible-app>
```

Licences and attribution of the bundled data: `NOTICE.md`.
