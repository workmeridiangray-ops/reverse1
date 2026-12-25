import "server-only";
/** Transactional email through Brevo's HTTP API. Returns false (never throws) when it is not configured or fails. */
export const emailConfigured = () => !!(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export async function sendEmail(to: string, subject: string, text: string, link?: { href: string; label: string }): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", signal: AbortSignal.timeout(8000), headers: { "content-type": "application/json", "api-key": process.env.BREVO_API_KEY! },
      body: JSON.stringify({ sender: { email: process.env.EMAIL_FROM, name: "BERP" }, to: [{ email: to }], subject, textContent: text + (link ? `\n\n${link.href}` : ""), htmlContent: `<p>${esc(text)}</p>${link ? `<p><a href="${esc(link.href)}">${esc(link.label)}</a></p>` : ""}` }),
    });
    return r.ok;
  } catch { return false; }
}
