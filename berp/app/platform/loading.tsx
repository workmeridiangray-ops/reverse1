/** Shown while a page's data loads. Also the boundary React waits behind, so long lists never hydrate half-delivered. */
export default function Loading() {
  return <div role="status" className="py-10 text-muted">Loading…</div>;
}
