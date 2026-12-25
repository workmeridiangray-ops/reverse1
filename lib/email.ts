import { randomUUID } from "node:crypto";
import { asSystem, type Tx } from "./db";
import { env } from "./env";
import { enqueue, registerJob } from "./jobs";
export interface Mail { to: string; subject: string; text: string; html?: string; tenantId?: string; template?: string }
export async function queueEmail(tx: Tx, m: Mail) {
  const id = randomUUID(); // generated here: tenant code may insert into the outbox but (by policy) not read it back with RETURNING
  await tx.exec(`insert into email_outbox(id, to_email, subject, body_text, body_html, tenant_id, template) values ($1,$2,$3,$4,$5,$6,$7)`, [id, m.to, m.subject, m.text, m.html ?? null, m.tenantId ?? null, m.template ?? null]);
  await enqueue(tx, "email.send", { id }, { dedupeKey: `email:${id}`, maxAttempts: 6, tenantId: m.tenantId });
}
async function deliver(id: string, tx: Tx) {
  const m = await tx.maybe<{ to_email: string; subject: string; body_text: string; body_html: string | null; status: string }>("select to_email, subject, body_text, body_html, status from email_outbox where id=$1", [id]);
  if (!m || m.status === "sent") return;
  if (env.emailMode === "log") { console.log(`[email:log] to=${m.to_email} subject=${m.subject}\n${m.body_text}`); await tx.exec(`update email_outbox set status='sent', sent_at=now(), attempts=attempts+1, provider_id='log' where id=$1`, [id]); return; }
  const res = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": env.brevoKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { email: env.emailFrom.address, name: env.emailFrom.name }, to: [{ email: m.to_email }], subject: m.subject, textContent: m.body_text, ...(m.body_html ? { htmlContent: m.body_html } : {}) }), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) { const d = (await res.text()).slice(0, 300); await asSystem((t) => t.exec(`update email_outbox set status='failed', attempts=attempts+1, last_error=$2 where id=$1`, [id, `${res.status} ${d}`])); throw new Error(`email provider rejected message: ${res.status}`); }
  const body = (await res.json().catch(() => ({}))) as { messageId?: string };
  await tx.exec(`update email_outbox set status='sent', sent_at=now(), attempts=attempts+1, provider_id=$2 where id=$1`, [id, body.messageId ?? null]);
}
registerJob("email.send", async (p, tx) => deliver(String(p.id), tx));
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const link = (path: string) => `${env.appUrl}${path}`;
export const mails = {
  verify: (to: string, name: string, token: string): Mail => ({ to, subject: "Verify your email address", template: "verify", text: `Hi ${name},\n\nConfirm your email to finish setting up your account:\n${link(`/verify?token=${token}`)}\n\nThis link expires in 24 hours.` }),
  reset: (to: string, token: string): Mail => ({ to, subject: "Reset your password", template: "reset", text: `Use this link to choose a new password (valid for 1 hour):\n${link(`/reset?token=${token}`)}\n\nIf you did not ask for this, ignore this email; your password is unchanged.` }),
  invite: (to: string, workspace: string, role: string, token: string): Mail => ({ to, subject: `You have been invited to ${workspace}`, template: "invite", text: `You have been invited to join ${workspace} as ${role}.\nAccept: ${link(`/invite/${token}`)}\n\nThe invitation expires in 7 days.` }),
};
