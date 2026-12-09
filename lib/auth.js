import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { authService } from "@/modules/auth";
import { clientIp } from "@/lib/security/RateLimiter";
import { config, isProduction } from "@/lib/config/env";

const ROLE_REFRESH_MS = 5 * 60 * 1000;

export const authOptions = {
    session: { strategy: "jwt", maxAge: config.auth.sessionMaxAgeDays * 24 * 60 * 60 },
    // NextAuth sets httpOnly + SameSite=Lax cookies; `secure` (and the __Secure- prefix) is on in production.
    useSecureCookies: isProduction,
    pages: {
        signIn: "/login",
    },
    providers: [
        CredentialsProvider({
            name: "Credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
            },
            async authorize(credentials, req) {
                // Throws Error(message) for rate limits, lockout, unverified email and bad credentials;
                // NextAuth passes the message back to signIn() as `error`.
                return authService.authenticate(credentials, clientIp(req));
            },
        }),
    ],
    callbacks: {
        async jwt({ token, user, trigger, session }) {
            if (user) {
                token.id = user.id;
                token.role = user.role;
                token.picture = user.image;
                token.checkedAt = Date.now();
            }
            // Periodically re-read role/active flag so demoted or disabled accounts lose access
            // without waiting for the session to expire.
            else if (typeof token.id === "number" && Date.now() - (token.checkedAt ?? 0) > ROLE_REFRESH_MS) {
                const dbUser = await prisma.user.findUnique({
                    where: { id: token.id },
                    select: { role: true, isActive: true, image: true, name: true },
                });
                if (!dbUser || !dbUser.isActive)
                    return { ...token, id: null, role: null };
                token.role = dbUser.role;
                token.picture = dbUser.image;
                token.name = dbUser.name;
                token.checkedAt = Date.now();
            }
            if (trigger === "update" && session) {
                if (session.name)
                    token.name = session.name;
                if (session.image !== undefined)
                    token.picture = session.image;
            }
            return token;
        },
        async session({ session, token }) {
            if (session.user && typeof token.id === "number") {
                session.user.id = token.id;
                session.user.role = token.role;
                session.user.image = token.picture ?? null;
            }
            else if (session.user) {
                session.user = null;
            }
            return session;
        },
    },
};
