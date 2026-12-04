import type { PostMetadata } from "../PostMetadata";
import { POST_VIEWS, postViewInitScript } from "../../lib/post-views/post-views.mjs";
import type { PostView } from "../../lib/post-views/post-views.mjs";
import type { PaginationResult } from "../../lib/pagination/pagination.mjs";
import { CompactView, GridView, ListView, MagazineView } from "./PostViews";
import ViewSwitcher from "./ViewSwitcher";
import Pager from "./Pager";

type ViewComponent = typeof MagazineView;

const VIEWS: Record<PostView, ViewComponent> = {
    magazine: MagazineView,
    grid: GridView,
    list: ListView,
    compact: CompactView,
};

export default function LatestPosts({ page, headingAs = "h2" }: { page: PaginationResult<PostMetadata>; headingAs?: "h1" | "h2" }) {
    const Heading = headingAs;
    const titleAs = headingAs === "h1" ? "h2" : "h3";

    return (
        <section id="latest" aria-labelledby="latest-heading" className="scroll-mt-24">
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <Heading id="latest-heading" className="font-serif text-2xl font-bold text-ink">Latest posts</Heading>
                    {page.totalPages > 1 && (
                        <span className="text-sm text-ink-muted">Page {page.page} of {page.totalPages}</span>
                    )}
                </div>
                <ViewSwitcher />
            </div>
            {page.items.length === 0 ? (
                <p className="text-ink-muted">No posts yet.</p>
            ) : (
                <>
                    <script dangerouslySetInnerHTML={{ __html: postViewInitScript() }} />
                    {POST_VIEWS.map((id) => {
                        const View = VIEWS[id];
                        return (
                            <div key={id} data-view-panel={id}>
                                <View posts={page.items} titleAs={titleAs} />
                            </div>
                        );
                    })}
                    <Pager page={page} />
                </>
            )}
        </section>
    );
}
