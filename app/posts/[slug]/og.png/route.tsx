import { ImageResponse } from "next/og";
import { getPostContent, getPostMetadata, getSlugParams } from "../../../components/PostsService";
import { formatDate } from "../../../components/formatDate";
import { seriesContext } from "../../../lib/series/series.mjs";

export const dynamic = "force-static";

export const generateStaticParams = () => {
    return getSlugParams();
};

const SIZE = { width: 1200, height: 630 };
// Light palette from styles/globals.css (rgb triplets as hex).
const CANVAS = "#faf7f0";
const INK = "#292524";
const INK_MUTED = "#57534e";
const ACCENT = "#b45309";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const post = getPostContent(slug);
    const title = String(post.data.title ?? "");
    const series = seriesContext(getPostMetadata(), slug);
    const date = formatDate(String(post.data.date ?? ""));
    const fontSize = title.length > 90 ? 56 : title.length > 50 ? 68 : 80;

    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "64px 80px",
                    background: CANVAS,
                    borderTop: `16px solid ${ACCENT}`,
                    color: INK,
                }}
            >
                <div style={{ display: "flex", fontSize: 32, color: ACCENT, letterSpacing: 1 }}>Moedim.dev</div>
                <div
                    style={{
                        display: "block",
                        fontSize,
                        lineHeight: 1.15,
                        lineClamp: 3,
                        textOverflow: "ellipsis",
                    } as React.CSSProperties}
                >
                    {title}
                </div>
                <div style={{ display: "flex", flexDirection: "column", fontSize: 30, color: INK_MUTED }}>
                    {series && <div style={{ display: "flex", color: ACCENT, marginBottom: 8 }}>{series.name}</div>}
                    <div style={{ display: "flex" }}>{date}</div>
                </div>
            </div>
        ),
        { ...SIZE },
    );
}
