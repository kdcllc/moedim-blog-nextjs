'use strict'
// Pins the outcomes of the platform-maintenance goal: current workflow actions, the valid deploy input,
// matching Node types, exact Serwist pins, no advisory-range glob/minimatch, and docs that match the lockfile.
// Read-only for the repo; no network. PLATFORM_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/platform-maintenance.test.js
const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = process.env.PLATFORM_TEST_ROOT ? path.resolve(process.env.PLATFORM_TEST_ROOT) : path.resolve(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const readJson = (rel) => JSON.parse(read(rel))

// Inline semver helpers (x.y.z only; prerelease/build suffixes are ignored).
const parse = (v) => {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(v))
  assert.ok(m, `not a x.y.z version: ${v}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}
const cmp = (a, b) => {
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}
const inRange = (v, lo, hi) => cmp(v, lo) >= 0 && cmp(v, hi) <= 0
const major = (v) => parse(v)[0]
const firstInt = (range) => {
  const m = /\d+/.exec(String(range))
  assert.ok(m, `no integer in range: ${range}`)
  return Number(m[0])
}

const WORKFLOWS = ['.github/workflows/ci.yml', '.github/workflows/deploy.yml']

describe('workflow actions', () => {
  for (const file of WORKFLOWS) {
    for (const action of ['actions/checkout', 'actions/setup-node']) {
      test(`${file} uses exactly one ${action} at v7 or newer`, () => {
        const refs = [...read(file).matchAll(new RegExp(`uses:\\s*${action}@(\\S+)`, 'g'))].map((m) => m[1])
        assert.equal(refs.length, 1, `expected one ${action} in ${file}, found ${refs.length}`)
        const m = /^v(\d+)$/.exec(refs[0])
        assert.ok(m, `${action} ref must be @v<N>, got @${refs[0]}`)
        assert.ok(Number(m[1]) >= 7, `${action}@${refs[0]} is older than v7`)
      })
    }
    test(`${file} does not use the invalid skip_api_build input`, () => {
      assert.ok(!read(file).includes('skip_api_build'))
    })
  }

  test('deploy.yml keeps skip_app_build: true under the static-web-apps-deploy step', () => {
    const lines = read('.github/workflows/deploy.yml').split('\n')
    const start = lines.findIndex((l) => /uses:\s*Azure\/static-web-apps-deploy@v1\b/.test(l))
    assert.ok(start >= 0, 'Azure/static-web-apps-deploy@v1 step not found')
    let end = lines.length
    for (let i = start + 1; i < lines.length; i++) {
      if (/^\s*-\s+\S/.test(lines[i])) { end = i; break }
    }
    const step = lines.slice(start, end).join('\n')
    assert.match(step, /^\s*skip_app_build:\s*true\s*$/m)
  })
})

describe('dependencies', () => {
  // Advisory ranges (inclusive): glob GHSA-qxr8-q827-836c; minimatch GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75.
  const GLOB_BAD = ['13.0.5', '14.0.5']
  const MINIMATCH_BAD = ['7.4.0', '11.0.7']

  const pkg = () => readJson('package.json')
  const lock = () => readJson('package-lock.json')
  const installed = (name) => {
    const e = lock().packages[`node_modules/${name}`]
    assert.ok(e && e.version, `lockfile has no node_modules/${name}`)
    return e.version
  }
  const entriesNamed = (name) =>
    Object.entries(lock().packages).filter(([k]) => k === `node_modules/${name}` || k.endsWith(`/node_modules/${name}`))

  test('@types/node major matches .nvmrc in package.json and in the lockfile', () => {
    const nvm = /\d+/.exec(read('.nvmrc'))
    assert.ok(nvm, '.nvmrc has no integer')
    const want = Number(nvm[0])
    assert.equal(firstInt(pkg().devDependencies['@types/node']), want)
    assert.equal(major(installed('@types/node')), want)
  })

  test('@serwist/next and serwist are exact, equal and at least 9.6.0', () => {
    const p = pkg()
    const a = p.dependencies['@serwist/next']
    const b = p.dependencies.serwist
    assert.match(a, /^\d+\.\d+\.\d+$/, '@serwist/next must be an exact version')
    assert.match(b, /^\d+\.\d+\.\d+$/, 'serwist must be an exact version')
    assert.equal(a, b)
    assert.ok(cmp(a, '9.6.0') >= 0, `${a} is below 9.6.0`)
  })

  test('lockfile root dependencies match package.json', () => {
    const root = lock().packages['']
    const p = pkg()
    assert.deepEqual(root.dependencies, p.dependencies)
    assert.deepEqual(root.devDependencies, p.devDependencies)
  })

  // Update these major pins when a deliberate migration lands; they stop an accidental major jump in a maintenance pass.
  for (const [name, want] of [['typescript', 5], ['tailwindcss', 3], ['next', 16], ['react', 19]]) {
    test(`${name} lockfile major is ${want}`, () => {
      assert.equal(major(installed(name)), want)
    })
  }

  test('no glob lockfile entry is in the advisory range', () => {
    const entries = entriesNamed('glob')
    assert.ok(entries.length >= 1, 'precondition: lockfile has a glob entry')
    for (const [k, e] of entries) assert.ok(!inRange(e.version, ...GLOB_BAD), `${k}@${e.version} is vulnerable`)
  })

  test('no minimatch lockfile entry is in the advisory range', () => {
    const entries = entriesNamed('minimatch')
    assert.ok(entries.length >= 1, 'precondition: lockfile has a minimatch entry')
    for (const [k, e] of entries) assert.ok(!inRange(e.version, ...MINIMATCH_BAD), `${k}@${e.version} is vulnerable`)
  })

  test('@serwist/next override does not pin glob or minimatch into an advisory range', () => {
    const o = (pkg().overrides || {})['@serwist/next']
    if (!o || typeof o !== 'object') return
    for (const [name, bad] of [['glob', GLOB_BAD], ['minimatch', MINIMATCH_BAD]]) {
      if (o[name] === undefined) continue
      assert.ok(!inRange(o[name], ...bad), `override ${name}@${o[name]} is in the advisory range`)
    }
  })
})

describe('docs', () => {
  // orchestration-kit.manifest.json and .claude/ORCHESTRATION.md are kit-owned: a kit rewording of
  // STACK_SUMMARY may require updating the matchers below.
  const lockVersion = (name) => readJson('package-lock.json').packages[`node_modules/${name}`].version
  const lockMajor = (name) => major(lockVersion(name))

  test('README Framework line matches the lockfile next and react versions', () => {
    const m = /^- \*\*Framework\*\*: Next\.js (\d+\.\d+\.\d+) \(React (\d+\.\d+\.\d+)\)\s*$/m.exec(read('README.md'))
    assert.ok(m, 'README Framework line not found')
    assert.equal(m[1], lockVersion('next'))
    assert.equal(m[2], lockVersion('react'))
  })

  test('README Styling line matches the lockfile tailwindcss version', () => {
    const m = /^- \*\*Styling\*\*: Tailwind CSS (\d+\.\d+\.\d+) with Typography plugin\s*$/m.exec(read('README.md'))
    assert.ok(m, 'README Styling line not found')
    assert.equal(m[1], lockVersion('tailwindcss'))
  })

  test('README TypeScript line matches the lockfile typescript version', () => {
    const lines = read('README.md').match(/^- \*\*TypeScript\*\*: (\S+)$/gm) || []
    assert.equal(lines.length, 1, 'README must have exactly one TypeScript line')
    const m = /^- \*\*TypeScript\*\*: (\S+)$/m.exec(read('README.md'))
    assert.equal(m[1], lockVersion('typescript'))
  })

  const stackMajors = (text, where) => {
    const n = /Next\.js (\d+)\b/.exec(text)
    const r = /React (\d+)\b/.exec(text)
    const t = /Tailwind CSS (\d+)\b/.exec(text)
    assert.ok(n && r && t, `${where} stack summary lacks Next.js/React/Tailwind CSS majors`)
    assert.equal(Number(n[1]), lockMajor('next'), `${where}: Next.js major`)
    assert.equal(Number(r[1]), lockMajor('react'), `${where}: React major`)
    assert.equal(Number(t[1]), lockMajor('tailwindcss'), `${where}: Tailwind CSS major`)
  }

  test('orchestration-kit.manifest.json STACK_SUMMARY majors match the lockfile', () => {
    const summary = JSON.stringify(readJson('orchestration-kit.manifest.json')).match(/"STACK_SUMMARY":"((?:[^"\\]|\\.)*)"/)
    assert.ok(summary, 'STACK_SUMMARY not found in manifest')
    stackMajors(summary[1], 'manifest')
  })

  test('.claude/ORCHESTRATION.md stack note majors match the lockfile', () => {
    const line = read('.claude/ORCHESTRATION.md').split('\n').find((l) => l.includes('**Stack note:**'))
    assert.ok(line, 'stack note not found')
    stackMajors(line, 'ORCHESTRATION.md')
  })
})
