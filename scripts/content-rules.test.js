'use strict'
// Content rules for posts: every description is 50-160 characters and every author is a real byline. A new post that
// breaks a rule fails here, and the failure names the post. Read-only for the repo; no network.
// READER_POLISH_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/content-rules.test.js
const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.READER_POLISH_TEST_ROOT ? path.resolve(process.env.READER_POLISH_TEST_ROOT) : REAL_ROOT
const matter = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))

const dir = path.join(ROOT, 'posts')
const posts = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.md'))
  .sort()
  .map((f) => ({ file: f, data: matter(fs.readFileSync(path.join(dir, f), 'utf8')).data }))

const BAD_AUTHORS = ['you', 'imported']

describe('post content rules', () => {
  test('there are posts to check', () => {
    assert.ok(posts.length >= 28, `found ${posts.length} posts`)
  })
  test('no post hand-writes a "Read [Session ...]" link line (series navigation is automatic)', () => {
    const bad = []
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
      fs.readFileSync(path.join(dir, f), 'utf8')
        .split(/\r?\n/)
        .forEach((line, i) => {
          if (/^#{1,6}\s*Read\s+\[Session/.test(line)) bad.push(`${f}:${i + 1}`)
        })
    }
    assert.deepEqual(bad, [], `hand-written series link lines (the series box does this): ${bad.join(', ')}`)
  })
  for (const { file, data } of posts) {
    test(`${file}: description is 50-160 characters`, () => {
      assert.equal(typeof data.description, 'string', `${file}: description must be a string`)
      const n = data.description.length
      assert.ok(n >= 50 && n <= 160, `${file}: description is ${n} characters, must be 50-160`)
    })
    test(`${file}: author is set and is not a placeholder`, () => {
      assert.equal(typeof data.author, 'string', `${file}: author must be a string`)
      const author = data.author.trim()
      assert.ok(author !== '', `${file}: author is blank`)
      assert.ok(!BAD_AUTHORS.includes(author.toLowerCase()), `${file}: author "${data.author}" is a placeholder`)
    })
  }
})
