import Link from "next/link";
import PostPreview from "./components/PostPreview";
import PageHero from "./components/PageHero";
import {getPostMetadata} from "./components/PostsService";
import JsonLd from "./components/JsonLd";
import { pageMetadata, websiteJsonLd } from "./lib/seo/seo.mjs";

export const metadata = pageMetadata({ path: "/" });

const HomePage = () => {

    const postsMetaData = getPostMetadata();

    const postsPreview = postsMetaData.map((post) =>(
      <PostPreview key={post.slug} {...post} />
    ));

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
        </PageHero>
        <section id="latest" aria-labelledby="latest-heading">
          <h2 id="latest-heading" className="mb-6 font-serif text-2xl font-bold text-ink">Latest posts</h2>
          <div className="grid gap-6 md:grid-cols-2">{postsPreview}</div>
        </section>
      </>
    )
}

export default HomePage;
