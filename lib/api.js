import { NextResponse } from "next/server";
import { ApiError } from "@/lib/session";
import AppError from "@/core/errors/AppError";

export function ok(data, message = "") {
    return NextResponse.json({ success: true, message, data });
}

/** Error response. `errors` (field -> messages[]) is included for validation failures. */
export function fail(status, message, errors) {
    const body = { success: false, message, data: null };
    if (errors && Object.keys(errors).length) body.errors = errors;
    return NextResponse.json(body, { status });
}

export function handleApiError(error) {
    if (error instanceof ApiError || error instanceof AppError) {
        return fail(error.statusCode || error.status, error.message, error.errors);
    }
    if (error?.statusCode || error?.status) {
        return fail(error.statusCode || error.status, error.message, error.errors);
    }
    // Unknown errors are logged server-side only; clients never see internals or stack traces.
    console.error("[api] unhandled error:", error?.message ?? error);
    return fail(500, "Something went wrong. Please try again.");
}

/**
 * Lets browsers and CDNs reuse a public, non-personal response for `seconds`, then serve it
 * stale while refreshing. Never use on anything that depends on who is signed in.
 */
export function publicCache(response, seconds = 60) {
    if (response?.ok) response.headers.set("Cache-Control", `public, max-age=${seconds}, stale-while-revalidate=${seconds * 5}`);
    return response;
}
