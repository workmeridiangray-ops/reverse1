"use client";
import { useActionState, useState } from "react";
import { startThread, type NewThreadState } from "@/app/(app)/me/messages/actions";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Alert } from "@/components/ui/Layout";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { CATEGORY_HANDLED_BY, CATEGORY_LABEL, looksUrgent, MAX_BODY_LENGTH, MAX_SUBJECT_LENGTH, type MessageCategory } from "@/lib/rules/messaging";

export function NewThreadForm() {
  const [state, action] = useActionState<NewThreadState, FormData>(startThread, {});
  const [category, setCategory] = useState<MessageCategory>((state.values?.category as MessageCategory) || "admin");
  const [text, setText] = useState(state.values?.body ?? "");
  const urgent = looksUrgent(text);
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {state.errors?.form ? <Alert tone="danger" title="Not sent">{state.errors.form}</Alert> : null}
      <SelectField label="Who is this for?" name="category" value={category} onChange={(e) => setCategory(e.currentTarget.value as MessageCategory)} error={state.errors?.category}
        hint={`Seen by: ${CATEGORY_HANDLED_BY[category]}.`}>
        {(Object.keys(CATEGORY_LABEL) as MessageCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
      </SelectField>
      <TextField label="Title" name="subject" maxLength={MAX_SUBJECT_LENGTH} defaultValue={state.values?.subject} error={state.errors?.subject} />
      <TextAreaField label="Your message" name="body" rows={6} maxLength={MAX_BODY_LENGTH} value={text} onChange={(e) => setText(e.currentTarget.value)} error={state.errors?.body} />
      {urgent ? (
        <div role="alert">
          <Alert tone="danger" title="This may be an emergency">
            Call your local emergency number now. A message may not be read for hours. You can still send this message, but don&apos;t wait for a reply.
          </Alert>
        </div>
      ) : null}
      <div><SubmitButton pendingLabel="Sending…">Send message</SubmitButton></div>
    </form>
  );
}
