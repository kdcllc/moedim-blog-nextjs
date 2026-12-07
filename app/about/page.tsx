import fs from "fs";
import path from "path";
import matter from "gray-matter";
import type { Metadata } from "next";
import { absoluteUrl, pageMetadata } from "../lib/seo/seo.mjs";
import JsonLd from "../components/JsonLd";
import PageHero from "../components/PageHero";
import AnnotatedMarkdown from "../components/AnnotatedMarkdown";

const ABOUT_FILE = "app/about/about.md";
const REQUIRED_FIELDS = ["title", "description", "summaryTitle", "summary"] as const;

// The page text lives in about.md; a missing or empty field fails the build instead of rendering a blank section.
function loadAbout() {
  const { data, content } = matter(fs.readFileSync(path.join(process.cwd(), ABOUT_FILE), "utf8"));
  for (const field of REQUIRED_FIELDS) {
    if (typeof data[field] !== "string" || !data[field].trim()) {
      throw new Error(`${ABOUT_FILE}: missing or empty frontmatter field "${field}"`);
    }
  }
  return {
    title: data.title as string,
    description: data.description as string,
    summaryTitle: data.summaryTitle as string,
    summary: data.summary as string,
    body: content,
  };
}

// Metadata must stay a const export (ui-theme.test.js checks for it), so its description is read at module load;
// the page content below is read on every render so `next dev` picks up edits to about.md.
const { description } = loadAbout();

export const metadata: Metadata = {
  ...pageMetadata({ path: "/about" }),
  title: "About",
  description,
};

const AboutPage = () => {
  const about = loadAbout();
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "AboutPage", name: "About", url: absoluteUrl("/about"), description }} />
      <PageHero title={about.title} description={about.description} />

      <article className="prose prose-lg mx-auto max-w-[43rem]">
        <AnnotatedMarkdown>{about.body}</AnnotatedMarkdown>

        <div className="card mt-12 p-6 bg-surface-muted">
          <h3 className="text-accent mt-0 mb-3">{about.summaryTitle}</h3>
          <p className="mb-0">{about.summary}</p>
        </div>
      </article>
    </>
  );
};

export default AboutPage;
