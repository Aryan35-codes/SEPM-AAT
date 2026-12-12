import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/server/auth.config";
import { roleHomePath } from "@/lib/utils";

const { auth } = NextAuth(authConfig);

const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password"];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const session = req.auth;

  if (
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/cron") ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const isPublic = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  if (pathname === "/") {
    if (!session?.user?.role) {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.redirect(
      new URL(roleHomePath(session.user.role), req.url)
    );
  }

  if (isPublic) {
    const reason = req.nextUrl.searchParams.get("reason");
    if (session?.user?.role && pathname === "/login" && reason !== "inactive") {
      return NextResponse.redirect(
        new URL(roleHomePath(session.user.role), req.url)
      );
    }
    return NextResponse.next();
  }

  if (!session?.user?.role) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const role = session.user.role;

  if (pathname.startsWith("/admin") && role !== "ADMIN") {
    return NextResponse.redirect(new URL(roleHomePath(role), req.url));
  }
  if (pathname.startsWith("/faculty") && role !== "FACULTY") {
    return NextResponse.redirect(new URL(roleHomePath(role), req.url));
  }
  if (pathname.startsWith("/student") && role !== "STUDENT") {
    return NextResponse.redirect(new URL(roleHomePath(role), req.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

