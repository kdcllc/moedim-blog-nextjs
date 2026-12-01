import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "../../lib/seo/seo.mjs";
import { getPostContent, getPostMetadata } from "../../components/PostsService";
import { formatDate } from "../../components/formatDate";
import { buildWordIndex, lexiconUrl } from "../../lib/words/words.mjs";

const SCRIPT_RUNS = /([\u0590-\u05FF\uFB1D-\uFB4F]+)|([\u0370-\u03FF\u1F00-\u1FFF]+)/g;

/** Wraps runs of Hebrew and Greek in language-tagged spans; other text is left as is. */
function markScripts(text: string) {
    const out: ReactNode[] = [];
    let last = 0;
    const re = new RegExp(SCRIPT_RUNS.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        const at = m.index;
        if (at > last) out.push(text.slice(last, at));
        out.push(m[1]
            ? <span key={at} lang="he" dir="rtl">{m[0]}</span>
            : <span key={at} lang="grc">{m[0]}</span>);
        last = at + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
}

export const dynamicParams = false;

const linkClass = "rounded transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function loadIndex() {
    return buildWordIndex(
        getPostMetadata().map((post) => ({
            slug: post.slug,
            title: post.title,
            date: post.date,
            content: getPostContent(post.slug).content,
        })),
    );
}

export const generateStaticParams = () => loadIndex().map((e) => ({ id: e.id }));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params;
    const entry = loadIndex().find((e) => e.id === id);
    if (!entry) return {};
    return {
        ...pageMetadata({ path: `/words/${id}` }),
        title: `${entry.strongs} ${entry.translit ?? entry.lemma ?? ""}`.trim(),
        description: entry.gloss ?? `Posts that cite Strong's ${entry.strongs}.`,
    };
}

export default async function WordPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const entry = loadIndex().find((e) => e.id === id);
    if (!entry) notFound();

    return (
        <article>
            <h1 className="font-serif text-3xl font-bold text-ink md:text-4xl">
                {entry.lemma ? (
                    <>
                        <span lang={entry.lang === "hebrew" ? "he" : "grc"} dir={entry.lang === "hebrew" ? "rtl" : undefined}>{entry.lemma}</span>
                        {entry.translit && <>{" "}<span className="ml-3 text-2xl font-normal italic text-ink-muted">{entry.translit}</span></>}
                    </>
                ) : (
                    entry.strongs
                )}
            </h1>
            <p className="mt-4 text-lg text-ink-muted">
                <span className="font-medium text-ink">{entry.strongs}</span>
                {" · "}
                {entry.gloss ?? "No definition yet"}
            </p>
            {entry.note && <p className="mt-2 text-sm text-ink-muted">{markScripts(entry.note)}</p>}
            <p className="mt-6">
                <a
                    href={lexiconUrl(entry.strongs)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-accent underline underline-offset-2 ${linkClass}`}
                >
                    Look up {entry.strongs} in Blue Letter Bible
                    <span className="sr-only"> (opens in new tab)</span>
                </a>
            </p>
            <section className="mt-10">
                <h2 className="font-serif text-2xl font-bold text-ink">Posts that cite {entry.strongs}</h2>
                <ul className="mt-4 space-y-1.5">
                    {entry.posts.map((post) => (
                        <li key={post.slug} className="text-base text-ink">
                            <Link href={`/posts/${post.slug}`} className={`underline underline-offset-2 ${linkClass}`}>{post.title}</Link>
                            {post.date && <span className="text-ink-muted"> · {formatDate(post.date)}</span>}
                        </li>
                    ))}
                </ul>
            </section>
            <p className="mt-10">
                <Link href="/words" className={`text-accent underline underline-offset-2 ${linkClass}`}>All word studies</Link>
            </p>
        </article>
    );
}
