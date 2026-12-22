"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { friendlyDbError } from "@/lib/data/errors";
import { validateNewThread, validateReply } from "@/lib/rules/messaging";
import { createClient } from "@/lib/supabase/server";

export interface NewThreadState { errors?: Partial<Record<"category" | "subject" | "body" | "form", string>>; values?: { category: string; subject: string; body: string } }

export async function startThread(_prev: NewThreadState, form: FormData): Promise<NewThreadState> {
  await requireRole("patient");
  const values = { category: String(form.get("category") ?? ""), subject: String(form.get("subject") ?? ""), body: String(form.get("body") ?? "") };
  const errors = validateNewThread(values);
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_message_thread", { p_category: values.category, p_subject: values.subject.trim(), p_body: values.body.trim() });
  if (error) return { errors: { form: friendlyDbError(error.message) }, values };
  revalidatePath("/me/messages");
  redirect(`/me/messages/${data}?ok=${encodeURIComponent("Message sent.")}`);
}

export async function patientReply(form: FormData): Promise<void> {
  const session = await requireRole("patient");
  const id = String(form.get("thread_id") ?? "");
  const body = String(form.get("body") ?? "");
  const problem = validateReply(body);
  const to = (q: string): never => { revalidatePath(`/me/messages/${id}`); redirect(`/me/messages/${id}?${q}`); };
  if (problem) to(`error=${encodeURIComponent(problem)}`);
  const supabase = await createClient();
  const { error } = await supabase.from("messages").insert({ clinic_id: session.clinic.id, thread_id: id, sender_id: session.userId, sender_role: "patient", body: body.trim() });
  if (error) to(`error=${encodeURIComponent(friendlyDbError(error.message))}`);
  to("ok=Message+sent.");
}

export async function patientClose(form: FormData): Promise<void> {
  await requireRole("patient");
  const id = String(form.get("thread_id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_message_thread_status", { p_thread: id, p_status: "closed" });
  revalidatePath("/me/messages");
  redirect(`/me/messages/${id}?${error ? "error=" + encodeURIComponent(friendlyDbError(error.message)) : "ok=Conversation+closed."}`);
}
