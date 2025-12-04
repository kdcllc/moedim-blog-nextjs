import Markdown from "markdown-to-jsx";
import Image from "next/image";
import Link from "next/link";
import { getPostContent, getSlugParams } from "../../components/PostsService";
import { formatDate } from "../../components/formatDate";
import { calculateReadingTime } from "../../components/readingTime";
import PostLicense from "../../components/PostLicense";

export const generateStaticParams = () => {
    return getSlugParams();
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const post = getPostContent(slug);
    const readingTime = calculateReadingTime(post.content);
    
    // Parse tags from the post metadata
    const tagString = post.data.tags || post.data.tag || '';
    const tags = typeof tagString === 'string' 
        ? tagString.split(',').map((tag: string) => tag.trim()).filter((tag: string) => tag.length > 0)
        : [];
    
    return (
        <div>
            {post.data.coverImage && (
                <div className="mb-8 -mx-6 lg:-mx-0 rounded-xl overflow-hidden">
                    <Image 
                        src={post.data.coverImage} 
                        alt={post.data.title}
                        width={1200}
                        height={600}
                        className="w-full h-64 md:h-96 object-cover"
                        priority
                    />
                </div>
            )}
            <div className="mb-12 pb-8 border-b border-stone-200 dark:border-stone-800">
                <h1 className="text-4xl md:text-5xl font-bold text-stone-50 mb-4 leading-tight">{post.data.title}</h1>
                <div className="flex items-center gap-4 text-base text-stone-400">
                    <div className="flex items-center gap-2">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                        </svg>
                        <span>{formatDate(post.data.date)}</span>
                    </div>
                    <span className="text-stone-600">|</span>
                    <div className="flex items-center gap-2">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>{readingTime}</span>
                    </div>
                </div>
                {tags.length > 0 && (
                    <div className="mt-6 flex flex-wrap gap-2">
                        {tags.map((tag, index) => {
                            const tagSlug = tag.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                            return (
                                <Link 
                                    key={index} 
                                    href={`/tags/${tagSlug}`}
                                    className="inline-flex items-center px-4 py-2 text-sm font-medium rounded-lg bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/50 transition-colors"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 mr-1.5">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 6h.008v.008H6V6z" />
                                    </svg>
                                    {tag}
                                </Link>
                            );
                        })}
                    </div>
                )}
            </div>
           <article className="prose prose-lg prose-invert prose-headings:text-stone-100 prose-p:text-stone-200 prose-a:text-amber-400 prose-p:leading-relaxed prose-strong:text-stone-100 max-w-none">
            <Markdown>{post.content}</Markdown>
           </article>
           <PostLicense />
        </div>
    )
}