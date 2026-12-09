import { ok, handleApiError } from "@/lib/api";
import { requireUser } from "@/lib/session";

/** Per-user data: never cached by browsers or shared caches. */
function privateResponse(response) {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export default class NotificationController {
  constructor(notificationService) {
    this.notificationService = notificationService;
  }

  /** GET /api/notifications?cursor=&limit=&unread=1&category=orders */
  async list(request) {
    try {
      const user = await requireUser();
      const url = new URL(request.url);
      const data = await this.notificationService.list(user.id, {
        cursor: url.searchParams.get("cursor"),
        limit: url.searchParams.get("limit"),
        unreadOnly: url.searchParams.get("unread") === "1",
        category: url.searchParams.get("category"),
      });
      return privateResponse(ok(data));
    } catch (error) {
      return handleApiError(error);
    }
  }

  /** GET /api/notifications/poll?after=<lastSeenId>: unread counts plus anything new. */
  async poll(request) {
    try {
      const user = await requireUser();
      const after = new URL(request.url).searchParams.get("after");
      return privateResponse(ok(await this.notificationService.poll(user.id, after)));
    } catch (error) {
      return handleApiError(error);
    }
  }

  /** PATCH /api/notifications  body: { ids?: number[], category?: string }. Omit ids to mark all. */
  async markAsRead(request) {
    try {
      const user = await requireUser();
      const body = await request.json().catch(() => ({}));
      const ids = body.ids !== undefined ? body.ids : body.id !== undefined ? [body.id] : null;
      const data = await this.notificationService.markRead(user.id, { ids, category: body.category ?? null });
      return privateResponse(ok(data, "Marked as read"));
    } catch (error) {
      return handleApiError(error);
    }
  }
}
