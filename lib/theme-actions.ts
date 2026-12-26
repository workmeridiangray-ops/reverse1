"use server";
import { cookies } from "next/headers"; import { revalidatePath } from "next/cache";
/** Theme preference lives in a cookie (no account needed, works on public pages too). Anything unexpected falls back to "system". */
export async function setTheme(fd: FormData) {
  const v = String(fd.get("theme") ?? ""); const theme = v === "light" || v === "dark" ? v : "system";
  (await cookies()).set("theme", theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: false, secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}
