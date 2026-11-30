const withSerwist = require('@serwist/next').default({
    swSrc: 'app/sw.ts',
    swDest: 'public/sw.js',
    disable: process.env.NODE_ENV === 'development',
    register: true,
    cacheOnNavigation: true,
    reloadOnOnline: false
});

// Build-time version info shown in the footer: package.json version + short commit SHA.
const { version: appVersion } = require('./package.json');
const commitSha = (() => {
    try {
        return require('child_process').execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
        return (process.env.GITHUB_SHA || '').slice(0, 7);
    }
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
    output: "export",
    reactStrictMode: true,
    images: { unoptimized: true },
    env: {
        NEXT_PUBLIC_APP_VERSION: appVersion,
        NEXT_PUBLIC_COMMIT_SHA: commitSha,
    }
    // Note: Build uses --webpack flag; Serwist's webpack plugin needs it
    // (Turbopack doesn't support webpack plugins)
};

module.exports = withSerwist(nextConfig);
