import { cache } from "react";
import fs from "fs";
import matter from "gray-matter";
import { PostMetadata, TagData } from "./PostMetadata";
import { calculateReadingTime } from "./readingTime";

const folder = "posts/";

type SortOrder = 'asc' | 'desc';

// Convert tag to URL-friendly slug
export const tagToSlug = (tag: string): string => {
    return tag
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
};

// Local mirror of isDraft from app/lib/posts/draft.mjs (the source of truth). It is not imported because the vm test
// loaders (for example scripts/ui-theme.test.js, scripts/search.test.js, and other vm-based loaders) throw on unlisted
// modules. scripts/drafts.test.js holds the parity test between this function and draft.mjs.
export const isDraftPost = (data: unknown): boolean => {
    if (data === null || typeof data !== 'object') return false;
    const value = (data as Record<string, unknown>).draft;
    if (value === true) return true;
    return typeof value === 'string' && value.trim().toLowerCase() === 'true';
};

export const getPostMetadata = cache((sortOrder: SortOrder = 'desc'): PostMetadata[] => {
    const files = fs.readdirSync(folder);
    const mdPosts = files.filter((file) => file.endsWith(".md"));

    // get gray-matter data from each file.

    const posts = mdPosts.flatMap((fileName) =>  {
        const content = fs.readFileSync(`posts/${fileName}`, "utf8");
        const metadata = matter(content);

        // Drafts are excluded in every environment, including next dev.
        if (isDraftPost(metadata.data)) return [];

        const tagString = metadata.data.tags || metadata.data.tag || '';
        const tagsArray = typeof tagString === 'string' 
            ? tagString.split(',').map((tag: string) => tag.trim()).filter((tag: string) => tag.length > 0)
            : [];

        return [{
            title: metadata.data.title,
            date: metadata.data.date,
            subtitle: metadata.data.subtitle,
            description: metadata.data.description,
            author: metadata.data.author,
            tag: tagString,
            tags: tagsArray,
            slug: fileName.replace(".md", ""),
            coverImage: metadata.data.coverImage,
            readingTime: calculateReadingTime(metadata.content),
            series: typeof metadata.data.series === 'string' && metadata.data.series.trim() ? metadata.data.series.trim() : undefined,
        }];
    });

    // Sort posts by date; ties broken by slug (asc), and desc is the exact reverse of asc
    const compareAsc = (a: { date: string; slug: string }, b: { date: string; slug: string }) => {
        const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
        if (dateDiff) return dateDiff;
        return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    };
    const sortedPosts = posts.sort((a, b) => sortOrder === 'desc' ? compareAsc(b, a) : compareAsc(a, b));

    return sortedPosts;
});

export const getPostContent = cache((slug: string) => {
    const fileName = `${folder}${slug}.md`;

    const fileContent = fs.readFileSync(fileName,"utf-8");
    const content = matter(fileContent);
    return content;
});

export const getSlugParams = () => {
    const posts = getPostMetadata();
    return posts.map((post) => ({
        slug: post.slug,
    }));
}

export const getAllTags = (): TagData[] => {
    const posts = getPostMetadata();
    const tagMap = new Map<string, { tag: string; count: number }>();

    posts.forEach(post => {
        post.tags.forEach(tag => {
            const normalizedTag = tag.toLowerCase();
            const slug = tagToSlug(normalizedTag);
            
            if (tagMap.has(slug)) {
                const existing = tagMap.get(slug)!;
                existing.count++;
            } else {
                tagMap.set(slug, { tag: normalizedTag, count: 1 });
            }
        });
    });

    return Array.from(tagMap.entries())
        .map(([slug, { tag, count }]) => ({ tag, slug, count }))
        .sort((a, b) => b.count - a.count);
}

export const getPostsByTag = (tagSlug: string, sortOrder: SortOrder = 'desc'): PostMetadata[] => {
    const allPosts = getPostMetadata(sortOrder);
    
    return allPosts.filter(post => 
        post.tags.some(postTag => tagToSlug(postTag.toLowerCase()) === tagSlug)
    );
}

export const getTagParams = () => {
    const tags = getAllTags();
    return tags.map((tagData) => ({
        tag: tagData.slug,
    }));
}

export const getTagBySlug = (slug: string): TagData | undefined => {
    const tags = getAllTags();
    return tags.find(t => t.slug === slug);
}