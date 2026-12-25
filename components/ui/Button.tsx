import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
type Variant = "primary" | "secondary" | "ghost" | "danger"; type Size = "sm" | "md";
const V: Record<Variant, string> = { primary: "bg-brand-700 text-white border-brand-700 hover:bg-brand-800", secondary: "bg-surface text-ink-900 border-line-strong hover:bg-sunken", ghost: "bg-transparent text-brand-700 border-transparent hover:bg-brand-50", danger: "bg-danger-fg text-white border-danger-fg hover:opacity-90" };
const S: Record<Size, string> = { sm: "min-h-touch px-3 text-sm gap-1.5", md: "min-h-touch px-4 text-base gap-2" };
export const buttonClass = (v: Variant = "primary", s: Size = "md", extra = "") => `inline-flex items-center justify-center rounded border font-semibold no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${V[v]} ${S[s]} ${extra}`;
export function Button({ variant = "primary", size = "md", children, className = "", type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; children: ReactNode }) { return <button type={type} className={buttonClass(variant, size, className)} {...rest}>{children}</button>; }
export function ButtonLink({ href, variant = "secondary", size = "md", children, className = "" }: { href: string; variant?: Variant; size?: Size; children: ReactNode; className?: string }) { return <Link href={href} className={buttonClass(variant, size, className)}>{children}</Link>; }
