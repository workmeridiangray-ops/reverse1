import { PG, type Tx } from "./db";
export class UserError extends Error { constructor(message: string, public fields?: Record<string, string>, public code = "invalid") { super(message); } }
export class ForbiddenError extends UserError { constructor(message = "You do not have permission to do this.") { super(message, undefined, "forbidden"); } }
export class NotFoundError extends UserError { constructor(message = "That record could not be found.") { super(message, undefined, "not_found"); } }
export class ConflictError extends UserError { constructor(message = "This record was changed by someone else. Reload to see the latest version, then try again.") { super(message, undefined, "conflict"); } }
/** A refusal that must still leave a record. Throwing rolls the action back, so `record` runs afterwards in its own transaction. */
export class RecordedRefusal extends UserError { constructor(message: string, public record: (tx: Tx) => Promise<unknown>) { super(message, undefined, "refused"); } }
export class PlanLimitError extends UserError { constructor(message: string) { super(message, undefined, "plan_limit"); } }
export function friendly(e: unknown): { message: string; fields?: Record<string, string>; code: string } {
  if (e instanceof UserError) return { message: e.message, fields: e.fields, code: e.code };
  const err = e as { code?: string; message?: string };
  switch (err.code) {
    case PG.unique: return { message: "A record with the same unique value already exists.", code: "duplicate" };
    case PG.fk: return { message: "This record is still referenced by other records, or refers to something that does not exist.", code: "reference" };
    case PG.exclusion: return { message: "That clashes with an existing booking (same room, teacher or section at an overlapping time).", code: "clash" };
    case PG.check: return { message: "One of the values is outside the allowed range.", code: "invalid" };
    case PG.forbidden: console.warn("[forbidden]", err.message); return { message: err.message?.includes("locked") ? "These marks are locked after publication. Use a revaluation instead." : "That change is not allowed.", code: "forbidden" };
    case PG.serialization: case PG.deadlock: return { message: "Another change happened at the same time. Please try again.", code: "retry" };
  }
  console.error("[unhandled]", e);
  return { message: "Something went wrong on our side. Nothing was lost; please try again. If it keeps happening, contact support.", code: "internal" };
}
