/** Item / quantity / discount (and price) rows shared by orders and quotations. */
export function LineGrid({ items, rows = 8, price = false, values = [] }: { items: any[]; rows?: number; price?: boolean; values?: { item_id: string; qty: number; discount_bp: number; unit_price_paise: number }[] }) {
  return (
    <fieldset><legend className="mb-2 font-semibold">Lines</legend><p className="mb-2 text-sm text-muted">Quantities can use an item&apos;s other units, for example “2 box”.{price && " Leave the price empty to use the item's price."}</p>
      <div className="space-y-2">{Array.from({ length: Math.max(rows, values.length) }, (_, i) => { const v = values[i]; return (
        <div key={i} className={`grid gap-2 ${price ? "sm:grid-cols-[1fr_8rem_8rem_8rem]" : "sm:grid-cols-[1fr_8rem_8rem]"}`}>
          <select name={`item_${i}`} aria-label={`Line ${i + 1} item`} defaultValue={v?.item_id ?? ""} className="input"><option value="">{i === 0 ? "Select item…" : "—"}</option>{items.map((it) => <option key={it.id} value={it.id}>{it.sku} · {it.name} ({it.unit})</option>)}</select>
          <input name={`qty_${i}`} aria-label={`Line ${i + 1} quantity`} defaultValue={v ? Number(v.qty) : ""} className="input" placeholder="Qty" />
          {price && <input name={`price_${i}`} aria-label={`Line ${i + 1} price`} defaultValue={v ? (Number(v.unit_price_paise) / 100).toFixed(2) : ""} className="input" inputMode="decimal" placeholder="Price ₹" />}
          <input name={`disc_${i}`} aria-label={`Line ${i + 1} discount percent`} defaultValue={v?.discount_bp ? v.discount_bp / 100 : ""} className="input" inputMode="decimal" placeholder="Disc %" />
        </div>); })}</div></fieldset>
  );
}
