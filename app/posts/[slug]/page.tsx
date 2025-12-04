import Markdown from "markdown-to-jsx";
import Image from "next/image";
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
            </div>
           <article className="prose prose-lg prose-invert prose-headings:text-stone-100 prose-p:text-stone-200 prose-a:text-amber-400 prose-p:leading-relaxed prose-strong:text-stone-100 max-w-none">
            <Markdown>{post.content}</Markdown>
           </article>
           <PostLicense />
        </div>
    )
}