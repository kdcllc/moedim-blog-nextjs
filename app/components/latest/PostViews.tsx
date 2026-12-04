import Link from "next/link";
import Image from "next/image";
import type { PostMetadata } from "../PostMetadata";
import PostMeta from "../PostMeta";
import TagChip from "../TagChip";

type ViewProps = { posts: PostMetadata[]; titleAs?: "h2" | "h3" };

// Cards carry their own focus ring for h3 titles; h2 titles are covered by the shared card class.
const CARD_FOCUS =
    "has-[h3_a:focus-visible]:outline has-[h3_a:focus-visible]:outline-2 has-[h3_a:focus-visible]:outline-offset-2 has-[h3_a:focus-visible]:outline-ring";
const CARD = `card group relative flex flex-col overflow-hidden p-0 ${CARD_FOCUS}`;
const STRETCHED = "after:absolute after:inset-0 focus-visible:outline-none";
const ROW_STRETCHED = "after:absolute after:inset-0";
const ROW_LINK =
    "rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const ZOOM = "transition-transform duration-300 motion-safe:group-hover:scale-105";

const Tags = ({ tags, className = "" }: { tags?: string[]; className?: string }) =>
    tags && tags.length > 0 ? (
        <div className={`relative z-10 flex flex-wrap gap-2 ${className}`}>
            {tags.map((tag) => (
                <TagChip key={tag} tag={tag} />
            ))}
        </div>
    ) : null;

function StandardCard({ post, Title }: { post: PostMetadata; Title: "h2" | "h3" }) {
    return (
        <article className={CARD}>
            {post.coverImage && (
                <div className="overflow-hidden">
                    <Image
                        src={post.coverImage}
                        alt=""
                        width={800}
                        height={450}
                        sizes="(min-width: 768px) 50vw, 100vw"
                        className={`aspect-[16/9] w-full object-cover ${ZOOM}`}
                    />
                </div>
            )}
            <div className="flex flex-1 flex-col p-6">
                <PostMeta date={post.date} readingTime={post.readingTime} className="mb-3" />
                <Title className="mb-3 font-serif text-xl font-semibold text-ink transition-colors group-hover:text-accent text-balance">
                    <Link href={`/posts/${post.slug}`} className={STRETCHED}>
                        {post.title}
                    </Link>
                </Title>
                <p className="line-clamp-3 leading-relaxed text-ink-muted">{post.description}</p>
                <Tags tags={post.tags} className="mt-4" />
            </div>
        </article>
    );
}

function FeatureCard({ post, Title }: { post: PostMetadata; Title: "h2" | "h3" }) {
    const hasCover = Boolean(post.coverImage);
    return (
        <article className={`${CARD} ${hasCover ? "md:flex-row" : ""}`}>
            {post.coverImage && (
                <div className="overflow-hidden md:w-3/5 md:shrink-0">
                    <Image
                        src={post.coverImage}
                        alt=""
                        width={1200}
                        height={675}
                        priority
                        sizes="(min-width: 1024px) 480px, (min-width: 768px) 60vw, 100vw"
                        className={`aspect-[16/9] w-full object-cover md:h-full md:aspect-auto ${ZOOM}`}
                    />
                </div>
            )}
            <div className="flex min-w-0 flex-1 flex-col justify-center p-6 md:p-8">
                <PostMeta date={post.date} readingTime={post.readingTime} className="mb-3" />
                <Title className="mb-3 font-serif text-2xl font-bold leading-snug text-ink transition-colors group-hover:text-accent sm:text-3xl text-balance">
                    <Link href={`/posts/${post.slug}`} className={STRETCHED}>
                        {post.title}
                    </Link>
                </Title>
                {post.subtitle && <p className="mb-2 font-medium text-ink">{post.subtitle}</p>}
                <p className="line-clamp-3 leading-relaxed text-ink-muted">{post.description}</p>
                <Tags tags={post.tags} className="mt-4" />
            </div>
        </article>
    );
}

export function MagazineView({ posts, titleAs = "h3" }: ViewProps) {
    if (posts.length === 0) return null;
    const Title = titleAs;
    const [first, ...rest] = posts;
    return (
        <div className="space-y-6">
            <FeatureCard post={first} Title={Title} />
            {rest.length > 0 && (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {rest.map((post) => (
                        <StandardCard key={post.slug} post={post} Title={Title} />
                    ))}
                </div>
            )}
        </div>
    );
}

export function GridView({ posts, titleAs = "h3" }: ViewProps) {
    if (posts.length === 0) return null;
    const Title = titleAs;
    return (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {posts.map((post) => (
                <StandardCard key={post.slug} post={post} Title={Title} />
            ))}
        </div>
    );
}

export function ListView({ posts, titleAs = "h3" }: ViewProps) {
    if (posts.length === 0) return null;
    const Title = titleAs;
    return (
        <ul role="list" className="divide-y divide-line border-y border-line">
            {posts.map((post) => (
                <li key={post.slug} className="group relative flex gap-4 py-5 sm:gap-6">
                    {post.coverImage && (
                        <div className="w-28 shrink-0 overflow-hidden rounded-lg sm:w-40">
                            <Image
                                src={post.coverImage}
                                alt=""
                                width={320}
                                height={240}
                                sizes="(min-width: 640px) 160px, 112px"
                                className={`aspect-[4/3] w-full object-cover ${ZOOM}`}
                            />
                        </div>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col">
                        <PostMeta date={post.date} readingTime={post.readingTime} className="mb-2" />
                        <Title className="mb-2 font-serif text-lg font-semibold leading-snug text-ink transition-colors group-hover:text-accent text-balance">
                            <Link href={`/posts/${post.slug}`} className={`${ROW_STRETCHED} ${ROW_LINK}`}>
                                {post.title}
                            </Link>
                        </Title>
                        <p className="line-clamp-2 leading-relaxed text-ink-muted">{post.description}</p>
                        <Tags tags={post.tags} className="mt-3" />
                    </div>
                </li>
            ))}
        </ul>
    );
}

export function CompactView({ posts, titleAs = "h3" }: ViewProps) {
    if (posts.length === 0) return null;
    const Title = titleAs;
    return (
        <ol role="list" className="divide-y divide-line border-y border-line">
            {posts.map((post) => (
                <li
                    key={post.slug}
                    className="relative flex min-h-[2.75rem] flex-col justify-center gap-1 py-2 sm:flex-row sm:items-center sm:gap-6"
                >
                    <PostMeta date={post.date} readingTime={post.readingTime} className="sm:w-60 sm:shrink-0" />
                    <Title className="min-w-0 font-serif text-base font-semibold leading-snug text-ink text-balance">
                        <Link href={`/posts/${post.slug}`} className={`${ROW_STRETCHED} ${ROW_LINK} hover:text-accent`}>
                            {post.title}
                        </Link>
                    </Title>
                </li>
            ))}
        </ol>
    );
}
