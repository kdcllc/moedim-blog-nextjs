import type { Metadata } from "next";
import PageHero from "../components/PageHero";
import SavedPosts from "../components/offline/SavedPosts";
import TryAgainButton from "../components/offline/TryAgainButton";

export const metadata: Metadata = {
    title: "Offline",
    robots: { index: false, follow: true },
};

export default function OfflinePage() {
    return (
        <>
            <PageHero
                title="You're offline"
                description="This page hasn't been saved on this device yet. It will load when your connection is back."
            >
                <TryAgainButton />
            </PageHero>
            <p className="mb-12 text-ink">
                Meanwhile, go to <a href="/" className="text-accent underline hover:text-accent-strong">Home</a> or{" "}
                <a href="/search" className="text-accent underline hover:text-accent-strong">Search</a>. Search works offline.
            </p>
            <SavedPosts />
        </>
    );
}
