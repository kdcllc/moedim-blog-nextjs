// AI crawlers named with explicit Allow groups in robots.txt. Order is part of the contract.
const AI_CRAWLERS = Object.freeze([
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-User',
    'Claude-SearchBot',
    'PerplexityBot',
    'Perplexity-User',
    'Google-Extended',
    'Applebot-Extended',
    'CCBot',
    'Meta-ExternalAgent',
    'Amazonbot',
    'Bytespider',
    'DuckAssistBot',
    'cohere-ai',
])

// Post dates are `YYYY/M/D`; parsed as UTC midnight (same rule as scripts/gen-rss.js parseDate).
// Returns an ISO string, or null when the post or its date is missing/unparseable. Never throws.
function postLastmod(slug, root = __dirname) {
    try {
        const fs = require('fs')
        const path = require('path')
        const matter = require('gray-matter')
        const file = path.join(root, 'posts', `${slug}.md`)
        if (!fs.existsSync(file)) return null
        const value = matter(fs.readFileSync(file, 'utf8')).data.date
        if (value === undefined || value === null) return null
        let date
        if (value instanceof Date) {
            date = value
        } else {
            const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(String(value).trim())
            if (!m) return null
            date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
        }
        return Number.isNaN(date.getTime()) ? null : date.toISOString()
    } catch {
        return null
    }
}

/** @type {import('next-sitemap').IConfig} */
module.exports = {
    siteUrl: process.env.SITE_URL || 'https://example.com',
    generateRobotsTxt: true, // (optional)
    exclude: ['/tags', '/tags/*', '/offline', '/feasts.ics', '/posts/*/og.png', '/contact/sent', '/contact/error', '/contact/check-email', '/contact/confirmed', '/contact/unsubscribed', '/contact/link-invalid'],
    robotsTxtOptions: {
        policies: [
            { userAgent: '*', allow: '/' },
            ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow: '/' })),
        ],
    },
    async transform(config, loc) {
        const match = /^\/posts\/([^/]+)$/.exec(loc)
        const lastmod =
            (match && postLastmod(match[1])) ||
            (config.autoLastmod ? new Date().toISOString() : undefined)
        return {
            loc,
            lastmod,
            changefreq: config.changefreq,
            priority: config.priority,
            alternateRefs: config.alternateRefs ?? [],
            trailingSlash: config.trailingSlash,
        }
    },
    // ...other options
}

module.exports.AI_CRAWLERS = AI_CRAWLERS
module.exports.postLastmod = postLastmod
