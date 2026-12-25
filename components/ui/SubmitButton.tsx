"use client";
import type { ComponentProps } from "react";
import { useFormCtx } from "./Form";
import { Button } from "./Button";
/** Disables itself while the surrounding form is submitting, so a double click cannot submit twice. */
export function SubmitButton({ pendingLabel = "Saving…", children, ...rest }: ComponentProps<typeof Button> & { pendingLabel?: string }) { const { pending } = useFormCtx(); return <Button type="submit" disabled={pending || rest.disabled} aria-disabled={pending} {...rest}>{pending ? pendingLabel : children}</Button>; }
