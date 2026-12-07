#!/usr/bin/env node
// postbuild: write out/staticwebapp.config.json = the committed base config plus
// generated 301 redirects for legacy post URLs and tag pages. Azure SWA caps the
// config at 20 KB, so required routes must fit; optional routes fill up to 95%.
const fs = require('fs')
const path = require('path')

const MAX_CONFIG_BYTES = 20480
const SOFT_BUDGET_BYTES = 19456

const byteSize = (v) => Buffer.byteLength(JSON.stringify(v), 'utf8')
const redirect = (route, to) => ({ route, redirect: to, statusCode: 301 })
// Azure SWA treats '/x' and '/x/' (and case variants) as the same route and rejects
// the whole config on a duplicate, so dedupe on this normalized key.
const routeKey = (route) => (route.length > 1 ? route.replace(/\/+$/, '') : route).toLowerCase()

function buildRedirectRoutes({ postSlugs = [], tagSlugs = [], reserved = new Set() } = {}) {
  const posts = [...postSlugs].sort()
  const tags = [...tagSlugs].sort()
  const required = []
  const optional = []
  for (const slug of posts) {
    const to = '/posts/' + slug
    if (!reserved.has(slug)) required.push(redirect('/' + slug + '/', to))
    required.push(redirect('/blog/' + slug + '/', to))
  }
  // Slashless '/<slug>' forms are not emitted: SWA matches '/<slug>/' for both and
  // rejects a config that lists both as duplicates.
  for (const tag of tags) optional.push(redirect('/tags/' + tag, '/search?tag=' + encodeURIComponent(tag)))
  return { required, optional }
}

function buildSwaConfig(base, { required = [], optional = [] } = {}, maxBytes = MAX_CONFIG_BYTES) {
  if (base.routes !== undefined && !Array.isArray(base.routes)) throw new Error('gen-swa-config: base.routes must be an array')
  const routes = [...(base.routes || [])]
  const seen = new Set(routes.map((r) => routeKey(r.route)))
  const config = { ...base, routes }
  for (const r of required) {
    if (seen.has(routeKey(r.route))) continue
    seen.add(routeKey(r.route))
    routes.push(r)
  }
  const size = byteSize(config)
  if (size > maxBytes) throw new Error('gen-swa-config: config is ' + size + ' bytes, exceeds ' + maxBytes)

  const soft = Math.floor(maxBytes * 0.95)
  let dropped = 0
  let full = false
  for (let i = 0; i < optional.length; i++) {
    const r = optional[i]
    if (seen.has(routeKey(r.route))) continue
    if (full) { dropped++; continue }
    routes.push(r)
    if (byteSize(config) > soft) {
      routes.pop()
      full = true
      dropped++
      continue
    }
    seen.add(routeKey(r.route))
  }
  return { config, dropped }
}

function listSlugs(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((n) => n.endsWith('.html')).map((n) => n.slice(0, -5))
}

function main(root = process.cwd()) {
  const out = path.join(root, 'out')
  const fail = (msg) => {
    process.stderr.write(msg + '\n')
    process.exit(1)
  }
  if (!fs.existsSync(out)) fail('gen-swa-config: out/ not found; run `next build` first')

  let base
  try {
    base = JSON.parse(fs.readFileSync(path.join(root, 'staticwebapp.config.json'), 'utf8'))
  } catch (e) {
    fail('gen-swa-config: cannot read staticwebapp.config.json: ' + String(e.message).split('\n')[0])
  }
  if (!base || typeof base !== 'object' || Array.isArray(base) || (base.routes !== undefined && !Array.isArray(base.routes))) {
    fail('gen-swa-config: staticwebapp.config.json must be a JSON object with an optional "routes" array')
  }

  const postSlugs = listSlugs(path.join(out, 'posts'))
  const tagSlugs = listSlugs(path.join(out, 'tags'))
  const reserved = new Set(fs.readdirSync(out).map((n) => n.replace(/\.html$/, '')))
  const routes = buildRedirectRoutes({ postSlugs, tagSlugs, reserved })

  let result
  try {
    result = buildSwaConfig(base, routes)
  } catch (e) {
    fail(String(e.message).split('\n')[0])
  }
  const { config, dropped } = result
  const json = JSON.stringify(config)
  fs.writeFileSync(path.join(out, 'staticwebapp.config.json'), json)
  const generated = config.routes.length - (base.routes || []).length
  process.stdout.write(
    'gen-swa-config: ' + generated + ' redirect route(s), ' + Buffer.byteLength(json, 'utf8') +
      ' bytes -> out/staticwebapp.config.json\n'
  )
  if (dropped > 0) {
    process.stdout.write(
      '::warning::gen-swa-config: dropped ' + dropped + ' optional route(s) to stay under ' + SOFT_BUDGET_BYTES + ' bytes\n'
    )
  }
}

module.exports = { MAX_CONFIG_BYTES, SOFT_BUDGET_BYTES, routeKey, buildRedirectRoutes, buildSwaConfig, main }

if (require.main === module) main()
