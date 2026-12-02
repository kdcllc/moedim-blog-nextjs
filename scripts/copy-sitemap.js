#!/usr/bin/env node
// postbuild: next-sitemap writes sitemap*.xml and robots.txt into public/ after
// `next build` has already copied public/ into out/, so copy the fresh files into
// out/ — otherwise the static export ships the previously committed copies.
const fs = require('fs')
const path = require('path')

const root = process.cwd()
const pub = path.join(root, 'public')
const out = path.join(root, 'out')

if (!fs.existsSync(out)) {
  process.stderr.write('copy-sitemap: out/ not found; run `next build` first\n')
  process.exit(1)
}

const names = fs.readdirSync(pub).filter((n) => /^sitemap.*\.xml$/.test(n) || n === 'robots.txt')
for (const n of names) fs.copyFileSync(path.join(pub, n), path.join(out, n))
process.stdout.write('copy-sitemap: copied ' + names.length + ' file(s) to out/: ' + names.join(', ') + '\n')
