#!/usr/bin/env node
// Submit every sitemap URL from the build output to IndexNow in one POST.
// Never fails the caller: all outcomes are logged and the CLI always exits 0.
const fs = require('fs')
const path = require('path')

const INDEXNOW_KEY = '71816331e9cc3f0057ea6f2d347b4f02'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const MAX_URLS = 10000

function unwrap(s) {
  const m = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(s.trim())
  return (m ? m[1] : s).trim()
}

function collectUrls(dir) {
  let names
  try {
    names = fs.readdirSync(dir)
  } catch {
    return []
  }
  const out = []
  for (const name of names) {
    if (!/^sitemap.*\.xml$/.test(name) || name === 'sitemap.xml') continue
    let xml
    try {
      xml = fs.readFileSync(path.join(dir, name), 'utf8')
    } catch {
      continue
    }
    const re = /<loc\b[^>]*>([\s\S]*?)<\/loc>/g
    let m
    while ((m = re.exec(xml))) out.push(unwrap(m[1]))
  }
  return Array.from(new Set(out.filter(Boolean))).sort()
}

function buildPayload(urls, siteUrl) {
  const u = new URL(siteUrl)
  const urlList = []
  for (const raw of urls) {
    let host
    try {
      host = new URL(raw).host
    } catch {
      continue
    }
    if (host === u.host) urlList.push(raw)
    if (urlList.length >= MAX_URLS) break
  }
  return {
    host: u.host,
    key: INDEXNOW_KEY,
    keyLocation: `${u.origin}/${INDEXNOW_KEY}.txt`,
    urlList,
  }
}

async function submit(payload, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    })
    return { ok: res.status === 200 || res.status === 202, status: res.status }
  } catch (error) {
    return { ok: false, status: 0, error }
  }
}

async function main({
  dir = 'out',
  siteUrl = process.env.SITE_URL || 'https://moedim.dev',
  fetchImpl,
  dryRun = process.env.INDEXNOW_DRY_RUN === '1',
  log = console.log,
  warn = console.log,
} = {}) {
  try {
    const urls = collectUrls(dir)
    if (urls.length === 0) {
      log(`indexnow: no sitemap URLs in ${dir}; skipped`)
      return { skipped: true, ok: true, status: null }
    }
    const payload = buildPayload(urls, siteUrl)
    if (payload.urlList.length === 0) {
      log(`indexnow: no sitemap URLs on ${payload.host || new URL(siteUrl).host} in ${dir}; skipped`)
      return { skipped: true, ok: true, status: null }
    }
    if (dryRun) {
      log(`indexnow: dry run, payload ${JSON.stringify(payload)}`)
      return { dryRun: true, ok: true, status: null, payload }
    }
    const result = await submit(payload, fetchImpl || fetch)
    if (result.ok) {
      log(`indexnow: submitted ${payload.urlList.length} URLs (HTTP ${result.status})`)
    } else {
      const detail = result.error ? `: ${result.error.message || result.error}` : ''
      warn(`::warning::indexnow: submission failed (HTTP ${result.status})${detail}`)
    }
    return { ...result, payload }
  } catch (error) {
    try {
      warn(`::warning::indexnow: submission failed (HTTP 0): ${error && error.message ? error.message : error}`)
    } catch {}
    return { ok: false, status: 0, error }
  }
}

module.exports = { INDEXNOW_KEY, ENDPOINT, collectUrls, buildPayload, submit, main }

if (require.main === module) {
  main().then(
    () => process.exit(0),
    () => process.exit(0),
  )
}
