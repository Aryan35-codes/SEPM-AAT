import { NextResponse, type NextRequest } from "next/server";

const COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
  "authjs.csrf-token",
  "__Host-authjs.csrf-token",
];

export async function GET(req: NextRequest) {
  const reason = req.nextUrl.searchParams.get("reason");
  const target = reason
    ? new URL(`/login?reason=${encodeURIComponent(reason)}`, req.url)
    : new URL("/login", req.url);

  const response = NextResponse.redirect(target);
  for (const name of COOKIE_NAMES) {
    response.cookies.delete(name);
  }
  return response;
}

