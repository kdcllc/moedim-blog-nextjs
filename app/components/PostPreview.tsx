import Link from "next/link";
import Image from "next/image";
import { PostMetadata } from "./PostMetadata";
import PostMeta from "./PostMeta";
import TagChip from "./TagChip";

const PostPreview = (props: PostMetadata) => {
    const href = `/posts/${props.slug}`;

    return (
        <article className="card group relative flex flex-col overflow-hidden p-0">
            {props.coverImage && (
                <div className="overflow-hidden">
                    <Image
                        src={props.coverImage}
                        alt=""
                        width={800}
                        height={450}
                        sizes="(min-width: 768px) 50vw, 100vw"
                        className="aspect-[16/9] w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                    />
                </div>
            )}
            <div className="flex flex-1 flex-col p-6">
                <PostMeta date={props.date} readingTime={props.readingTime} className="mb-3" />

                <h2 className="mb-3 font-serif text-xl font-semibold text-ink transition-colors group-hover:text-accent">
                    <Link href={href} className="after:absolute after:inset-0 focus-visible:outline-none">
                        {props.title}
                    </Link>
                </h2>

                {props.subtitle && <p className="mb-2 font-medium text-ink">{props.subtitle}</p>}
                <p className="line-clamp-3 leading-relaxed text-ink-muted">{props.description}</p>

                {props.tags && props.tags.length > 0 && (
                    <div className="relative z-10 mt-4 flex flex-wrap gap-2">
                        {props.tags.map((tag) => (
                            <TagChip key={tag} tag={tag} />
                        ))}
                    </div>
                )}
            </div>
        </article>
    );
}

export default PostPreview;
