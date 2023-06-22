import fs from "fs";
import matter from "gray-matter";
import { PostMetadata } from "./PostMetadata";

const folder = "posts/";

export const getPostMetadata = (): PostMetadata[] => {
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
            tag: metadata.data.tags,
            slug: fileName.replace(".md", ""),
        };
    });

    return posts;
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