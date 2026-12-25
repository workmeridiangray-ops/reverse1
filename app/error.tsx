"use client";
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (<main id="main" className="mx-auto max-w-prose px-4 py-24 text-center"><h1 className="text-heading font-semibold">Something went wrong</h1><p className="mt-2 text-ink-500">Nothing has been lost. Try again; if it continues, contact support quoting <code>{error.digest ?? "n/a"}</code>.</p><button onClick={reset} className="mt-6 min-h-touch rounded border border-brand-700 bg-brand-700 px-4 font-semibold text-white">Try again</button></main>);
}
