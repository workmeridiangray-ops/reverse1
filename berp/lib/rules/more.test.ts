import { describe, expect, test } from "vitest";
import { checkFile } from "./files";
import { parseOpening } from "./opening";
import { parseQty } from "./units";
import { safeNext } from "./nav";
import { friendly } from "./errors";

describe("quantities with units", () => {
  test("converts exactly", () => {
    expect(parseQty("24")).toEqual({ qty: 24 }); expect(parseQty("2 box", { box: 12 })).toEqual({ qty: 24 });
    expect(parseQty("1.5 Box", { box: "12.000" })).toEqual({ qty: 18 }); expect(parseQty("0.1 m", { m: 0.3 })).toEqual({ qty: 0.03 });
  });
  test("refuses nonsense", () => {
    for (const s of ["0", "-1", "abc", "1.2345", ""]) expect(parseQty(s).error, s).toBeTruthy();
    expect(parseQty("2 crate", { box: 12 }).error).toMatch(/use box/); expect(parseQty("0.001 x", { x: 0.5 }).error).toMatch(/convert/);
  });
});
test("files are judged by content", () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1]);
  expect(checkFile("a/b.pdf", pdf)).toEqual({ mime: "application/pdf", name: "a_b.pdf" });
  expect(checkFile("x.png", pdf)).toHaveProperty("error"); expect(checkFile("x.exe", pdf)).toHaveProperty("error"); expect(checkFile("x.txt", new Uint8Array([65, 0]))).toHaveProperty("error");
  expect(checkFile("x.pdf", new Uint8Array(3 * 1024 * 1024 + 1))).toHaveProperty("error");
});
test("opening balance files", () => {
  expect(parseOpening("customer", "customer,invoice_no,date,amount\nKiran,A-1,2026-03-31,\"1,500.50\"").rows).toEqual([{ party: "Kiran", ref: "A-1", date: "2026-03-31", amount_paise: 150050 }]);
  expect(parseOpening("account", "account_code,debit,credit\n1000,5,5\n3000,,").errors).toEqual(["line 2: fill either debit or credit", "line 3: fill either debit or credit"]);
  expect(parseOpening("attendance", "employee_code,date,status\nE1,2026-02-30,here").errors).toHaveLength(2);
  expect(parseOpening("stock", "sku,qty\nA,1").errors[0]).toMatch(/expected columns/);
});
test("sign-in return address stays on this site", () => {
  expect(safeNext("/app/sales?x=1")).toBe("/app/sales?x=1");
  for (const s of ["//evil.com", "/\\evil.com", "https://evil.com", "", "app", "/\t/evil.com"]) expect(safeNext(s), s).toBe("/app");
});
test("database errors become readable; our own messages pass through", () => {
  expect(friendly('duplicate key value violates unique constraint "items_tenant_id_sku_key"')).toBe("This already exists: use a different sku.");
  expect(friendly('duplicate key value violates unique constraint "shifts_employee_id_day_starts_key"')).toMatch(/already has a shift/);
  expect(friendly('new row for relation "items" violates check constraint "items_sku_check"')).toBe("Check the sku: what you entered is not allowed there.");
  expect(friendly('new row violates row-level security policy for table "customers"')).toMatch(/role/);
  expect(friendly('invalid input syntax for type uuid: ""')).not.toMatch(/uuid/); for (const m of ["not enough stock", "over-receipt: 9 exceeds the 2 still expected"]) expect(friendly(m)).toBe(m);
});
