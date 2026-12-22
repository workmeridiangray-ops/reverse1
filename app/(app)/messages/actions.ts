"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { friendlyDbError } from "@/lib/data/errors";
import { validateReply } from "@/lib/rules/messaging";
import { createClient } from "@/lib/supabase/server";

export async function staffReply(form: FormData): Promise<void> {
  const session = await requireRole("admin", "receptionist", "doctor");
  const id = String(form.get("thread_id") ?? "");
  const body = String(form.get("body") ?? "");
  const to = (q: string): never => { revalidatePath("/messages"); revalidatePath(`/messages/${id}`); redirect(`/messages/${id}?${q}`); };
  const problem = validateReply(body);
  if (problem) to(`error=${encodeURIComponent(problem)}`);
  const supabase = await createClient();
  const { error } = await supabase.from("messages").insert({ clinic_id: session.clinic.id, thread_id: id, sender_id: session.userId, sender_role: session.role, body: body.trim() });
  if (error) to(`error=${encodeURIComponent(friendlyDbError(error.message))}`);
  to("ok=Reply+sent.");
}

export async function setThreadStatus(form: FormData): Promise<void> {
  await requireRole("admin", "receptionist", "doctor");
  const id = String(form.get("thread_id") ?? "");
  const status = form.get("status") === "open" ? "open" : "closed";
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_message_thread_status", { p_thread: id, p_status: status });
  revalidatePath("/messages");
  redirect(`/messages/${id}?${error ? "error=" + encodeURIComponent(friendlyDbError(error.message)) : "ok=" + (status === "closed" ? "Conversation+closed." : "Conversation+reopened.")}`);
}
