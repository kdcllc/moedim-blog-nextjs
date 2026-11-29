#!/usr/bin/env node
// Compares post-URL sets of regenerated public/feed.xml and public/sitemap*.xml
// against the versions committed at a git ref. Read-only; built-ins only.
// Usage: node scripts/check-generated-feeds.js [--base <git-ref>]
// Exit: 0 match, 1 differences, 2 usage/environment error.
// Run with --help (or -h) for the usage text.
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const HINT =
  'Run `npm run build` locally and commit public/feed.xml and public/sitemap*.xml.'

const USAGE = [
  'Usage: node scripts/check-generated-feeds.js [--base <git-ref>]',
  '',
  'Compares post URLs in regenerated public/feed.xml and public/sitemap*.xml',
  'against the versions committed at <git-ref> (default: HEAD). Read-only.',
  '',
  'Exit codes:',
  '  0  regenerated files match the committed ones',
  '  1  differences found (run `npm run build` and commit the generated files)',
  '  2  usage or environment error (bad argument, missing build output, unknown ref)',
  ''
].join('\n')

function escapeData(s) {
  return s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

function fail(msg) {
  process.stderr.write('check-generated-feeds: ' + msg + '\n')
  process.exit(2)
}

function git(args) {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.error) fail('git is unavailable: ' + r.error.message)
  return r
}

function parseArgs(argv) {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) {
    process.stdout.write(USAGE)
    process.exit(0)
  }
  let base = 'HEAD'
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base' && i + 1 < argv.length) base = argv[++i]
    else fail('unknown or incomplete argument: ' + argv[i] + ' (see --help)')
  }
  return base
}

function unwrap(s) {
  const m = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(s.trim())
  return (m ? m[1] : s).trim()
}

function extract(file, xml) {
  const out = []
  if (xml == null) return out
  if (path.basename(file) === 'feed.xml') {
    const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/g
    let m
    while ((m = itemRe.exec(xml))) {
      const l = /<link\b[^>]*>([\s\S]*?)<\/link>/.exec(m[1])
      if (l) out.push(unwrap(l[1]))
    }
  } else {
    const re = /<loc\b[^>]*>([\s\S]*?)<\/loc>/g
    let m
    while ((m = re.exec(xml))) out.push(unwrap(m[1]))
  }
  return Array.from(new Set(out.filter(Boolean))).sort()
}

function main() {
  const base = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const pub = path.join(cwd, 'public')

  if (!fs.existsSync(path.join(pub, 'feed.xml'))) {
    fail('public/feed.xml not found; run `npm run build` first')
  }

  const rev = git(['rev-parse', '--verify', '--quiet', base + '^{commit}'])
  if (rev.status !== 0) fail('cannot resolve base ref: ' + base)

  const names = new Set(['feed.xml'])
  const isSitemap = (n) => /^sitemap.*\.xml$/.test(n)
  for (const n of fs.readdirSync(pub)) if (isSitemap(n)) names.add(n)
  const ls = git(['ls-tree', '--name-only', base, 'public/'])
  if (ls.status === 0) {
    for (const line of ls.stdout.split('\n')) {
      const n = path.posix.basename(line.trim())
      if (n && isSitemap(n)) names.add(n)
    }
  }

  let feedItems = 0
  let sitemapUrls = 0
  let differing = 0
  const ghActions = process.env.GITHUB_ACTIONS === 'true'
  const lines = []

  for (const name of Array.from(names).sort()) {
    const rel = 'public/' + name
    const wtPath = path.join(cwd, rel)
    const regenerated = extract(
      rel,
      fs.existsSync(wtPath) ? fs.readFileSync(wtPath, 'utf8') : null
    )
    const show = git(['show', base + ':' + rel])
    const committed = extract(rel, show.status === 0 ? show.stdout : null)

    if (name === 'feed.xml') feedItems += regenerated.length
    else sitemapUrls += regenerated.length

    const cSet = new Set(committed)
    const rSet = new Set(regenerated)
    const missing = regenerated.filter((u) => !cSet.has(u))
    const stale = committed.filter((u) => !rSet.has(u))
    if (!missing.length && !stale.length) continue

    differing++
    for (const u of missing) lines.push(rel + ': missing from committed: ' + u)
    for (const u of stale) lines.push(rel + ': stale in committed: ' + u)
    if (ghActions) {
      const diffs = [
        ...missing.map((u) => 'missing from committed: ' + u),
        ...stale.map((u) => 'stale in committed: ' + u)
      ]
      let msg = diffs.slice(0, 5).join('; ')
      if (diffs.length > 5) msg += '; and ' + (diffs.length - 5) + ' more'
      lines.push('::error file=' + rel + '::' + escapeData(msg + '. ' + HINT))
    }
  }

  if (differing) {
    if (!ghActions) lines.push(HINT)
    process.stdout.write(lines.join('\n') + '\n')
    process.exit(1)
  }
  process.stdout.write(
    'check-generated-feeds: OK (' + feedItems + ' feed items, ' + sitemapUrls + ' sitemap URLs)\n'
  )
}

main()
