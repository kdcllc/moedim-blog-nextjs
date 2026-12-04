'use strict'
// Tests for the pagination (app/lib/pagination/pagination.mjs) and post-views (app/lib/post-views/post-views.mjs) modules.
// Pure modules: no network, no PostsService. Run: node --test scripts/home-latest-lib.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..')
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)

let pg
let pv
before(async () => {
  pg = await load('app/lib/pagination/pagination.mjs')
  pv = await load('app/lib/post-views/post-views.mjs')
})

const range = (n) => Array.from({ length: n }, (_, i) => i + 1)

describe('pagination', () => {
  test('POSTS_PER_PAGE is 5', () => {
    assert.equal(pg.POSTS_PER_PAGE, 5)
  })

  describe('pageCount', () => {
    for (const [total, expected] of [[0, 1], [1, 1], [5, 1], [6, 2], [10, 2], [29, 6]]) {
      test(`${total} items -> ${expected} page(s)`, () => {
        assert.equal(pg.pageCount(total), expected)
      })
    }
    test('custom perPage', () => {
      assert.equal(pg.pageCount(29, 10), 3)
      assert.equal(pg.pageCount(30, 10), 3)
      assert.equal(pg.pageCount(31, 10), 4)
    })
    for (const [label, bad] of [['negative', -3], ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity], ['string', '10'], ['undefined', undefined], ['null', null]]) {
      test(`invalid total (${label}) counts as 0 -> 1 page`, () => {
        assert.equal(pg.pageCount(bad), 1)
      })
    }
    for (const [label, bad] of [['0', 0], ['negative', -1], ['fraction', 1.5], ['NaN', NaN], ['Infinity', Infinity], ['string', '5']]) {
      test(`bad perPage (${label}) throws RangeError`, () => {
        assert.throws(() => pg.pageCount(10, bad), RangeError)
      })
    }
  })

  describe('pageHref', () => {
    test('page 1 is the root', () => assert.equal(pg.pageHref(1), '/'))
    test('page 2 is /page/2', () => assert.equal(pg.pageHref(2), '/page/2'))
    test('page 12 is /page/12', () => assert.equal(pg.pageHref(12), '/page/12'))
    for (const [label, bad] of [['0', 0], ['negative', -1], ['fraction', 2.5], ['NaN', NaN], ['string', '2'], ['undefined', undefined]]) {
      test(`bad page (${label}) throws RangeError`, () => {
        assert.throws(() => pg.pageHref(bad), RangeError)
      })
    }
  })

  describe('paginate', () => {
    const items = range(12).map((n) => `p${n}`)

    test('page 1', () => {
      assert.deepEqual(pg.paginate(items, 1), {
        items: ['p1', 'p2', 'p3', 'p4', 'p5'],
        page: 1,
        perPage: 5,
        totalItems: 12,
        totalPages: 3,
        hasPrev: false,
        hasNext: true,
        prevHref: null,
        nextHref: '/page/2',
      })
    })
    test('middle page', () => {
      assert.deepEqual(pg.paginate(items, 2), {
        items: ['p6', 'p7', 'p8', 'p9', 'p10'],
        page: 2,
        perPage: 5,
        totalItems: 12,
        totalPages: 3,
        hasPrev: true,
        hasNext: true,
        prevHref: '/',
        nextHref: '/page/3',
      })
    })
    test('last (partial) page', () => {
      assert.deepEqual(pg.paginate(items, 3), {
        items: ['p11', 'p12'],
        page: 3,
        perPage: 5,
        totalItems: 12,
        totalPages: 3,
        hasPrev: true,
        hasNext: false,
        prevHref: '/page/2',
        nextHref: null,
      })
    })
    test('custom perPage', () => {
      const r = pg.paginate(items, 2, 10)
      assert.deepEqual(r.items, ['p11', 'p12'])
      assert.equal(r.perPage, 10)
      assert.equal(r.totalPages, 2)
      assert.equal(r.prevHref, '/')
    })
    for (const [label, page] of [['past the end', 4], ['0', 0], ['negative', -1], ['fraction', 1.5], ['NaN', NaN], ['string', '1']]) {
      test(`page ${label} -> null`, () => {
        assert.equal(pg.paginate(items, page), null)
      })
    }
    test('empty list: page 1 is valid and empty, page 2 is null', () => {
      assert.deepEqual(pg.paginate([], 1), {
        items: [],
        page: 1,
        perPage: 5,
        totalItems: 0,
        totalPages: 1,
        hasPrev: false,
        hasNext: false,
        prevHref: null,
        nextHref: null,
      })
      assert.equal(pg.paginate([], 2), null)
    })
    test('exactly one full page has no next', () => {
      const r = pg.paginate(range(5), 1)
      assert.equal(r.totalPages, 1)
      assert.equal(r.hasNext, false)
      assert.equal(r.nextHref, null)
    })
    test('does not mutate the input and returns a new array', () => {
      const input = range(8)
      const before = [...input]
      const r = pg.paginate(input, 1)
      assert.deepEqual(input, before)
      assert.notEqual(r.items, input)
      r.items.push(999)
      assert.deepEqual(input, before)
      const frozen = Object.freeze(range(8))
      assert.deepEqual(pg.paginate(frozen, 2).items, [6, 7, 8])
    })
  })

  describe('staticPageParams', () => {
    test('29 items -> pages "2".."6" as strings', () => {
      assert.deepEqual(pg.staticPageParams(29), [{ page: '2' }, { page: '3' }, { page: '4' }, { page: '5' }, { page: '6' }])
    })
    test('5 items -> []', () => assert.deepEqual(pg.staticPageParams(5), []))
    test('0 items -> []', () => assert.deepEqual(pg.staticPageParams(0), []))
    test('6 items -> only page 2', () => assert.deepEqual(pg.staticPageParams(6), [{ page: '2' }]))
    test('custom perPage', () => assert.deepEqual(pg.staticPageParams(29, 10), [{ page: '2' }, { page: '3' }]))
  })

  describe('parsePageParam', () => {
    for (const [raw, expected] of [['2', 2], ['3', 3], ['10', 10], ['123', 123]]) {
      test(`accepts ${JSON.stringify(raw)} -> ${expected}`, () => assert.equal(pg.parsePageParam(raw), expected))
    }
    for (const raw of ['1', '01', '0', '-2', '2.5', 'abc', '', ' 2', '2 ', '+2', '1e2', '02']) {
      test(`rejects ${JSON.stringify(raw)}`, () => assert.equal(pg.parsePageParam(raw), null))
    }
    for (const [label, raw] of [['number', 2], ['undefined', undefined], ['null', null], ['array', ['2']], ['object', {}]]) {
      test(`rejects non-string (${label})`, () => assert.equal(pg.parsePageParam(raw), null))
    }
  })

  describe('pageWindow', () => {
    test('totalPages <= 7 lists every page', () => {
      assert.deepEqual(pg.pageWindow(6, 6), [1, 2, 3, 4, 5, 6])
      assert.deepEqual(pg.pageWindow(1, 1), [1])
      assert.deepEqual(pg.pageWindow(4, 7), [1, 2, 3, 4, 5, 6, 7])
    })
    test('10 pages, current 5', () => assert.deepEqual(pg.pageWindow(5, 10), [1, 'gap', 4, 5, 6, 'gap', 10]))
    test('10 pages, current 1', () => assert.deepEqual(pg.pageWindow(1, 10), [1, 2, 'gap', 10]))
    test('10 pages, current 3', () => assert.deepEqual(pg.pageWindow(3, 10), [1, 2, 3, 4, 'gap', 10]))
    test('10 pages, current 10', () => assert.deepEqual(pg.pageWindow(10, 10), [1, 'gap', 9, 10]))
    test('a difference of exactly 2 fills the page instead of a gap', () => {
      assert.deepEqual(pg.pageWindow(4, 10), [1, 2, 3, 4, 5, 'gap', 10])
      assert.deepEqual(pg.pageWindow(7, 10), [1, 'gap', 6, 7, 8, 9, 10])
    })
    test('8 pages is the first windowed size', () => {
      assert.deepEqual(pg.pageWindow(1, 8), [1, 2, 'gap', 8])
    })
    test('current outside the range is clamped', () => {
      assert.deepEqual(pg.pageWindow(99, 10), pg.pageWindow(10, 10))
      assert.deepEqual(pg.pageWindow(0, 10), pg.pageWindow(1, 10))
      assert.deepEqual(pg.pageWindow(-4, 10), [1, 2, 'gap', 10])
    })
    test('a fractional current truncates', () => {
      assert.deepEqual(pg.pageWindow(5.5, 10), pg.pageWindow(5, 10))
      assert.deepEqual(pg.pageWindow(5.5, 10), [1, 'gap', 4, 5, 6, 'gap', 10])
    })
    for (const [label, bad] of [['NaN', NaN], ['Infinity', Infinity], ['string', '5'], ['undefined', undefined], ['null', null]]) {
      test(`non-finite / non-number current (${label}) behaves like 1`, () => {
        assert.deepEqual(pg.pageWindow(bad, 10), [1, 2, 'gap', 10])
      })
    }
  })
})

describe('post-views', () => {
  test('POST_VIEWS has the exact order and is frozen', () => {
    assert.deepEqual([...pv.POST_VIEWS], ['magazine', 'grid', 'list', 'compact'])
    assert.equal(Object.isFrozen(pv.POST_VIEWS), true)
  })
  test('default view is magazine', () => assert.equal(pv.DEFAULT_POST_VIEW, 'magazine'))
  test('labels', () => {
    assert.deepEqual({ ...pv.POST_VIEW_LABELS }, { magazine: 'Magazine', grid: 'Grid', list: 'List', compact: 'Compact' })
    assert.equal(Object.isFrozen(pv.POST_VIEW_LABELS), true)
  })
  test('storage key and attribute names', () => {
    assert.equal(pv.POST_VIEW_STORAGE_KEY, 'post-view')
    assert.equal(pv.POST_VIEW_ATTRIBUTE, 'data-post-view')
  })

  describe('isPostView', () => {
    for (const id of ['magazine', 'grid', 'list', 'compact']) {
      test(`true for ${id}`, () => assert.equal(pv.isPostView(id), true))
    }
    for (const [label, v] of [['unknown id', 'cards'], ['empty', ''], ['wrong case', 'Grid'], ['padded', ' grid'], ['number', 1], ['undefined', undefined], ['null', null], ['array', ['grid']], ['object', {}]]) {
      test(`false for ${label}`, () => assert.equal(pv.isPostView(v), false))
    }
  })

  describe('postViewInitScript', () => {
    const run = ({ stored, getItemThrows }) => {
      const attrs = {}
      let sets = 0
      const keys = []
      const localStorage = {
        getItem(k) {
          if (getItemThrows) throw new Error('denied')
          keys.push(k)
          return stored === undefined ? null : stored
        },
      }
      const document = {
        documentElement: {
          setAttribute: (k, v) => {
            sets++
            attrs[k] = v
          },
        },
      }
      vm.runInNewContext(pv.postViewInitScript(), { localStorage, document })
      return { attrs, sets, keys }
    }

    for (const id of ['magazine', 'grid', 'list', 'compact']) {
      test(`valid stored id ${id} sets the attribute`, () => {
        const r = run({ stored: id })
        assert.deepEqual(r.attrs, { 'data-post-view': id })
        assert.equal(r.sets, 1)
        assert.deepEqual(r.keys, ['post-view'])
      })
    }
    test('invalid stored id does not set the attribute', () => {
      const r = run({ stored: 'cards' })
      assert.deepEqual(r.attrs, {})
      assert.equal(r.sets, 0)
    })
    test('missing value does not set the attribute', () => {
      const r = run({})
      assert.deepEqual(r.attrs, {})
      assert.equal(r.sets, 0)
    })
    test('a throwing getItem is a silent no-op', () => {
      let r
      assert.doesNotThrow(() => {
        r = run({ getItemThrows: true })
      })
      assert.deepEqual(r.attrs, {})
      assert.equal(r.sets, 0)
    })
    test('script text is ES5: no let, const, arrow or template literal', () => {
      const src = pv.postViewInitScript()
      assert.equal(typeof src, 'string')
      assert.equal(/\blet\b/.test(src), false)
      assert.equal(/\bconst\b/.test(src), false)
      assert.equal(src.includes('=>'), false)
      assert.equal(src.includes('`'), false)
    })
    test('script embeds the constants rather than retyped literals', () => {
      const src = pv.postViewInitScript()
      assert.equal(src.includes('"post-view"'), true)
      assert.equal(src.includes('"data-post-view"'), true)
      assert.equal(src.includes(JSON.stringify(['magazine', 'grid', 'list', 'compact'])), true)
      assert.equal(/\btry\s*\{/.test(src), true)
      assert.equal(/\bcatch\s*\(\s*\w+\s*\)\s*\{/.test(src), true)
    })
  })
})
