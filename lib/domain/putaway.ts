export type PutawayOption = { locationId: string; code: string; room: number | null };   // room null = no limit
export type PutawayStep = { locationId: string; code: string; qty: number };
/** Fill the preferred bins in order, up to the room each has left. Whatever does not fit is returned as `left`, never forced in. */
export function planPutaway(qty: number, options: PutawayOption[]): { steps: PutawayStep[]; left: number } {
  const steps: PutawayStep[] = []; let left = qty;
  for (const o of options) {
    if (left <= 1e-9) break;
    const take = o.room === null ? left : Math.min(left, Math.max(0, o.room));
    if (take > 1e-9) { steps.push({ locationId: o.locationId, code: o.code, qty: Math.round(take * 1e4) / 1e4 }); left -= take; }
  }
  return { steps, left: left > 1e-9 ? Math.round(left * 1e4) / 1e4 : 0 };
}
