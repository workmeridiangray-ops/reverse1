export function Logo({ className = "" }: { className?: string }) {
  return (<span className={`inline-flex items-center gap-2 font-semibold text-ink-900 ${className}`}><svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#244B78" /><path d="M4.5 9.5L12 6l7.5 3.5L12 13 4.5 9.5zM7.5 11.5v3.2c1.2 1 2.8 1.6 4.5 1.6s3.3-.6 4.5-1.6v-3.2" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>CampusRun</span>);
}
