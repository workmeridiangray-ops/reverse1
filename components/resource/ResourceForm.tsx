import { CheckboxField, Grid, SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { ActionForm } from "@/components/ui/Form"; import { SubmitButton } from "@/components/ui/SubmitButton"; import { ButtonLink } from "@/components/ui/Button";
import { saveResource } from "@/lib/resource-actions"; import type { Field, Resource } from "@/lib/resources"; import { moneyIn } from "@/lib/resource-ops";
export function ResourceForm({ res, row, refs, readOnlyReason }: { res: Resource; row?: Record<string, unknown>; refs: Record<string, Array<{ id: string; label: string }>>; readOnlyReason?: string | null }) {
  const editing = !!row;
  const val = (f: Field) => { const v = row?.[f.name]; if (v === undefined || v === null) return f.def ?? ""; return f.type === "money" ? moneyIn(v) : String(v); };
  return (<ActionForm action={saveResource} draftKey={`res:${res.key}:${row?.id ?? "new"}`} className="space-y-5">
    <input type="hidden" name="_res" value={res.key} />{row ? <input type="hidden" name="_id" value={String(row.id)} /> : null}{row && "version" in row ? <input type="hidden" name="_version" value={String(row.version)} /> : null}
    <fieldset disabled={!!readOnlyReason} className="space-y-4"><Grid>{res.fields.map((f) => {
      const locked = editing && f.lockOnEdit; const c = { label: f.label, name: f.name, optional: !f.required, hint: f.hint ?? (locked ? "Cannot be changed after creation." : undefined), example: f.example };
      if (f.type === "bool") return <CheckboxField key={f.name} name={f.name} label={f.label} defaultChecked={editing ? row?.[f.name] === true : f.def === "true"} disabled={locked} />;
      if (f.type === "textarea" || f.type === "json") return <div key={f.name} className="sm:col-span-2"><TextAreaField {...c} defaultValue={val(f)} rows={f.type === "json" ? 8 : 3} disabled={locked} /></div>;
      if (f.type === "select") return <SelectField key={f.name} {...c} defaultValue={val(f)} disabled={locked}>{!f.required ? <option value="">—</option> : null}{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField>;
      if (f.type === "ref") return <SelectField key={f.name} {...c} defaultValue={val(f)} disabled={locked}><option value="">{f.required ? "Choose…" : "—"}</option>{(refs[f.name] ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</SelectField>;
      const type = f.type === "number" || f.type === "decimal" ? "number" : f.type === "money" ? "text" : f.type;
      return <TextField key={f.name} {...c} type={type} step={f.type === "decimal" ? "any" : undefined} min={f.min} max={f.max} inputMode={f.type === "money" ? "decimal" : undefined} defaultValue={val(f)} disabled={locked} />; })}</Grid></fieldset>
    {readOnlyReason ? <p className="text-sm text-ink-500">{readOnlyReason}</p> : <div className="flex gap-2"><SubmitButton>{editing ? "Save changes" : `Create ${res.title.toLowerCase()}`}</SubmitButton><ButtonLink href={`/app/r/${res.key}`}>Cancel</ButtonLink></div>}</ActionForm>);
}
