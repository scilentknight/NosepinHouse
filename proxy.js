import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
// Pages only for signed-out visitors. A signed-in user has already verified their email, so
// /verify-otp is pointless for them. /forgot-password and /reset-password stay open: signed-in
// customers use them as "Change password" from their account page.
const GUEST_ONLY = new Set(["/login", "/register", "/verify-otp"]);
export async function proxy(request) {
    const { pathname } = request.nextUrl;
    // Must match `useSecureCookies` in lib/auth.js: in production the session cookie carries the
    // __Secure- prefix, and getToken would otherwise guess from NEXTAUTH_URL and miss it on http.
    const token = await getToken({
        req: request,
        secret: process.env.NEXTAUTH_SECRET,
        secureCookie: process.env.NODE_ENV === "production",
    });
    if (GUEST_ONLY.has(pathname)) {
        if (token) {
            const dashboardUrl = token.role === "ADMIN" ? "/admin" : "/account";
            return NextResponse.redirect(new URL(dashboardUrl, request.url));
        }
        return NextResponse.next();
    }
    if (pathname.startsWith("/admin")) {
        if (!token) {
            const loginUrl = new URL("/login", request.url);
            loginUrl.searchParams.set("callbackUrl", pathname);
            return NextResponse.redirect(loginUrl);
        }
        if (token.role !== "ADMIN") {
            return NextResponse.redirect(new URL("/", request.url));
        }
    }
    if (pathname.startsWith("/account") || pathname.startsWith("/checkout")) {
        if (!token) {
            const loginUrl = new URL("/login", request.url);
            loginUrl.searchParams.set("callbackUrl", pathname);
            return NextResponse.redirect(loginUrl);
        }
    }
    return NextResponse.next();
}
export const config = {
    matcher: ["/admin/:path*", "/account/:path*", "/checkout/:path*", "/login", "/register", "/verify-otp"],
};
