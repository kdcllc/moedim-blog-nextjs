import Link from "next/link";

type NavPost = { slug: string; title: string };

export default function PostNav({ prev, next }: { prev?: NavPost; next?: NavPost }) {
    if (!prev && !next) return null;
    return (
        <nav aria-label="More posts" className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {prev ? (
                <Link href={`/posts/${prev.slug}`} className="card group block p-5">
                    <span className="block text-xs font-medium uppercase tracking-widest text-ink-subtle">Previous</span>
                    <span className="mt-1 block font-serif text-lg font-semibold text-ink group-hover:text-accent transition-colors">{prev.title}</span>
                </Link>
            ) : (
                <div className="hidden sm:block" />
            )}
            {next && (
                <Link href={`/posts/${next.slug}`} className="card group block p-5 sm:text-right sm:col-start-2">
                    <span className="block text-xs font-medium uppercase tracking-widest text-ink-subtle">Next</span>
                    <span className="mt-1 block font-serif text-lg font-semibold text-ink group-hover:text-accent transition-colors">{next.title}</span>
                </Link>
            )}
        </nav>
    );
}
