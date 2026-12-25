"use client";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "./Button";
/** Disables itself while submitting so a double click cannot submit twice. */
export function SubmitButton({ pendingLabel = "Saving…", children, ...rest }: ComponentProps<typeof Button> & { pendingLabel?: string }) { const { pending } = useFormStatus(); return <Button type="submit" disabled={pending || rest.disabled} aria-disabled={pending} {...rest}>{pending ? pendingLabel : children}</Button>; }
