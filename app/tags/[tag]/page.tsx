import type { Metadata } from "next";
import ClientRedirect from "../../components/ClientRedirect";
import { getTagParams, getTagBySlug } from "../../components/PostsService";

export const generateStaticParams = async () => {
    return getTagParams();
}

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
    const { tag } = await params;
    const raw = getTagBySlug(tag)?.tag || tag;
    const t = raw.replace(/(^|\s)(\S)/g, (_, sp, c) => sp + c.toUpperCase());
    return {
        title: `Posts tagged “${t}”`,
        description: `Posts on Moedim.dev tagged “${t}”.`,
        alternates: { canonical: "/search" },
        robots: { index: false, follow: true },
    };
}

export default async function TagPage({ params }: { params: Promise<{ tag: string }> }) {
    const { tag: tagSlug } = await params;
    return <ClientRedirect to={"/search?tag=" + encodeURIComponent(tagSlug)} />;
}
