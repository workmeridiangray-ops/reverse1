import type { FieldDef } from "@/lib/rules/customfields";
import { displayValue } from "@/lib/rules/customfields";

/** Renders the inputs for a company's custom fields. Values come back as cf_<key> form fields. */
export function CustomFieldInputs({ defs, values = {} }: { defs: FieldDef[]; values?: Record<string, unknown> }) {
  if (!defs.length) return null;
  return (
    <>
      {defs.map((d) => {
        const id = `cf_${d.key}`, v = values[d.key];
        return (
          <label key={d.id} htmlFor={id} className="block">
            <span className="mb-1 block text-sm font-medium">{d.label}{d.required && <span className="text-danger"> *</span>}</span>
            {d.type === "select" ? (
              <select id={id} name={id} defaultValue={v == null ? "" : String(v)} className="input"><option value="">—</option>{(d.options ?? []).map((o) => <option key={o}>{o}</option>)}</select>
            ) : d.type === "checkbox" ? (
              <input id={id} name={id} type="checkbox" defaultChecked={v === true} className="h-5 w-5" />
            ) : (
              <input id={id} name={id} type={d.type === "date" ? "date" : "text"} inputMode={d.type === "number" ? "decimal" : undefined} defaultValue={v == null ? "" : String(v)} className="input" maxLength={200} />
            )}
          </label>
        );
      })}
    </>
  );
}

/** Compact "Label: value" list for tables and detail views. */
export function CustomValues({ defs, values }: { defs: FieldDef[]; values: Record<string, unknown> | null | undefined }) {
  const shown = defs.filter((d) => values && values[d.key] !== undefined && values[d.key] !== null && values[d.key] !== "");
  if (!shown.length) return <span className="text-muted">—</span>;
  return <span className="text-xs">{shown.map((d) => <span key={d.id} className="mr-2 whitespace-nowrap"><span className="text-muted">{d.label}:</span> {displayValue(d, values![d.key])}</span>)}</span>;
}
