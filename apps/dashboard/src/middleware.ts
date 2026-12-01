import { withAuth } from "next-auth/middleware";
import { NextRequest } from "next/dist/server/web/spec-extension/request.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import { cspHeaders } from "./lib/security.js";

const authMiddleware = withAuth({
  pages: {
    signIn: "/sign-in",
  },
  callbacks: {
    authorized: ({ token }) => {
      // Require a valid session for all protected routes
      return !!token;
    },
  },
});

export default async function middleware(req: NextRequest) {
  const res = (await (authMiddleware as any)(req)) ?? NextResponse.next();

  // §33 Security headers
  for (const [key, value] of Object.entries(cspHeaders())) {
    res.headers.set(key, value);
  }
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  // §33 Secure cookie config: re-assert Secure/HttpOnly/SameSite on any
  // session cookies passing through so they are never sent over plaintext.
  const cookies = res.headers.getSetCookie();
  if (cookies.length > 0) {
    res.headers.delete("set-cookie");
    for (const cookie of cookies) {
      res.headers.append("set-cookie", secureCookie(cookie));
    }
  }

  return res;
}

/** Ensure a Set-Cookie value carries Secure, HttpOnly and SameSite=Lax. */
function secureCookie(cookie: string): string {
  const parts = cookie.split(";");
  const attrs = parts.slice(1).map((a) => a.trim());
  const missing: string[] = [];
  if (!attrs.some((a) => a.toLowerCase() === "secure")) {
    missing.push("Secure");
  }
  if (!attrs.some((a) => a.toLowerCase() === "httponly")) {
    missing.push("HttpOnly");
  }
  if (!attrs.some((a) => a.toLowerCase().startsWith("samesite="))) {
    missing.push("SameSite=Lax");
  }
  if (missing.length === 0) {
    return cookie;
  }
  return [...parts, ...missing].join(";");
}

export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|sign-in|privacy|terms).*)",
  ],
};
