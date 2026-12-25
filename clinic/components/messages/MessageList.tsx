import { DateTimeText } from "@/components/ui/Format";
import { ROLE_LABEL, type Role } from "@/lib/rules/routing";

export interface MessageRow { id: string; body: string; created_at: string; sender_role: string; sender?: { full_name: string } | null }

export function MessageList({ messages, tz, viewerIsPatient }: { messages: MessageRow[]; tz: string; viewerIsPatient: boolean }) {
  return (
    <ol className="flex flex-col gap-3" aria-label="Messages in this conversation">
      {messages.map((m) => {
        const fromPatient = m.sender_role === "patient";
        const mine = viewerIsPatient ? fromPatient : !fromPatient;
        const who = fromPatient ? (viewerIsPatient ? "You" : "Patient") : `${m.sender?.full_name ?? ROLE_LABEL[m.sender_role as Role]} (${ROLE_LABEL[m.sender_role as Role]})`;
        return (
          <li key={m.id} className={`max-w-prose rounded-lg border p-3 ${mine ? "ml-auto border-brand-200 bg-brand-50" : "border-line bg-surface"}`}>
            <p className="text-sm font-bold text-ink-700">{who} · <DateTimeText at={m.created_at} timeZone={tz} /></p>
            <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
          </li>
        );
      })}
    </ol>
  );
}
