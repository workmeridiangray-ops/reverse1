import { describe, expect, test } from "vitest";
import { renderTemplate, validateTemplateText } from "./template";

describe("template text", () => {
  test("validation mirrors the database rules", () => {
    expect(validateTemplateText("{{company.name}} — {{ doc.number }}")).toBeNull();
    expect(validateTemplateText("<b>x</b>")).toMatch(/plain text/);
    expect(validateTemplateText("{{customer.secret}}")).toMatch(/unknown placeholder/);
    expect(validateTemplateText("hello {{company.name")).toMatch(/unclosed/);
  });
  test("rendering substitutes text only and never evaluates anything", () => {
    expect(renderTemplate("Pay to {{company.bank}} ref {{doc.number}}", { "company.bank": "HDFC 0001", "doc.number": "INV-00007" })).toBe("Pay to HDFC 0001 ref INV-00007");
    expect(renderTemplate("{{doc.total}}", { "doc.number": "x" })).toBe("");
    expect(renderTemplate("{{party.name}}", { "party.name": "{{company.name}} <script>" })).toBe("{{company.name}} <script>"); // values are not re-expanded
    expect(renderTemplate("{{constructor}}", {})).toBe("{{constructor}}");
  });
});
