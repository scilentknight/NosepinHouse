import { ok, fail, handleApiError } from "@/lib/api";
import { parseSeed } from "@/lib/shuffle";
import { discoveryFeedService, FEED_PAGE_SIZE } from "@/modules/product";

/** GET /api/products/feed?seed=<int>&offset=<int>&limit=<1..24> — homepage "Load more". */
export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const seed = parseSeed(params.get("seed"));
    if (!seed) return fail(400, "A valid feed seed is required.");
    const offset = Math.max(0, Number.parseInt(params.get("offset"), 10) || 0);
    const limit = Math.min(24, Math.max(1, Number.parseInt(params.get("limit"), 10) || FEED_PAGE_SIZE));
    const page = await discoveryFeedService.page({ seed, offset, limit });
    const response = ok(page);
    // Same seed + offset always returns the same page, so it can be cached briefly.
    response.headers.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
