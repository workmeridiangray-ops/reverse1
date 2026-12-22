import { expect, test } from "vitest";
import { admin } from "./helpers";
import { PLACEHOLDERS } from "@/lib/rules/template";

test("TypeScript and SQL agree on the template placeholder whitelist", async () => {
  const [row] = await admin<{ p: string[] }>("select app.template_placeholders() as p");
  expect([...row!.p].sort()).toEqual([...PLACEHOLDERS].sort());
});
