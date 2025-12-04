import fs from "fs";
import matter from "gray-matter";
import { PostMetadata } from "./PostMetadata";
import { calculateReadingTime } from "./readingTime";

const folder = "posts/";

type SortOrder = 'asc' | 'desc';

export const getPostMetadata = (sortOrder: SortOrder = 'desc'): PostMetadata[] => {
    const files = fs.readdirSync(folder);
    const mdPosts = files.filter((file) => file.endsWith(".md"));

    // get gray-matter data from each file.

    const posts = mdPosts.map((fileName) =>  {
        const content = fs.readFileSync(`posts/${fileName}`, "utf8");
        const metadata = matter(content);

        return {
            title: metadata.data.title,
            date: metadata.data.date,
            subtitle: metadata.data.subtitle,
            description: metadata.data.description,
            author: metadata.data.author,
            tag: metadata.data.tags || metadata.data.tag,
            slug: fileName.replace(".md", ""),
            coverImage: metadata.data.coverImage,
            readingTime: calculateReadingTime(metadata.content),
        };
    });

    // Sort posts by date
    const sortedPosts = posts.sort((a, b) => {
        const dateA = new Date(a.date).getTime();
        const dateB = new Date(b.date).getTime();
        
        return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
    });

    return sortedPosts;
}

export const getPostContent = (slug: string) => {
    const fileName = `${folder}${slug}.md`;

    const fileContent = fs.readFileSync(fileName,"utf-8");
    const content = matter(fileContent);
    return content;    
}

export const getSlugParams = () => {
    const posts = getPostMetadata();
    return posts.map((post) => ({
        slug: post.slug,
    }));
}