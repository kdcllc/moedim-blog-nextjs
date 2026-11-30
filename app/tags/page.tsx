import type { Metadata } from "next";
import ClientRedirect from "../components/ClientRedirect";

export const metadata: Metadata = {
    title: "Tags",
    description: "Browse Moedim.dev posts by tag.",
    alternates: { canonical: "/search" },
    robots: { index: false, follow: true },
};

export default function TagsPage() {
    return <ClientRedirect to="/search" />;
}
