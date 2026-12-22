import { Alert } from "@/components/ui/Layout";

/** Always shown where patients write. Never hidden, never replaced by a block. */
export function EmergencyNotice() {
  return (
    <Alert tone="warn" title="Messages are not for emergencies">
      If you or someone else may be in danger, or you have chest pain, trouble breathing, heavy bleeding or thoughts of harming yourself,
      call your local emergency number now. Don&apos;t wait for a reply here.
    </Alert>
  );
}
