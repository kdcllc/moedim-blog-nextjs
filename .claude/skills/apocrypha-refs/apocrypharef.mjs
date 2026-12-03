#!/usr/bin/env node
// Apocrypha reference helper for the apocrypha-refs skill. Node only, no dependencies.
//
//   node .claude/skills/apocrypha-refs/apocrypharef.mjs "<reference>[; <reference>...]" [--json]
//
// Separate several references with ";" inside one quoted argument. Several positional arguments are joined with a space
// (so an unquoted `Sir 24:8` still works). Unknown options and an empty reference list print usage and exit 2.
// Resolves each reference with the site's own finder (app/lib/scripture/apocrypha.mjs), so the labels
// and Bible Gateway (NRSVue) links match what moedim.dev renders. Exit 0 = all resolved, 1 = any ERROR, 2 = usage.

import { APOCRYPHA, apocryphaUrl, findApocryphaRefs } from '../../../app/lib/scripture/apocrypha.mjs';

const USAGE = 'Usage: node .claude/skills/apocrypha-refs/apocrypharef.mjs "<reference>[; <reference>...]" [--json] [--help]';

const args = process.argv.slice(2);
const unknown = args.find((a) => a.startsWith('-') && !['--json', '--help', '-h'].includes(a));
if (args.includes('--help') || args.includes('-h')) {
  console.error(USAGE);
  process.exitCode = 2;
} else if (unknown !== undefined) {
  console.error(`Unknown option "${unknown}"\n${USAGE}`);
  process.exitCode = 2;
} else {
  const json = args.includes('--json');
  const items = args
    .filter((a) => !a.startsWith('-'))
    .join(' ')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  if (items.length === 0) {
    console.error(USAGE);
    process.exitCode = 2;
  } else {
    run(items, json);
  }
}

function place(ref) {
  let text = String(ref.chapter);
  if (ref.chapterEnd !== undefined) text += `–${ref.chapterEnd}`;
  if (ref.verses !== undefined) text += `:${ref.verses.replace(/-/g, '–').replace(/,/g, ', ')}`;
  return text;
}

function resolveItem(item) {
  const refs = findApocryphaRefs(item);
  const ref = refs.length === 1 ? refs[0] : null;
  if (!ref || ref.start !== 0 || ref.end !== item.length) {
    return { input: item, error: `Unknown or unparseable Apocrypha reference "${item}"` };
  }
  const book = APOCRYPHA.find((entry) => entry.name === ref.book);
  const where = place(ref);
  return {
    input: item,
    book: book.name,
    full: `${book.name} ${where}`,
    short: `${book.short} ${where}`,
    url: ref.url ?? apocryphaUrl(book.name, ref.chapter, ref.verses),
  };
}

function run(items, asJson) {
  const results = items.map(resolveItem);
  if (asJson) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      if (r.error) {
        console.log(`ERROR  ${r.error}\n`);
        continue;
      }
      console.log(`Input  ${r.input}`);
      console.log(`Book   ${r.book}`);
      console.log(`Full   ${r.full}`);
      console.log(`Short  ${r.short}`);
      console.log(`Link   ${r.url}`);
      console.log('');
    }
  }
  process.exitCode = results.some((r) => r.error) ? 1 : 0;
}
