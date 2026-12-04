import Link from "next/link";
import PageHero from "./components/PageHero";
import {getPostMetadata} from "./components/PostsService";
import JsonLd from "./components/JsonLd";
import LatestPosts from "./components/latest/LatestPosts";
import { formatDate } from "./components/formatDate";
import { paginate } from "./lib/pagination/pagination.mjs";
import { pageMetadata, websiteJsonLd } from "./lib/seo/seo.mjs";

export const metadata = pageMetadata({ path: "/" });

// Frontmatter dates are YYYY/M/D; emit zero-padded ISO YYYY-MM-DD, or undefined when unparseable.
const toIsoDate = (date: string): string | undefined => {
    const m = /^\s*(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s*$/.exec(String(date));
    if (!m) return undefined;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]); const dt = new Date(y, mo - 1, d); if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return undefined;
    return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
};

const HomePage = () => {

    const posts = getPostMetadata();

    return (
      <>
        <JsonLd data={websiteJsonLd()} />
        <PageHero
          eyebrow="Appointed Times"
          title="Perspectives on Faith, History, and Life"
          description="Exploring Jewish tradition and identity with the belief in Yeshua as Messiah, interpreting both the Hebrew Scriptures and the Messianic Writings through a distinctly Jewish lens."
        >
          <a href="#latest" className="btn">Read latest</a>
          <Link href="/about" className="btn-outline">About</Link>
          {posts.length > 0 && (
            <p className="w-full text-sm text-ink-muted">
              {posts.length}&nbsp;{posts.length === 1 ? "article" : "articles"} · Updated <time dateTime={toIsoDate(posts[0].date)}>{formatDate(posts[0].date)}</time>
            </p>
          )}
        </PageHero>
        <LatestPosts page={paginate(posts, 1)!} />
      </>
    )
}

export default HomePage;
