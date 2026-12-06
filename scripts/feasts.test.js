'use strict'
// Tests for the feast calendar: pure module (app/lib/feasts/calendar.mjs) against an @hebcal/core oracle table, post curation,
// the UpcomingFeasts client component (transpiled and server-rendered with stubbed next/link), and static wiring
// (/feasts page, NavLinks, sitemap, feed).
// Read-only for the repo; no network. FEASTS_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/feasts.test.js
const { test, describe, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('node:child_process')

const STARTED = Date.now()
const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.FEASTS_TEST_ROOT ? path.resolve(process.env.FEASTS_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
// typescript, gray-matter and react always come from the real repo so copies need nothing extra.
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
// Draft rule: the one contract in app/lib/posts/draft.mjs (never hand-copied). Drafts are excluded from every published output.
const { isDraft } = require(path.join(REAL_ROOT, 'app/lib/posts/draft.mjs'))

const gitStatus = () => {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: REAL_ROOT, encoding: 'utf8' })
  return r.status === 0 ? r.stdout : null
}
let gitBefore
let cal
let scripture
before(async () => {
  gitBefore = gitStatus()
  cal = await import(pathToFileURL(path.join(ROOT, 'app/lib/feasts/calendar.mjs')).href)
  scripture = await import(pathToFileURL(path.join(ROOT, 'app/lib/scripture/scripture.mjs')).href)
})
after(() => {
  assert.equal(gitStatus(), gitBefore, 'the run must not change git status')
  assert.ok(Date.now() - STARTED < 30000, 'the run must take < 30 s')
})

// ---------------------------------------------------------------- Oracle
// Generated once with @hebcal/core@6.16.1 (scratch dir outside the repo; `npm i @hebcal/core@6.16.1`):
//   import { HDate } from '@hebcal/core'
//   const F = [['passover',1,14],['unleavened-bread',1,15],['firstfruits',1,16],['shavuot',3,6],['yom-teruah',7,1],
//              ['yom-kippur',7,10],['sukkot',7,15],['shemini-atzeret',7,22],['hanukkah',9,25],['purim',12,14]]
//   for (let y = 2000; y <= 2040; y++) out[y] = F.map(([id, m, d]) => {
//     const hy = (m < 7 || id === 'purim') ? y + 3760 : y + 3761            // Hebrew year the feast falls in
//     const mm = id === 'purim' && HDate.isLeapYear(hy) ? 13 : m            // Purim is in Adar II in a leap year
//     const g = new HDate(d, mm, hy).greg(); return `${g.getFullYear()}-${pad(g.getMonth()+1)}-${pad(g.getDate())}`
//   }).join(' ')
// Value: the start date of each feast in FEASTS order, per Gregorian year.
const ORACLE_ORDER = ['passover', 'unleavened-bread', 'firstfruits', 'shavuot', 'yom-teruah', 'yom-kippur', 'sukkot', 'shemini-atzeret', 'hanukkah', 'purim']
const ORACLE = {
  2000: "2000-04-19 2000-04-20 2000-04-21 2000-06-09 2000-09-30 2000-10-09 2000-10-14 2000-10-21 2000-12-22 2000-03-21",
  2001: "2001-04-07 2001-04-08 2001-04-09 2001-05-28 2001-09-18 2001-09-27 2001-10-02 2001-10-09 2001-12-10 2001-03-09",
  2002: "2002-03-27 2002-03-28 2002-03-29 2002-05-17 2002-09-07 2002-09-16 2002-09-21 2002-09-28 2002-11-30 2002-02-26",
  2003: "2003-04-16 2003-04-17 2003-04-18 2003-06-06 2003-09-27 2003-10-06 2003-10-11 2003-10-18 2003-12-20 2003-03-18",
  2004: "2004-04-05 2004-04-06 2004-04-07 2004-05-26 2004-09-16 2004-09-25 2004-09-30 2004-10-07 2004-12-08 2004-03-07",
  2005: "2005-04-23 2005-04-24 2005-04-25 2005-06-13 2005-10-04 2005-10-13 2005-10-18 2005-10-25 2005-12-26 2005-03-25",
  2006: "2006-04-12 2006-04-13 2006-04-14 2006-06-02 2006-09-23 2006-10-02 2006-10-07 2006-10-14 2006-12-16 2006-03-14",
  2007: "2007-04-02 2007-04-03 2007-04-04 2007-05-23 2007-09-13 2007-09-22 2007-09-27 2007-10-04 2007-12-05 2007-03-04",
  2008: "2008-04-19 2008-04-20 2008-04-21 2008-06-09 2008-09-30 2008-10-09 2008-10-14 2008-10-21 2008-12-22 2008-03-21",
  2009: "2009-04-08 2009-04-09 2009-04-10 2009-05-29 2009-09-19 2009-09-28 2009-10-03 2009-10-10 2009-12-12 2009-03-10",
  2010: "2010-03-29 2010-03-30 2010-03-31 2010-05-19 2010-09-09 2010-09-18 2010-09-23 2010-09-30 2010-12-02 2010-02-28",
  2011: "2011-04-18 2011-04-19 2011-04-20 2011-06-08 2011-09-29 2011-10-08 2011-10-13 2011-10-20 2011-12-21 2011-03-20",
  2012: "2012-04-06 2012-04-07 2012-04-08 2012-05-27 2012-09-17 2012-09-26 2012-10-01 2012-10-08 2012-12-09 2012-03-08",
  2013: "2013-03-25 2013-03-26 2013-03-27 2013-05-15 2013-09-05 2013-09-14 2013-09-19 2013-09-26 2013-11-28 2013-02-24",
  2014: "2014-04-14 2014-04-15 2014-04-16 2014-06-04 2014-09-25 2014-10-04 2014-10-09 2014-10-16 2014-12-17 2014-03-16",
  2015: "2015-04-03 2015-04-04 2015-04-05 2015-05-24 2015-09-14 2015-09-23 2015-09-28 2015-10-05 2015-12-07 2015-03-05",
  2016: "2016-04-22 2016-04-23 2016-04-24 2016-06-12 2016-10-03 2016-10-12 2016-10-17 2016-10-24 2016-12-25 2016-03-24",
  2017: "2017-04-10 2017-04-11 2017-04-12 2017-05-31 2017-09-21 2017-09-30 2017-10-05 2017-10-12 2017-12-13 2017-03-12",
  2018: "2018-03-30 2018-03-31 2018-04-01 2018-05-20 2018-09-10 2018-09-19 2018-09-24 2018-10-01 2018-12-03 2018-03-01",
  2019: "2019-04-19 2019-04-20 2019-04-21 2019-06-09 2019-09-30 2019-10-09 2019-10-14 2019-10-21 2019-12-23 2019-03-21",
  2020: "2020-04-08 2020-04-09 2020-04-10 2020-05-29 2020-09-19 2020-09-28 2020-10-03 2020-10-10 2020-12-11 2020-03-10",
  2021: "2021-03-27 2021-03-28 2021-03-29 2021-05-17 2021-09-07 2021-09-16 2021-09-21 2021-09-28 2021-11-29 2021-02-26",
  2022: "2022-04-15 2022-04-16 2022-04-17 2022-06-05 2022-09-26 2022-10-05 2022-10-10 2022-10-17 2022-12-19 2022-03-17",
  2023: "2023-04-05 2023-04-06 2023-04-07 2023-05-26 2023-09-16 2023-09-25 2023-09-30 2023-10-07 2023-12-08 2023-03-07",
  2024: "2024-04-22 2024-04-23 2024-04-24 2024-06-12 2024-10-03 2024-10-12 2024-10-17 2024-10-24 2024-12-26 2024-03-24",
  2025: "2025-04-12 2025-04-13 2025-04-14 2025-06-02 2025-09-23 2025-10-02 2025-10-07 2025-10-14 2025-12-15 2025-03-14",
  2026: "2026-04-01 2026-04-02 2026-04-03 2026-05-22 2026-09-12 2026-09-21 2026-09-26 2026-10-03 2026-12-05 2026-03-03",
  2027: "2027-04-21 2027-04-22 2027-04-23 2027-06-11 2027-10-02 2027-10-11 2027-10-16 2027-10-23 2027-12-25 2027-03-23",
  2028: "2028-04-10 2028-04-11 2028-04-12 2028-05-31 2028-09-21 2028-09-30 2028-10-05 2028-10-12 2028-12-13 2028-03-12",
  2029: "2029-03-30 2029-03-31 2029-04-01 2029-05-20 2029-09-10 2029-09-19 2029-09-24 2029-10-01 2029-12-02 2029-03-01",
  2030: "2030-04-17 2030-04-18 2030-04-19 2030-06-07 2030-09-28 2030-10-07 2030-10-12 2030-10-19 2030-12-21 2030-03-19",
  2031: "2031-04-07 2031-04-08 2031-04-09 2031-05-28 2031-09-18 2031-09-27 2031-10-02 2031-10-09 2031-12-10 2031-03-09",
  2032: "2032-03-26 2032-03-27 2032-03-28 2032-05-16 2032-09-06 2032-09-15 2032-09-20 2032-09-27 2032-11-28 2032-02-26",
  2033: "2033-04-13 2033-04-14 2033-04-15 2033-06-03 2033-09-24 2033-10-03 2033-10-08 2033-10-15 2033-12-17 2033-03-15",
  2034: "2034-04-03 2034-04-04 2034-04-05 2034-05-24 2034-09-14 2034-09-23 2034-09-28 2034-10-05 2034-12-07 2034-03-05",
  2035: "2035-04-23 2035-04-24 2035-04-25 2035-06-13 2035-10-04 2035-10-13 2035-10-18 2035-10-25 2035-12-26 2035-03-25",
  2036: "2036-04-11 2036-04-12 2036-04-13 2036-06-01 2036-09-22 2036-10-01 2036-10-06 2036-10-13 2036-12-14 2036-03-13",
  2037: "2037-03-30 2037-03-31 2037-04-01 2037-05-20 2037-09-10 2037-09-19 2037-09-24 2037-10-01 2037-12-03 2037-03-01",
  2038: "2038-04-19 2038-04-20 2038-04-21 2038-06-09 2038-09-30 2038-10-09 2038-10-14 2038-10-21 2038-12-22 2038-03-21",
  2039: "2039-04-08 2039-04-09 2039-04-10 2039-05-29 2039-09-19 2039-09-28 2039-10-03 2039-10-10 2039-12-12 2039-03-10",
  2040: "2040-03-28 2040-03-29 2040-03-30 2040-05-18 2040-09-08 2040-09-17 2040-09-22 2040-09-29 2040-11-30 2040-02-28",
}
// Hebrew year facts from the same oracle: length in days, and the Gregorian date of 1 Tishrei (the year start).
const YEAR_LENGTH = { 5775: 354, 5776: 385, 5777: 353, 5782: 384, 5783: 355, 5784: 383 }
const ROSH_HASHANAH = { 5775: '2014-09-25', 5776: '2015-09-14', 5777: '2016-10-03', 5782: '2021-09-07', 5783: '2022-09-26', 5784: '2023-09-16', 5785: '2024-10-03' }
// days per month (index 0 = Nisan ... 6 = Tishrei, 7 = Cheshvan, 8 = Kislev, ..., 11 = Adar / Adar I, 12 = Adar II)
const MONTH_DAYS = {
  5777: [30, 29, 30, 29, 30, 29, 30, 29, 29, 29, 30, 29],
  5775: [30, 29, 30, 29, 30, 29, 30, 29, 30, 29, 30, 29],
  5783: [30, 29, 30, 29, 30, 29, 30, 30, 30, 29, 30, 29],
  5784: [30, 29, 30, 29, 30, 29, 30, 29, 29, 29, 30, 30, 29],
  5782: [30, 29, 30, 29, 30, 29, 30, 29, 30, 29, 30, 30, 29],
  5776: [30, 29, 30, 29, 30, 29, 30, 30, 30, 29, 30, 30, 29],
}
const LEAP_YEARS_5775_5800 = [5776, 5779, 5782, 5784, 5787, 5790, 5793, 5795, 5798]

const DAY = 86400000
const ymdUTC = (d) => d.toISOString().slice(0, 10)
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d))
const local = (y, m, d) => new Date(y, m - 1, d) // a reader's local calendar day
const g = (hy, m, d) => cal.hebrewToGregorian(hy, m, d)

// ---------------------------------------------------------------- Calendar: oracle
describe('feastOccurrences vs @hebcal/core oracle (2000-2040)', () => {
  test('the oracle covers 41 years of 10 feasts', () => {
    assert.equal(Object.keys(ORACLE).length, 41)
    for (const row of Object.values(ORACLE)) assert.equal(row.split(' ').length, 10)
  })

  for (let year = 2000; year <= 2040; year++) {
    test(`${year}: every feast starts on the oracle date`, () => {
      const expected = Object.fromEntries(ORACLE[year].split(' ').map((date, i) => [ORACLE_ORDER[i], date]))
      const found = cal.feastOccurrences(year)
      assert.equal(found.length, 10)
      assert.deepEqual(Object.fromEntries(found.map((o) => [o.id, ymdUTC(o.start)])), expected)
    })
  }

  test('start dates are UTC midnight, end = start + (days - 1), sorted by start', () => {
    for (let year = 2000; year <= 2040; year++) {
      const found = cal.feastOccurrences(year)
      for (const o of found) {
        const f = cal.FEASTS.find((x) => x.id === o.id)
        assert.equal(o.start.getTime() % DAY, 0, `${year} ${o.id} start`)
        assert.equal(o.end.getTime() - o.start.getTime(), (f.days - 1) * DAY, `${year} ${o.id} end`)
      }
      const starts = found.map((o) => o.start.getTime())
      assert.deepEqual(starts, [...starts].sort((a, b) => a - b), `${year} sorted`)
    }
  })

  test('hebrewYear: spring feasts and Purim in year+3760, autumn feasts and Hanukkah in year+3761', () => {
    const byId = Object.fromEntries(cal.feastOccurrences(2026).map((o) => [o.id, o.hebrewYear]))
    for (const id of ['passover', 'unleavened-bread', 'firstfruits', 'shavuot', 'purim']) assert.equal(byId[id], 5786, id)
    for (const id of ['yom-teruah', 'yom-kippur', 'sukkot', 'shemini-atzeret', 'hanukkah']) assert.equal(byId[id], 5787, id)
  })

  test('Purim moves to Adar II in a Hebrew leap year (2024, 5784) and stays in Adar otherwise (2025, 5785)', () => {
    const purim = (y) => ymdUTC(cal.feastOccurrences(y).find((o) => o.id === 'purim').start)
    assert.equal(purim(2024), '2024-03-24') // Adar II 14; Adar I 14 would be 2024-02-23
    assert.equal(purim(2025), '2025-03-14')
  })

  test('boundaries and invalid input', () => {
    assert.equal(cal.feastOccurrences(1900).length, 10)
    assert.equal(cal.feastOccurrences(2200).length, 10)
    for (const bad of [1899, 2201, -5, NaN, Infinity, 2026.5, '2026', null, undefined, {}, []]) assert.deepEqual(cal.feastOccurrences(bad), [], String(bad))
  })
})

// ---------------------------------------------------------------- Calendar: hebrewToGregorian
describe('hebrewToGregorian', () => {
  test('1 Tishrei dates match the oracle', () => {
    for (const [hy, date] of Object.entries(ROSH_HASHANAH)) assert.equal(ymdUTC(g(+hy, 7, 1)), date, hy)
  })

  test('year lengths 353, 354, 355, 383, 384, 385 (dehiyyah postponements and leap months)', () => {
    for (const [hy, len] of Object.entries(YEAR_LENGTH)) {
      const days = (g(+hy + 1, 7, 1).getTime() - g(+hy, 7, 1).getTime()) / DAY
      assert.equal(days, len, `year ${hy}`)
    }
    assert.deepEqual(new Set(Object.values(YEAR_LENGTH)), new Set([353, 354, 355, 383, 384, 385]))
  })

  test('month lengths per year type (Cheshvan/Kislev vary, Adar I has 30 days)', () => {
    for (const [hy, lengths] of Object.entries(MONTH_DAYS)) {
      lengths.forEach((len, i) => {
        const month = i + 1
        assert.ok(g(+hy, month, len) instanceof Date, `${hy}-${month}-${len} valid`)
        assert.equal(g(+hy, month, len + 1), null, `${hy}-${month}-${len + 1} invalid`)
      })
    }
  })

  test('leap year: Adar I (month 12) runs 30 days, Adar II (13) follows it', () => {
    assert.equal(ymdUTC(g(5784, 12, 1)), '2024-02-10')
    assert.equal(ymdUTC(g(5784, 12, 30)), '2024-03-10')
    assert.equal(ymdUTC(g(5784, 13, 1)), '2024-03-11')
    assert.equal(ymdUTC(g(5784, 13, 14)), '2024-03-24')
    assert.equal(ymdUTC(g(5784, 13, 29)), '2024-04-08')
    assert.equal(ymdUTC(g(5784, 1, 1)), '2024-04-09')
    assert.equal(g(5784, 13, 30), null)
  })

  test('non-leap year: no Adar II; Adar has 29 days', () => {
    assert.equal(g(5785, 13, 1), null)
    assert.equal(ymdUTC(g(5785, 12, 14)), '2025-03-14')
    assert.ok(g(5785, 12, 29))
    assert.equal(g(5785, 12, 30), null)
  })

  test('returns null for out-of-range years, months, days and non-integers; never throws', () => {
    const bad = [
      [5659, 1, 1], [5962, 1, 1], [5660.5, 1, 1], [5785, 0, 1], [5785, 14, 1], [5785, 1, 0], [5785, 1, 31], [5785, 2, 30],
      ['5785', 1, 1], [5785, '1', 1], [5785, 1, '1'], [NaN, 1, 1], [5785, NaN, 1], [5785, 1, NaN], [Infinity, 1, 1],
      [null, null, null], [undefined, undefined, undefined], [{}, [], 1],
    ]
    for (const args of bad) assert.equal(cal.hebrewToGregorian(...args), null, JSON.stringify(args))
    assert.equal(cal.hebrewToGregorian(), null)
  })

  test('the supported range edges convert', () => {
    assert.ok(g(5660, 7, 1) instanceof Date)
    assert.ok(g(5961, 7, 1) instanceof Date)
  })
})

describe('isLeapYear', () => {
  test('matches the 19-year cycle (7 leap years per cycle)', () => {
    const found = []
    for (let y = 5775; y <= 5800; y++) if (cal.isLeapYear(y)) found.push(y)
    assert.deepEqual(found, LEAP_YEARS_5775_5800)
  })
  test('exactly 7 leap years in any 19 consecutive years', () => {
    for (const start of [5660, 5700, 5784, 5900]) {
      let n = 0
      for (let y = start; y < start + 19; y++) if (cal.isLeapYear(y)) n++
      assert.equal(n, 7, String(start))
    }
  })
})

// ---------------------------------------------------------------- FEASTS and curation
describe('FEASTS', () => {
  const spec = [
    ['passover', 1, 14, 1, 'appointed', 'Leviticus 23:5'],
    ['unleavened-bread', 1, 15, 7, 'appointed', 'Leviticus 23:6–8'],
    ['firstfruits', 1, 16, 1, 'appointed', 'Leviticus 23:9–14'],
    ['shavuot', 3, 6, 1, 'appointed', 'Leviticus 23:15–21'],
    ['yom-teruah', 7, 1, 1, 'appointed', 'Leviticus 23:23–25'],
    ['yom-kippur', 7, 10, 1, 'appointed', 'Leviticus 23:26–32'],
    ['sukkot', 7, 15, 7, 'appointed', 'Leviticus 23:33–43'],
    ['shemini-atzeret', 7, 22, 1, 'appointed', 'Leviticus 23:36'],
    ['hanukkah', 9, 25, 8, 'other', 'John 10:22'],
    ['purim', 12, 14, 1, 'other', 'Esther 9:20–22'],
  ]
  test('ids, order, months, days, lengths, groups and references', () => {
    assert.deepEqual(
      cal.FEASTS.map((f) => [f.id, f.month, f.day, f.days, f.group, f.reference]),
      spec,
    )
  })
  test('every feast has a name, a Hebrew-script name (with niqqud-free letters), a summary and an evening', () => {
    for (const f of cal.FEASTS) {
      assert.ok(f.name.length > 3 && f.summary.length > 20, f.id)
      assert.match(f.hebrewName, /^[א-ת ]+$/, `${f.id} hebrewName`)
      assert.ok(f.evening === 'of' || f.evening === 'before', f.id)
    }
  })
  test('evening: Passover is "of", every other feast is "before"', () => {
    for (const f of cal.FEASTS) assert.equal(f.evening, f.id === 'passover' ? 'of' : 'before', f.id)
  })
  test('the list, each feast and each postSlugs are frozen', () => {
    assert.ok(Object.isFrozen(cal.FEASTS))
    for (const f of cal.FEASTS) assert.ok(Object.isFrozen(f) && Object.isFrozen(f.postSlugs), f.id)
  })
  test('postSlugs mapping', () => {
    const map = Object.fromEntries(cal.FEASTS.filter((f) => f.postSlugs.length).map((f) => [f.id, [...f.postSlugs]]))
    assert.deepEqual(map, {
      passover: ['messianic-perspectives-passover-2017'],
      'yom-kippur': ['yom_kippur_and_messiah_of_israel'],
      sukkot: ['sukkot'],
      hanukkah: ['hanukkah-feast-of-dedication', 'story_of_hanukkah'],
    })
  })
})

describe('post curation', () => {
  const postsDir = () => path.join(ROOT, 'posts')
  const postSlugsOnDisk = () => fs.readdirSync(postsDir()).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''))
  // Drafts are not on any feast page, so the 'listed under that feast' rule applies to published posts only.
  const publishedSlugsOnDisk = () => postSlugsOnDisk().filter((s) => !isDraft(matter(fs.readFileSync(path.join(postsDir(), `${s}.md`), 'utf8')).data))

  test('every postSlugs entry and APPOINTED_TIMES_POST exist in posts/', () => {
    const onDisk = new Set(postSlugsOnDisk())
    assert.equal(cal.APPOINTED_TIMES_POST, 'messianic-perspectives-the-lords-appointed-times')
    assert.ok(onDisk.has(cal.APPOINTED_TIMES_POST))
    for (const f of cal.FEASTS) for (const slug of f.postSlugs) assert.ok(onDisk.has(slug), `${f.id}: ${slug}`)
  })

  test('every post naming a feast in its tags or slug is listed under that feast', () => {
    const keywords = [
      ['passover', /passover|pesach/],
      ['sukkot', /sukkot|tabernacles|booths/],
      ['yom-kippur', /yom[ _-]kippur|day[ _-]of[ _-]atonement/],
      ['hanukkah', /hanukkah|chanukah/],
      ['shavuot', /shavuot|feast[ _-]of[ _-]weeks|pentecost/],
      ['purim', /purim/],
      ['yom-teruah', /rosh[ _-]hashanah|yom[ _-]teruah|trumpets/],
    ]
    const missing = []
    for (const slug of publishedSlugsOnDisk()) {
      const data = matter(fs.readFileSync(path.join(postsDir(), `${slug}.md`), 'utf8')).data
      const raw = data.tags || data.tag || ''
      const tags = typeof raw === 'string' ? raw.split(',').map((t) => t.trim().toLowerCase()) : []
      for (const [id, re] of keywords) {
        const named = re.test(slug.toLowerCase()) || tags.some((t) => re.test(t))
        if (named && !cal.FEASTS.find((f) => f.id === id).postSlugs.includes(slug)) missing.push(`${slug} -> ${id}`)
      }
    }
    assert.deepEqual(missing, [])
  })

  test('the Appointed Times feed item has exactly the post\'s five tags as <category> lines', () => {
    const slug = cal.APPOINTED_TIMES_POST
    const data = matter(fs.readFileSync(path.join(postsDir(), `${slug}.md`), 'utf8')).data
    const tags = (data.tags || data.tag).split(',').map((t) => t.trim()).filter(Boolean)
    assert.equal(tags.length, 5)
    const feed = read('public/feed.xml')
    const items = feed.split('<item>').slice(1)
    const item = items.find((i) => i.includes(`/posts/${slug}</guid>`))
    assert.ok(item, 'item present in public/feed.xml')
    const cats = [...item.matchAll(/<category><!\[CDATA\[(.*?)\]\]><\/category>/g)].map((m) => m[1])
    assert.deepEqual(cats, tags)
  })
})

// ---------------------------------------------------------------- upcomingFeasts
describe('upcomingFeasts', () => {
  const ids = (list) => list.map((x) => x.id)

  test('after the last feast of a year: the next year\'s feasts follow (year rollover), in date order', () => {
    const out = cal.upcomingFeasts(local(2026, 12, 30), 12)
    assert.equal(out.length, 12)
    assert.equal(out[0].id, 'purim')
    assert.equal(ymdUTC(out[0].start), ORACLE[2027].split(' ')[9])
    assert.ok(out.every((o) => o.start.getTime() > local(2026, 12, 30).getTime() - 2 * DAY || o.inProgress))
    const starts = out.map((o) => o.start.getTime())
    assert.deepEqual(starts, [...starts].sort((a, b) => a - b))
    assert.deepEqual(ids(out.slice(0, 4)), ['purim', 'passover', 'unleavened-bread', 'firstfruits'])
    assert.equal(out[0].daysUntil, Math.round((utc(2027, 3, 23).getTime() - Date.UTC(2026, 11, 30)) / DAY))
  })

  test('late December itself (31 Dec) rolls over to the following year', () => {
    const out = cal.upcomingFeasts(local(2039, 12, 31), 3)
    assert.deepEqual(out.map((o) => ymdUTC(o.start)).map((d) => d.slice(0, 4)), ['2040', '2040', '2040'])
    assert.equal(ymdUTC(out[0].start), ORACLE[2040].split(' ')[9])
  })

  test('a feast in progress is included with daysUntil 0 and inProgress true', () => {
    const sukkot = ORACLE[2026].split(' ')[6] // 2026-09-26 (7 days)
    const [y, m, d] = sukkot.split('-').map(Number)
    const out = cal.upcomingFeasts(local(y, m, d + 2), 3)
    assert.equal(out[0].id, 'sukkot')
    assert.equal(out[0].inProgress, true)
    assert.equal(out[0].daysUntil, 0)
  })

  test('on the first day the feast is not "in progress" (daysUntil 0); on its last day it is still listed; the next day it is gone', () => {
    const [y, m, d] = ORACLE[2026].split(' ')[6].split('-').map(Number)
    const first = cal.upcomingFeasts(local(y, m, d), 2)[0]
    assert.equal(first.id, 'sukkot')
    assert.equal(first.inProgress, false)
    assert.equal(first.daysUntil, 0)
    assert.equal(cal.upcomingFeasts(local(y, m, d + 6), 1)[0].id, 'sukkot')
    assert.equal(cal.upcomingFeasts(local(y, m, d + 7), 1)[0].id, 'shemini-atzeret')
  })

  test('daysUntil counts whole days to the start', () => {
    const [y, m, d] = ORACLE[2026].split(' ')[4].split('-').map(Number) // yom teruah
    const out = cal.upcomingFeasts(local(y, m, d - 10), 1)
    assert.equal(out[0].id, 'yom-teruah')
    assert.equal(out[0].daysUntil, 10)
    assert.equal(out[0].inProgress, false)
  })

  test('count: default 12, explicit counts, and more than a year\'s worth', () => {
    assert.equal(cal.upcomingFeasts(local(2026, 1, 1)).length, 12)
    for (const n of [1, 5, 10, 25]) assert.equal(cal.upcomingFeasts(local(2026, 1, 1), n).length, n)
  })

  test('invalid count gives []', () => {
    for (const bad of [0, -1, 1.5, NaN, Infinity, '3', null]) assert.deepEqual(cal.upcomingFeasts(local(2026, 1, 1), bad), [], String(bad))
  })

  test('invalid today gives [] and never throws', () => {
    for (const bad of [new Date(NaN), null, undefined, '2026-01-01', 5, {}, [], Date.now()]) assert.deepEqual(cal.upcomingFeasts(bad), [], String(bad))
  })

  test('past the supported range gives []', () => {
    assert.deepEqual(cal.upcomingFeasts(local(2300, 1, 1)), [])
  })

  test('each item carries id, start, end, hebrewYear, inProgress, daysUntil', () => {
    const o = cal.upcomingFeasts(local(2026, 1, 1), 1)[0]
    assert.deepEqual(Object.keys(o).sort(), ['daysUntil', 'end', 'hebrewYear', 'id', 'inProgress', 'start'])
  })
})

// ---------------------------------------------------------------- evenings
describe('eveningBefore / startEvening', () => {
  const start = utc(2026, 4, 2)
  test('eveningBefore is the day before', () => {
    assert.equal(ymdUTC(cal.eveningBefore(start)), '2026-04-01')
  })
  test('startEvening: Passover is the evening of the date; every other feast the evening before', () => {
    assert.equal(ymdUTC(cal.startEvening('passover', start)), '2026-04-02')
    for (const f of cal.FEASTS.filter((x) => x.id !== 'passover')) assert.equal(ymdUTC(cal.startEvening(f.id, start)), '2026-04-01', f.id)
    assert.equal(ymdUTC(cal.startEvening('no-such-feast', start)), '2026-04-01')
  })
  test('startEvening with real Passover 2026 (Seder at sundown on 1 April)', () => {
    const p = cal.feastOccurrences(2026).find((o) => o.id === 'passover')
    assert.equal(ymdUTC(p.start), '2026-04-01')
    assert.equal(ymdUTC(cal.startEvening('passover', p.start)), '2026-04-01')
  })
  test('invalid or non-Date arguments return an Invalid Date and never throw', () => {
    for (const bad of [new Date(NaN), null, undefined, '2026-04-02', 5, {}, []]) {
      for (const result of [cal.eveningBefore(bad), cal.startEvening('passover', bad), cal.startEvening('sukkot', bad), cal.startEvening(undefined, bad)]) {
        assert.ok(result instanceof Date, String(bad))
        assert.ok(Number.isNaN(result.getTime()), String(bad))
      }
    }
  })
})

// ---------------------------------------------------------------- UpcomingFeasts component (rendered)
describe('UpcomingFeasts component (server-rendered, stubbed next/link)', () => {
  let UpcomingFeasts
  let renderToStaticMarkup
  let React
  before(() => {
    React = real('react')
    renderToStaticMarkup = real('react-dom/server').renderToStaticMarkup
    const code = TS.transpileModule(read('app/components/feasts/UpcomingFeasts.tsx'), {
      fileName: 'UpcomingFeasts.tsx',
      compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
    }).outputText
    const Link = ({ href, children, className }) => React.createElement('a', { href, className }, children)
    const requireStub = (id) => {
      if (id === 'react' || id === 'react/jsx-runtime') return real(id)
      if (id === 'next/link') return { __esModule: true, default: Link }
      if (id.endsWith('lib/feasts/calendar.mjs')) return cal
      if (id.endsWith('lib/scripture/scripture.mjs')) return scripture
      throw new Error(`unexpected import ${id}`)
    }
    const module_ = { exports: {} }
    new Function('require', 'exports', 'module', code)(requireStub, module_.exports, module_)
    UpcomingFeasts = module_.exports.default
    UpcomingFeasts.relativeLabel = module_.exports.relativeLabel
  })

  const render = (today, posts = {}, count = 12) =>
    renderToStaticMarkup(React.createElement(UpcomingFeasts, { initial: cal.upcomingFeasts(today, count), posts }))
  const items = (html) => html.split('<li class="card').slice(1)
  const startOf = (chunk) => chunk.match(/<time dateTime="(\d{4}-\d{2}-\d{2})">/)[1]
  const label = (today, id) => {
    const item = cal.upcomingFeasts(today, 12).find((o) => o.id === id)
    const feast = cal.FEASTS.find((f) => f.id === id)
    return UpcomingFeasts.relativeLabel(item, feast.evening)
  }

  test('one chronological list: items appear in non-decreasing start order across the whole list', () => {
    for (const today of [local(2026, 11, 30), local(2026, 9, 1), local(2026, 1, 1)]) {
      const html = render(today)
      assert.equal((html.match(/<ol /g) || []).length, 1)
      const starts = items(html).map(startOf)
      assert.equal(starts.length, 12)
      assert.deepEqual(starts, [...starts].sort())
      assert.deepEqual(starts, cal.upcomingFeasts(today, 12).map((o) => ymdUTC(o.start)))
    }
  })

  test('each item carries the correct group label, and there are no group headings', () => {
    const html = render(local(2026, 11, 30))
    assert.doesNotMatch(html, /Other festivals|Appointed times \(Leviticus 23\)|feasts-appointed|feasts-other/)
    const ups = cal.upcomingFeasts(local(2026, 11, 30), 12)
    items(html).forEach((chunk, i) => {
      const feast = cal.FEASTS.find((f) => f.id === ups[i].id)
      const expected = feast.group === 'appointed' ? 'Leviticus 23' : 'Other festival'
      assert.ok(chunk.includes(`>${expected}</span>`), `${feast.id}: ${expected}`)
      assert.ok(!chunk.includes(`>${feast.group === 'appointed' ? 'Other festival' : 'Leviticus 23'}</span>`), feast.id)
      assert.match(chunk, new RegExp(`<h2 [^>]*>${feast.name.replace(/[()]/g, '\\$&')}</h2>`))
    })
  })

  test('relativeLabel counts to the start evening', () => {
    assert.equal(label(local(2026, 10, 1), 'sukkot'), 'In progress') // Sukkot started 26 Sep
    assert.equal(label(local(2026, 12, 5), 'hanukkah'), 'In progress') // first daytime of a feast begun the evening before
    assert.equal(label(local(2026, 12, 4), 'hanukkah'), 'Begins tonight at sundown')
    assert.equal(label(local(2026, 12, 3), 'hanukkah'), 'Begins tomorrow evening')
    assert.equal(label(local(2026, 11, 30), 'hanukkah'), 'Begins in 4 days')
    assert.equal(label(local(2026, 4, 1), 'passover'), 'Seder tonight at sundown') // Passover Seder day
    assert.equal(label(local(2026, 3, 31), 'passover'), 'Begins tomorrow evening')
    assert.equal(label(local(2026, 3, 25), 'passover'), 'Begins in 7 days')
  })

  test('exactly one "Next" badge, on the soonest item, styled with text-on-accent', () => {
    const html = render(local(2026, 11, 30))
    const badges = [...html.matchAll(/<span class="([^"]*)">Next<\/span>/g)]
    assert.equal(badges.length, 1)
    assert.match(badges[0][1], /\btext-on-accent\b/)
    assert.ok(html.indexOf('>Next<') < html.indexOf('Hanukkah (Feast of Dedication)') + 5)
  })

  test('every Hebrew name has lang="he" dir="rtl"', () => {
    const html = render(local(2026, 1, 1), {}, 10)
    for (const f of cal.FEASTS) {
      const found = cal.upcomingFeasts(local(2026, 1, 1), 10).some((o) => o.id === f.id)
      if (found) assert.ok(html.includes(`<span lang="he" dir="rtl" class="text-lg text-ink-muted">${f.hebrewName}</span>`), f.id)
    }
  })

  test('dates render in en-GB format with machine-readable <time>', () => {
    const html = render(local(2026, 11, 30)) // Hanukkah 5-12 Dec 2026
    assert.match(html, /<time dateTime="2026-12-05">[^<]*5 Dec[^<]*<\/time>/) // en-GB: day before month
    assert.match(html, /<time dateTime="2026-12-12">[^<]*12 Dec 2026<\/time>/)
    assert.doesNotMatch(html, /Dec 5|Dec 12/)
  })

  test('Passover shows the Seder "of" evening, others "Begins at sundown" the evening before', () => {
    const html = render(local(2026, 3, 25))
    assert.match(html, /Seder at sundown on <time dateTime="2026-04-01">/)
    assert.match(html, /Begins at sundown on <time dateTime="2026-04-01">/) // Unleavened Bread starts 2 Apr -> evening of 1 Apr
  })

  test('static markup is clock-free: no relative labels before mount', () => {
    const html = render(local(2026, 11, 30))
    assert.doesNotMatch(html, /In progress|Begins tonight|Seder tonight|Begins tomorrow evening|Begins in \d+ days/)
  })

  test('linked posts appear as "Read: <title>" links; unknown slugs are skipped', () => {
    const html = render(local(2026, 9, 1), { sukkot: { slug: 'sukkot', title: 'Chag Sukkot' } }, 12)
    assert.match(html, /<a href="\/posts\/sukkot"[^>]*>Read: Chag Sukkot<\/a>/)
    assert.doesNotMatch(html, /yom_kippur_and_messiah/)
  })

  test('no items: friendly empty message', () => {
    const html = renderToStaticMarkup(React.createElement(UpcomingFeasts, { initial: [], posts: {} }))
    assert.match(html, /No upcoming feasts found\./)
  })
})

// ---------------------------------------------------------------- Static wiring
describe('Wiring: /feasts, UpcomingFeasts, NavLinks, sitemap', () => {
  test('UpcomingFeasts is a client component that recomputes in useEffect, formatting with en-GB', () => {
    const src = read('app/components/feasts/UpcomingFeasts.tsx')
    assert.match(src.trimStart(), /^["']use client["']/)
    assert.match(src, /useEffect\(\(\) => \{[\s\S]*?setItems\(upcomingFeasts\(new Date\(\), COUNT\)\)[\s\S]*?\}, \[\]\)/)
    assert.match(src, /Intl\.DateTimeFormat\('en-GB'/)
    assert.match(src, /text-on-accent/)
    assert.match(src, /lang="he" dir="rtl"/)
  })

  test('new Date() appears only inside the useEffect callback (render stays pure)', () => {
    const src = read('app/components/feasts/UpcomingFeasts.tsx')
    const start = src.indexOf('useEffect(() => {')
    const end = src.indexOf('}, []);', start)
    assert.ok(start > -1 && end > start)
    const outside = src.slice(0, start) + src.slice(end)
    assert.doesNotMatch(outside, /new Date\(/)
    assert.doesNotMatch(outside, /Date\.now\(/)
  })

  test('the /feasts page imports upcomingFeasts from the .mjs and seeds the client component', () => {
    const src = read('app/feasts/page.tsx')
    assert.match(src, /import \{[^}]*\bupcomingFeasts\b[^}]*\} from "\.\.\/lib\/feasts\/calendar\.mjs"/)
    assert.match(src, /<UpcomingFeasts initial=\{upcomingFeasts\(new Date\(\), 12\)\}/)
    assert.doesNotMatch(src.trimStart(), /^["']use client["']/)
  })

  test('NavLinks LINKS contains /feasts', () => {
    const src = read('app/components/NavLinks.tsx')
    const links = src.match(/const LINKS = \[([\s\S]*?)\];/)
    assert.ok(links, 'LINKS array found')
    assert.match(links[1], /href: '\/feasts'/)
  })

  test('the sitemap lists /feasts exactly once', () => {
    const xml = read('public/sitemap-0.xml')
    assert.equal(xml.split('<loc>https://moedim.dev/feasts</loc>').length - 1, 1)
    assert.equal([...xml.matchAll(/<loc>[^<]*\/feasts\/?<\/loc>/g)].length, 1)
  })
})
