---
name: apocrypha-refs
description: Create correct Apocrypha / deuterocanonical references (1–4 Maccabees, Tobit, Judith, Wisdom of Solomon, Sirach, Baruch, 1–2 Esdras, additions to Esther and Daniel, Prayer of Manasseh) — full and SBL short labels plus the exact Bible Gateway NRSVue link moedim.dev renders. Use whenever you write, check or link such a reference ("1 Maccabees 4:52–56", "Sir 24:8") in posts, docs, tests, commit/PR text or chat. Canonical books (Genesis–Revelation) use the bible-refs skill instead.
---

# Apocrypha references

The Hebrew Bible Reader (bible.moedim.dev) has no Apocrypha, so these references link to
**Bible Gateway (NRSVue)** instead. The helper uses the site's own finder
(`app/lib/scripture/apocrypha.mjs`), so labels and links can never drift from what the site renders.
For canonical books use the `bible-refs` skill.

## 1. Resolve the reference

The command below is relative to the repo root (use an absolute script path to run it from any other cwd; needs only Node). Separate several references with `;` inside one quoted argument; unknown options exit 2:

```bash
node .claude/skills/apocrypha-refs/apocrypharef.mjs "<ref>[; <ref> ...]" [--json]
```

- Windows PowerShell: `node .claude\skills\apocrypha-refs\apocrypharef.mjs "<ref>"`; cmd: same path with `\`.
- Several references separated by `;` are resolved one by one.
- Output per item: `Input`, `Book`, `Full`, `Short`, `Link`. `--json` prints an array of
  `{ input, book, full, short, url }` or `{ input, error }`.
- Exit 0 = all resolved, 1 = at least one `ERROR` (report it; don't guess), 2 = usage.

## 2. Accepted forms and the ambiguity rule

- Full names (`1 Maccabees 4:52`, `Wisdom of Solomon 7:26`), aliases (`Additions to Esther`, `Wisdom`,
  `Ecclesiasticus`, `Ben Sira`, `Epistle of Jeremiah`, `Song of the Three Jews`), SBL abbreviations (`1 Esd`, `2 Esd`, `Tob`, `Jdt`,
  `Add Esth`, `Wis`, `Sir`, `Bar`, `Ep Jer`, `Pr Azar`, `Sus`, `Bel`, `Pr Man`, `1 Macc` … `4 Macc`, also
  `1 Mac` … `4 Mac`), each with an optional `.` after it (`1 Macc. 4:59`), Roman numerals for numbered books.
- Ranges and lists: `4:52-56,59` (hyphens in input become en dashes in labels).
- **Ambiguity rule**: abbreviations and single-word names (`Tobit`, `Judith`, `Sirach`, `Baruch`,
  `Susanna`) need chapter:verse; `Judith 4` is an ERROR. Numbered full names and multi-word names
  may stand with a chapter only (`1 Maccabees 4`, `Wisdom of Solomon 7`).
- **One-chapter books** (Letter of Jeremiah, Prayer of Azariah, Susanna, Bel and the Dragon, Prayer of
  Manasseh): after an abbreviation or multi-word name a bare number is a verse in chapter 1 —
  `Sus 45` is Susanna 1:45; `Susanna 45` (single-word name) is an ERROR. Chapters must exist
  (`1 Maccabees 17:1` is an ERROR; 1 Maccabees has 16).

## 3. House forms

| Place | Use | Example |
|---|---|---|
| Prose, docs, PR text | full name, en dash ranges | 1 Maccabees 4:52–56, 59 |
| Notes, tables, tight UI | SBL abbreviation | 1 Macc 4:52–56 |

Chapter and verse separated by a colon; ranges with an en dash `–` (hyphen only inside URLs);
verse lists with `, `; separate references with `; `. Copy `Full` / `Short` from the helper.

## 4. Link format

`https://www.biblegateway.com/passage/?search=<Book chapter:verses, URL-encoded>&version=NRSVUE`,
e.g. `…search=1%20Maccabees%204%3A52-56%2C59&version=NRSVUE`. bible.moedim.dev has no Apocrypha, so
these never link there. A chapter range links its first chapter.

## 5. Posts are auto-linked

Post text in `posts/*.md` is linked at render time, so a post normally needs **no hand-written
link**: write the reference in house form and the site adds the Bible Gateway link. Hand-write a
link (Markdown `[1 Maccabees 4:52–56](<Link>)`) only outside rendered posts, using the helper's `Link`.

## 6. Before you finish

- Every Apocrypha reference you wrote went through the helper (or was copied from its output).
- No `ERROR` lines are left unresolved.
- Prose uses full names, notes/tables use SBL abbreviations, ranges use en dashes.
- Quoting verse text: take it from a real source, not memory. The skill bundles and quotes no Bible text.
