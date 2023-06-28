export default function Head() {

  const meta = {
    title: 'Moedim.dev - Appointed Times',
    description: 'Messianic Judaism and beyond',
    image: '/images/logo.png',
  }

    return (
    <>
        <title>{meta.title}</title>
        <meta content="width=device-width, initial-scale=1" name="viewport" />
        <link rel="icon" href="/favicon.ico" />
        
        <meta name="robots" content="follow, index" />
        <meta name="description" content={meta.description} />
        <meta property="og:site_name" content={meta.title} />
        <meta property="og:description" content={meta.description} />
        <meta property="og:title" content={meta.title} />
        <meta property="og:image" content={meta.image} />

        <link
            rel="alternate"
            type="application/rss+xml"
            title="RSS"
            href="/feed.xml"
        />

        <link
          rel="preload"
          href="/fonts/Inter-roman.latin.var.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
    </>
  );
}
