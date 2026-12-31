/**
 * Stand-in for lib/auth/session in rule tests. Only "who is signed in" is faked: permission checks, validation, transactions,
 * row-level security and constraints all run for real. Use in a test file as:
 *   vi.mock("@/lib/auth/session", () => import("./helpers/session"));
 *   vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
 */
import type { Auth, TenantAuth } from "@/lib/auth/session";
import type { FormState } from "@/lib/form-state";

let current: Auth | null = null;
export const getAuth = async () => current;

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;
export interface Outcome { ok: boolean; message: string; error: string; fields: Record<string, string>; redirect: string | null }
type Value = string | number | File | null | undefined;

/** Submit a form as a given person, exactly as the browser would. */
export async function submit(who: Auth | TenantAuth | null, action: Action, values: Record<string, Value>): Promise<Outcome> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined) fd.set(k, v instanceof File ? v : String(v));
  current = who;
  try {
    const r = (await action({} as FormState, fd)) as { ok?: boolean; message?: string; error?: string; fields?: Record<string, string> };
    return { ok: !!r.ok, message: r.message ?? "", error: r.error ?? "", fields: r.fields ?? {}, redirect: null };
  } catch (e) {
    const digest = String((e as { digest?: unknown }).digest ?? "");
    if (!digest.startsWith("NEXT_REDIRECT")) throw e;
    return { ok: true, message: "", error: "", fields: {}, redirect: digest.split(";")[2] ?? "" };
  } finally { current = null; }
}
