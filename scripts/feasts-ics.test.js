'use strict'
// Tests for the feast calendar file: feastsIcs (app/lib/feasts/ics.mjs), the /feasts.ics route and its static wiring.
// Read-only for the repo; no network. ICS_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/feasts-ics.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.ICS_TEST_ROOT ? path.resolve(process.env.ICS_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let feastsIcs
before(async () => {
  ;({ feastsIcs } = await import(pathToFileURL(path.join(ROOT, 'app/lib/feasts/ics.mjs')).href))
})

const unfold = (text) => text.replace(/\r\n /g, '')
const physical = (text) => text.split('\r\n').slice(0, -1) // text ends with CRLF
const events = (text) => unfold(text).split('BEGIN:VEVENT\r\n').slice(1).map((e) => e.split('END:VEVENT')[0])
const prop = (event, name) => {
  const line = event.split('\r\n').find((l) => l.startsWith(name))
  return line ? line.slice(line.indexOf(':') + 1) : undefined
}
const byUid = (text, prefix) => events(text).find((e) => prop(e, 'UID').startsWith(prefix))

describe('feastsIcs: document', () => {
  const ics = () => feastsIcs(2026, 2026)
  test('VCALENDAR header and footer lines', () => {
    const lines = physical(ics())
    assert.deepEqual(lines.slice(0, 6), [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//moedim.dev//Feast Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Moedim Feast Calendar',
    ])
    assert.equal(lines.at(-1), 'END:VCALENDAR')
  })
  test('one VEVENT per feast occurrence; BEGIN/END counts match', () => {
    const text = ics()
    const begins = (text.match(/BEGIN:VEVENT/g) || []).length
    assert.ok(begins >= 10, `got ${begins}`)
    assert.equal((text.match(/END:VEVENT/g) || []).length, begins)
    assert.equal(events(text).length, begins)
  })
  test('Hanukkah 2026: all-day, DTSTART 2026-12-05 and exclusive DTEND 2026-12-13 (8 days)', () => {
    const e = byUid(ics(), 'hanukkah-')
    assert.ok(e)
    assert.equal(prop(e, 'DTSTART;VALUE=DATE'), '20261205')
    assert.equal(prop(e, 'DTEND;VALUE=DATE'), '20261213')
    assert.equal(prop(e, 'UID'), 'hanukkah-20261205@moedim.dev')
  })
  test('single-day feast ends the next day (exclusive DTEND)', () => {
    const e = byUid(ics(), 'passover-')
    assert.equal(prop(e, 'DTSTART;VALUE=DATE'), '20260401')
    assert.equal(prop(e, 'DTEND;VALUE=DATE'), '20260402')
  })
  test('Passover says "Seder at sundown"; every other feast says "Begins at sundown"', () => {
    const all = events(ics())
    for (const e of all) {
      const d = prop(e, 'DESCRIPTION')
      if (prop(e, 'UID').startsWith('passover-')) {
        assert.ok(d.startsWith('Seder at sundown on '), d)
        assert.ok(!d.includes('Begins at sundown'))
      } else {
        assert.ok(d.startsWith('Begins at sundown on '), d)
      }
    }
    assert.ok(all.some((e) => prop(e, 'UID').startsWith('passover-')))
  })
  test('UIDs are unique across a multi-year range', () => {
    const uids = events(feastsIcs(2025, 2030)).map((e) => prop(e, 'UID'))
    assert.ok(uids.length > 40)
    assert.equal(new Set(uids).size, uids.length)
    for (const u of uids) assert.match(u, /^[a-z-]+-\d{8}@moedim\.dev$/)
  })
  test('deterministic: two calls give identical output', () => {
    assert.equal(feastsIcs(2025, 2027), feastsIcs(2025, 2027))
  })
})

describe('feastsIcs: line format', () => {
  let text
  before(() => {
    text = feastsIcs(2026, 2028)
  })
  test('every line ends in CRLF; there is no bare LF or CR', () => {
    assert.ok(text.endsWith('\r\n'))
    assert.ok(!/(?<!\r)\n/.test(text))
    assert.ok(!/\r(?!\n)/.test(text))
  })
  test('every physical line is at most 75 octets', () => {
    for (const line of physical(text)) assert.ok(Buffer.byteLength(line) <= 75, `${Buffer.byteLength(line)}: ${line}`)
  })
  test('precondition: some content lines are folded (continuation lines start with one space)', () => {
    assert.ok(physical(text).some((l) => l.startsWith(' ')))
  })
  test('unfolding restores whole DESCRIPTIONs (reference, summary, non-ASCII dash intact)', () => {
    const e = byUid(feastsIcs(2026, 2026), 'unleavened-bread-')
    assert.equal(
      prop(e, 'DESCRIPTION'),
      'Begins at sundown on Wed\\, 1 Apr 2026. Leviticus 23:6–8. Seven days of eating unleavened bread\\, beginning the day after Passover.',
    )
    assert.ok(Buffer.byteLength(prop(e, 'DESCRIPTION')) > 75)
  })
  test('folding never splits a multibyte character', () => {
    const joined = physical(text).join('\r\n')
    assert.ok(!joined.includes('�'))
    assert.equal(Buffer.from(joined, 'utf8').toString('utf8'), joined)
  })
})

describe('feastsIcs: text escaping (stubbed calendar)', () => {
  let stubIcs
  before(async () => {
    const stub = `
      export const FEASTS = [{ id: 'x', name: 'A;B,C\\\\D', reference: 'Ref', summary: 'one; two, three \\\\ four\\nfive' }];
      export const feastOccurrences = () => [{ id: 'x', start: new Date(Date.UTC(2030, 0, 1)), end: new Date(Date.UTC(2030, 0, 1)) }];
      export const startEvening = () => new Date(Date.UTC(2029, 11, 31));
    `
    const stubUrl = 'data:text/javascript,' + encodeURIComponent(stub)
    const src = read('app/lib/feasts/ics.mjs').replace(/(["'])\.\/calendar\.mjs\1/, JSON.stringify(stubUrl))
    assert.ok(src.includes('data:text/javascript'), 'calendar import replaced')
    ;({ feastsIcs: stubIcs } = await import('data:text/javascript,' + encodeURIComponent(src)))
  })
  test('SUMMARY escapes ; , and backslash', () => {
    const e = events(stubIcs(2030, 2030))[0]
    assert.equal(prop(e, 'SUMMARY'), 'A\\;B\\,C\\\\D')
  })
  test('DESCRIPTION escapes ; , backslash and newline', () => {
    const e = events(stubIcs(2030, 2030))[0]
    assert.ok(prop(e, 'DESCRIPTION').endsWith('one\\; two\\, three \\\\ four\\nfive'), prop(e, 'DESCRIPTION'))
  })
  test('backslash is escaped first (no double escaping of the added backslashes)', () => {
    const e = events(stubIcs(2030, 2030))[0]
    assert.ok(!prop(e, 'SUMMARY').includes('\\\\;'))
  })
})

describe('feastsIcs: ranges', () => {
  test('reversed range gives a calendar with no VEVENT', () => {
    const t = feastsIcs(2027, 2026)
    assert.ok(!t.includes('BEGIN:VEVENT'))
    assert.ok(t.startsWith('BEGIN:VCALENDAR\r\n') && t.endsWith('END:VCALENDAR\r\n'))
  })
  test('non-integer or non-number years give no VEVENT and never throw', () => {
    for (const [a, b] of [[NaN, 2026], [2026, 2026.5], ['2026', '2027'], [undefined, undefined], [null, 2026]]) {
      assert.ok(!feastsIcs(a, b).includes('BEGIN:VEVENT'), String([a, b]))
    }
  })
  test('a single-year range holds only events starting in that Gregorian year', () => {
    for (const e of events(feastsIcs(2026, 2026))) assert.match(prop(e, 'DTSTART;VALUE=DATE'), /^2026/)
  })
})

describe('Route and wiring', () => {
  test('route is force-static, served as text/calendar, and covers y - 1 .. y + 10', () => {
    const src = read('app/feasts.ics/route.ts')
    assert.match(src, /export const dynamic = "force-static"/)
    assert.match(src, /text\/calendar; charset=utf-8/)
    assert.match(src, /feastsIcs\(year - 1, year \+ 10\)/)
    assert.match(src, /export function GET/)
  })
  test('staticwebapp.config.json maps .ics to text/calendar', () => {
    assert.equal(JSON.parse(read('staticwebapp.config.json')).mimeTypes['.ics'], 'text/calendar')
  })
  test('next-sitemap excludes /feasts.ics', () => {
    assert.match(read('next-sitemap.config.js'), /exclude:\s*\[[^\]]*'\/feasts\.ics'/)
  })
  test('the sitemap does not list /feasts.ics', () => {
    assert.ok(!read('public/sitemap-0.xml').includes('feasts.ics'))
  })
  test('the /feasts page links to /feasts.ics', () => {
    assert.match(read('app/feasts/page.tsx'), /href="\/feasts\.ics"/)
  })
})
