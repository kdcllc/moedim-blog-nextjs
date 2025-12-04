import Link from "next/link";
import Image from "next/image";
import { PostMetadata } from "./PostMetadata";
import { formatDate } from "./formatDate";

const PostPreview = (props: PostMetadata) => {

    return (
        <div className="post-card">
            {props.coverImage && (
                <div className="mb-4 -mx-8 -mt-8 rounded-t-xl overflow-hidden">
                    <Link href={`/posts/${props.slug}`}>
                        <Image 
                            src={props.coverImage} 
                            alt={props.title}
                            width={800}
                            height={400}
                            className="w-full h-48 object-cover hover:scale-105 transition-transform duration-300"
                        />
                    </Link>
                </div>
            )}
            <div className="flex items-center gap-3 text-sm text-stone-500 dark:text-stone-400 mb-3">
                <div className="flex items-center gap-1.5">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                    </svg>
                    <span>{formatDate(props.date)}</span>
                </div>
                {props.readingTime && (
                    <>
                        <span className="text-stone-600 dark:text-stone-600">|</span>
                        <div className="flex items-center gap-1.5">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span>{props.readingTime}</span>
                        </div>
                    </>
                )}
            </div>

            <Link href={`/posts/${props.slug}`} className="block group">
                <h2 className="text-xl font-semibold text-amber-800 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-300 mb-3 transition-colors">{props.title}</h2>
            </Link>

            {props.subtitle && <p className="text-stone-600 dark:text-stone-300 font-medium mb-2">{props.subtitle}</p>}
            <p className="text-stone-700 dark:text-stone-400 leading-relaxed">{props.description}</p>
        </div>
    );
}

export default PostPreview;