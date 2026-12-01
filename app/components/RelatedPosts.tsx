import Link from "next/link";
import Image from "next/image";
import { PostMetadata } from "./PostMetadata";
import PostMeta from "./PostMeta";

// Same focus ring as NavLinks' FOCUS, shown on the whole card when its link is keyboard-focused (:focus-visible).
const CARD_FOCUS =
    "has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-offset-2 has-[a:focus-visible]:ring-offset-canvas";

export default function RelatedPosts({ posts }: { posts: PostMetadata[] }) {
    if (posts.length === 0) return null;
    return (
        <section aria-labelledby="read-next" className="mt-12">
            <h2 id="read-next" className="mb-4 font-serif text-2xl font-semibold text-ink">Read next</h2>
            <ul className="grid grid-cols-1 gap-4">
                {posts.map((post) => (
                    <li key={post.slug} className={`card group relative flex items-start gap-4 p-4 ${CARD_FOCUS}`}>
                        {post.coverImage && (
                            <Image
                                src={post.coverImage}
                                alt=""
                                width={96}
                                height={96}
                                sizes="6rem"
                                className="h-20 w-20 shrink-0 rounded-md object-cover sm:h-24 sm:w-24"
                            />
                        )}
                        <div className="min-w-0 flex-1">
                            <PostMeta date={post.date} className="mb-1" />
                            <h3 className="font-serif text-lg font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
                                <Link href={`/posts/${post.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
                                    {post.title}
                                </Link>
                            </h3>
                            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink-muted">{post.description}</p>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}
