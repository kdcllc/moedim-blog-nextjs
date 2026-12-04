import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LatestPosts from "../../components/latest/LatestPosts";
import { getPostMetadata } from "../../components/PostsService";
import { pageCount, pageHref, paginate, parsePageParam, staticPageParams } from "../../lib/pagination/pagination.mjs";
import { pageMetadata } from "../../lib/seo/seo.mjs";

export const dynamicParams = false;

export const generateStaticParams = () => staticPageParams(getPostMetadata().length);

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
    const { page } = await params;
    const n = parsePageParam(page);
    if (n === null) notFound();
    const totalPages = pageCount(getPostMetadata().length);
    return {
        title: `Latest posts — Page ${n}`,
        description: `Page ${n} of ${totalPages} of the latest Moedim posts.`,
        ...pageMetadata({ path: pageHref(n) }),
    };
}

export default async function LatestPage({ params }: { params: Promise<{ page: string }> }) {
    const { page } = await params;
    const n = parsePageParam(page);
    if (n === null) notFound();
    const result = paginate(getPostMetadata(), n);
    if (result === null) notFound();
    return <LatestPosts page={result} headingAs="h1" />;
}
