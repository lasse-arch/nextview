import { NextResponse } from "next/server";
import { VIEW_AS_COOKIE } from "@/lib/auth";

/** "Stop" in the yellow bar: back to one's own Arpo. Only removes the view-as cookie - nothing else. */
export async function GET(request: Request) {
  const res = NextResponse.redirect(new URL("/arpo/users", request.url));
  res.cookies.delete(VIEW_AS_COOKIE);
  return res;
}
