/** @type {import('next-sitemap').IConfig} */
module.exports = {
    siteUrl: process.env.SITE_URL || 'https://example.com',
    generateRobotsTxt: true, // (optional)
    exclude: ['/tags', '/tags/*', '/offline', '/feasts.ics', '/posts/*/og.png'],
    // ...other options
}