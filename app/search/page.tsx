import { Suspense } from "react";
import type { Metadata } from "next";
import { pageMetadata } from "../lib/seo/seo.mjs";
import PageHero from "../components/PageHero";
import SearchView from "../components/search/SearchView";

export const metadata: Metadata = {
    ...pageMetadata({ path: "/search" }),
    title: "Search",
    description: "Search every Moedim.dev post, tag and page — works offline.",
};

export default function SearchPage() {
    return (
        <>
            <PageHero title="Search" />
            <Suspense fallback={<p id="search-loading" className="text-ink-muted">Loading search…</p>}>
                <SearchView />
            </Suspense>
            <noscript>
                <style dangerouslySetInnerHTML={{ __html: "#search-loading{display:none!important}" }} />
                <p className="text-ink">
                    Search needs JavaScript. You can <a href="/" className="underline">browse the latest posts on the home page</a>.
                </p>
            </noscript>
        </>
    );
}
