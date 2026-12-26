import { ActionForm } from "@/components/ui/Form"; import { SubmitButton } from "@/components/ui/SubmitButton"; import { TextField } from "@/components/ui/Field"; import { bulkNotifyStudents } from "@/lib/workspace-actions";
/** Acts on the rows ticked in the table above (checkboxes are tied to this form by id). Nothing is sent unless at least one row is ticked. */
export function BulkNotify() {
  return (<div className="border-t border-line bg-sunken p-4"><p className="mb-2 text-sm font-semibold">Message selected students (up to 200 per send)</p><ActionForm action={bulkNotifyStudents} id="bulk-students" resetOnSuccess className="flex flex-wrap items-end gap-3"><div className="w-56"><TextField label="Title" name="title" id="bulk_title" /></div><div className="min-w-64 flex-1"><TextField label="Message" name="body" id="bulk_body" /></div><SubmitButton variant="secondary">Send to selected</SubmitButton></ActionForm></div>);
}
