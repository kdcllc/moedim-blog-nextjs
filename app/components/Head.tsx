export default function Head() {

    return (
    <>
        <link rel="icon" href="/favicon.ico" />
        <link rel="icon" href="/images/logo-mark.svg" type="image/svg+xml" />
        
        <meta name="robots" content="follow, index" />

        {/* PWA Meta Tags */}
        <meta name="application-name" content="Moedim Blog" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Moedim Blog" />
        <meta name="format-detection" content="telephone=no" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#faf7f0" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#1c1917" />
        
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/images/apple-touch-icon.png" />

        <link
            rel="alternate"
            type="application/rss+xml"
            title="RSS"
            href="/feed.xml"
        />
    </>
  );
}
