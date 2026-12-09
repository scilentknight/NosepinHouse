import { ok, handleApiError } from "@/lib/api";
import { getCurrentUser, requireAdmin } from "@/lib/session";

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

/** Anonymous visitor id from the x-session-id header or nh_session_id cookie (validated). */
export function extractSessionId(request) {
  const fromHeader = request.headers.get("x-session-id");
  const fromCookie = request.cookies?.get?.("nh_session_id")?.value;
  const value = fromHeader || fromCookie || null;
  return value && SESSION_ID_PATTERN.test(value) ? value : null;
}

/** Personalised responses must never be stored by shared caches. */
function privateJson(response) {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export default class RecommendationController {
  constructor(recommendationService) {
    this.service = recommendationService;
  }

  async visitor(request) {
    const user = await getCurrentUser();
    return { userId: user?.id ? Number(user.id) : null, sessionId: extractSessionId(request) };
  }

  async getPersonalized(request) {
    try {
      const { searchParams } = new URL(request.url);
      const context = ["HOME", "CART", "API"].includes(searchParams.get("context")) ? searchParams.get("context") : "HOME";
      const items = await this.service.getPersonalized({
        ...(await this.visitor(request)),
        limit: searchParams.get("limit"),
        context,
      });
      return privateJson(ok(items));
    } catch (error) {
      return handleApiError(error);
    }
  }

  async getForProduct(request, productId) {
    try {
      const { searchParams } = new URL(request.url);
      const items = await this.service.getForProduct({
        ...(await this.visitor(request)),
        productId,
        limit: searchParams.get("limit"),
      });
      return privateJson(ok(items));
    } catch (error) {
      return handleApiError(error);
    }
  }

  /** Non-personalised lists (trending, most-viewed, bestsellers, new arrivals). */
  async getList(request, kind) {
    try {
      const limit = new URL(request.url).searchParams.get("limit");
      const handlers = {
        trending: () => this.service.getTrending({ limit }),
        "most-viewed": () => this.service.getMostViewed({ limit }),
        bestsellers: () => this.service.getBestsellers({ limit }),
        "new-arrivals": () => this.service.getNewArrivals({ limit }),
      };
      const response = ok(await handlers[kind]());
      response.headers.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return response;
    } catch (error) {
      return handleApiError(error);
    }
  }

  async track(request) {
    try {
      const body = await request.json().catch(() => ({}));
      const result = await this.service.trackEvent({
        ...(await this.visitor(request)),
        productId: body.productId,
        eventType: body.eventType,
        metadata: body.metadata && typeof body.metadata === "object" ? { strategy: String(body.metadata.strategy ?? "").slice(0, 40) } : null,
      });
      return privateJson(ok(result));
    } catch (error) {
      return handleApiError(error);
    }
  }

  async getAnalytics(request) {
    try {
      await requireAdmin();
      const days = new URL(request.url).searchParams.get("days");
      return privateJson(ok(await this.service.getAnalytics({ days })));
    } catch (error) {
      return handleApiError(error);
    }
  }
}
