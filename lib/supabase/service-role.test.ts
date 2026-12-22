import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".next", ".git"].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(p);
  }
  return out;
}

describe("the service-role key is confined to one module", () => {
  const files = ["app", "lib", "components", "middleware.ts"].flatMap((d) => {
    const p = join(ROOT, d);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  const users = files.filter((f) => !f.endsWith("service-role.test.ts") && /SERVICE_ROLE|service_role/.test(readFileSync(f, "utf8")));
  it("only lib/supabase/admin.ts mentions it", () => expect(users.map((f) => relative(ROOT, f))).toEqual(["lib/supabase/admin.ts"]));
  it("that module is server-only", () => expect(readFileSync(join(ROOT, "lib/supabase/admin.ts"), "utf8")).toMatch(/import "server-only"/));
  it("and only the invitation page and its action import it", () => {
    const importers = files.filter((f) => /supabase\/admin"/.test(readFileSync(f, "utf8"))).map((f) => relative(ROOT, f));
    expect(importers).toEqual(["app/(auth)/invite/[token]/actions.ts", "app/(auth)/invite/[token]/page.tsx"]);
  });
});
