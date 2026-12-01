import { feastsIcs } from "../lib/feasts/ics.mjs";

export const dynamic = "force-static";

export function GET() {
    const year = new Date().getUTCFullYear();
    return new Response(feastsIcs(year - 1, year + 10), {
        headers: { "Content-Type": "text/calendar; charset=utf-8" },
    });
}
