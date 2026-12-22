import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type World, seedCompany, mkUser } from "./helpers";
import { plat } from "@/lib/server/db";
import * as rf from "@/lib/server/refunds";
import { receiveWebhook } from "@/lib/server/billing";
import { runDueJobs } from "@/lib/server/jobs";
import { hmacHex } from "@/lib/server/crypto";

// Every provider call is answered by this fake. No test may reach a real payment service.
const net = vi.fn(); let W: World, staff: string, n = 0;
const env = { RAZORPAY_KEY_ID: "rzp_test_fake", RAZORPAY_KEY_SECRET: "fake", RAZORPAY_WEBHOOK_SECRET: "whsec_rf" }; const saved = { ...process.env };
beforeAll(async () => { vi.stubGlobal("fetch", net); Object.assign(process.env, env); W = await seedCompany("refunds"); staff = await mkUser("billing-staff@t.test"); });
afterAll(() => { vi.unstubAllGlobals(); process.env = saved; }); beforeEach(() => { net.mockReset(); net.mockRejectedValue(new Error("unexpected call")); });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const refuse = (why: string, status = 400) => json(status, { error: { code: "BAD_REQUEST_ERROR", description: why } });
const invoice = async (o: { provider?: string; ref?: string | null; status?: string } = {}) => { const k = ++n; const r = (await plat("insert into platform_invoices(company_id,number,description,amount_paise,tax_paise,status,provider,provider_ref,reconciliation_ref,paid_at) values ($1,$2,'Growth',100000,18000,$3,$4,$5,$6,now()) returning id", [W.companyId, `RF-${k}`, o.status ?? "paid", o.provider ?? "razorpay", `order_R${k}`, o.ref === undefined ? `order_R${k}/pay_R${k}` : o.ref])).rows[0]; return { id: r.id as string, order: `order_R${k}`, pay: `pay_R${k}` }; };
const inv = async (id: string) => (await plat("select status, refunded_paise from platform_invoices where id=$1", [id])).rows[0];
const rows = async (id: string) => (await plat("select * from platform_refunds where invoice_id=$1 order by created_at", [id])).rows;
const answer = (i: { pay: string }, amount: number, status = "processed", id = "rfnd_" + ++n) => json(200, { id, amount, payment_id: i.pay, status });
const hook = async (event: string, i: { order: string; pay: string }, e: Record<string, unknown>) => { const raw = JSON.stringify({ event, created_at: ++n, payload: { refund: { entity: { payment_id: i.pay, ...e } }, payment: { entity: { id: i.pay, order_id: i.order } } } }); expect((await receiveWebhook(raw, hmacHex("whsec_rf", raw))).status).toBe(200); await runDueJobs(); return (await plat("select status from webhook_events where payload->>'created_at'=$1", [String(n)])).rows[0].status; };

describe("sending a refund", () => {
  it("calls the documented endpoint once, with an idempotency key, and counts partial refunds up to the total", async () => {
    const i = await invoice(); net.mockResolvedValueOnce(answer(i, 50000)); expect((await rf.requestRefund(staff, i.id, 50000, "Double charge")).status).toBe("processed");
    const [url, o] = net.mock.calls[0]!, [r] = await rows(i.id); expect(url).toBe(`https://api.razorpay.com/v1/payments/${i.pay}/refund`); expect(o.method).toBe("POST"); expect(o.headers["X-Refund-Idempotency"]).toBe(r.id); expect(o.headers.Authorization).toBe("Basic " + Buffer.from("rzp_test_fake:fake").toString("base64")); expect(JSON.parse(o.body)).toEqual({ amount: 50000, speed: "normal", receipt: r.id, notes: { invoiceId: i.id } });
    expect(await inv(i.id)).toEqual({ status: "paid", refunded_paise: 50000 }); await expect(rf.requestRefund(staff, i.id, 68001, "x")).rejects.toThrow(/At most ₹680.00/);
    net.mockResolvedValueOnce(answer(i, 68000)); await rf.requestRefund(staff, i.id, 68000, "Rest"); expect(await inv(i.id)).toEqual({ status: "refunded", refunded_paise: 118000 }); expect(net).toHaveBeenCalledTimes(2);
  });
  it("a pending refund reserves the money but is not counted until it is processed", async () => {
    const i = await invoice(); net.mockResolvedValueOnce(answer(i, 100000, "pending", "rfnd_wait")); const r = await rf.requestRefund(staff, i.id, 100000, "x"); expect(r.status).toBe("pending"); expect((await inv(i.id)).refunded_paise).toBe(0); await expect(rf.requestRefund(staff, i.id, 20000, "x")).rejects.toThrow(/At most ₹180.00/);
    net.mockResolvedValueOnce(answer(i, 100000, "processed", "rfnd_wait")); await rf.checkRefund((await rows(i.id))[0].id); expect(net.mock.calls[1]![0]).toBe("https://api.razorpay.com/v1/refunds/rfnd_wait"); expect((await inv(i.id)).refunded_paise).toBe(100000);
  });
  it("after a timeout it stays unconfirmed, blocks a second refund, and retries with the same key", async () => {
    const i = await invoice(); net.mockRejectedValueOnce(new DOMException("timeout", "TimeoutError")); expect(await rf.requestRefund(staff, i.id, 1000, "x")).toMatchObject({ status: "sending", error: expect.stringMatching(/in time/) });
    await expect(rf.requestRefund(staff, i.id, 1000, "x")).rejects.toThrow(/no confirmed result/); const id = (await rows(i.id))[0].id;
    for (const s of [502, 409, 429]) { net.mockResolvedValueOnce(refuse("busy", s)); expect((await rf.checkRefund(id)).status).toBe("sending"); }
    net.mockResolvedValueOnce(answer(i, 1000)); expect((await rf.checkRefund(id)).status).toBe("processed"); expect(new Set(net.mock.calls.map((c) => c[1].headers["X-Refund-Idempotency"] + c[1].body)).size).toBe(1); await rf.checkRefund(id); expect(net).toHaveBeenCalledTimes(5); expect(await rows(i.id)).toHaveLength(1);
  });
  it("a clear refusal fails and frees the amount; a refusal after a timeout is checked against the provider's list first", async () => {
    const i = await invoice(); net.mockResolvedValueOnce(refuse("Insufficient balance")); expect(await rf.requestRefund(staff, i.id, 118000, "x")).toEqual({ status: "failed", error: "Insufficient balance" }); expect(await inv(i.id)).toEqual({ status: "paid", refunded_paise: 0 });
    net.mockRejectedValueOnce(new Error("reset")); await rf.requestRefund(staff, i.id, 118000, "x"); const id = (await rows(i.id))[1].id;
    net.mockResolvedValueOnce(refuse("fully refunded already")).mockResolvedValueOnce(refuse("down", 500)); expect((await rf.checkRefund(id)).status).toBe("sending");
    net.mockResolvedValueOnce(refuse("fully refunded already")).mockResolvedValueOnce(json(200, { items: [{ id: "rfnd_found", amount: 118000, payment_id: i.pay, status: "processed", receipt: id }] })); expect((await rf.checkRefund(id)).status).toBe("processed"); expect((await inv(i.id)).status).toBe("refunded");
  });
  it("does not trust an answer for another amount, and calls nobody when it must not", async () => {
    const i = await invoice(); net.mockResolvedValueOnce(answer(i, 999)); expect(await rf.requestRefund(staff, i.id, 1000, "x")).toMatchObject({ status: "sending", error: expect.stringMatching(/does not match/) }); net.mockClear();
    for (const [o, amt, why, msg] of [[{ status: "pending" }, 1, "x", /Only paid/], [{ ref: null }, 1, "x", /payment ID is not known/], [{ provider: "none" }, 1, "x", /not paid online/], [{}, 0, "x", /greater than zero/], [{}, NaN, "x", /greater than zero/], [{}, 1, " ", /Reason/]] as const) await expect(rf.requestRefund(staff, (await invoice(o)).id, amt, why)).rejects.toThrow(msg);
    delete process.env.RAZORPAY_KEY_SECRET; await expect(rf.requestRefund(staff, (await invoice()).id, 1, "x")).rejects.toThrow(/keys are not set/); process.env.RAZORPAY_KEY_SECRET = "fake";
    const s = await invoice({ provider: "sandbox" }); expect((await rf.requestRefund(staff, s.id, 118000, "x")).status).toBe("processed"); expect(net).not.toHaveBeenCalled();
  });
  it("two people refunding the same invoice at once cannot refund it twice", async () => {
    const i = await invoice(); net.mockImplementation(async () => answer(i, 118000)); const r = await Promise.allSettled([1, 2].map(() => rf.requestRefund(staff, i.id, 118000, "x"))); expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1); expect(net).toHaveBeenCalledTimes(1); expect((await inv(i.id)).refunded_paise).toBe(118000);
  });
});
describe("refund webhooks and records", () => {
  it("settles our pending refund, ignores late or repeated events, and handles a later failure", async () => {
    const i = await invoice(); net.mockResolvedValueOnce(answer(i, 118000, "pending", "rfnd_w1")); await rf.requestRefund(staff, i.id, 118000, "x"); const e = { id: "rfnd_w1", amount: 118000, status: "pending" };
    await hook("refund.processed", i, e); await hook("refund.created", i, e); await hook("refund.processed", i, e); expect(await inv(i.id)).toEqual({ status: "refunded", refunded_paise: 118000 }); expect(await rows(i.id)).toHaveLength(1);
    await hook("refund.failed", i, e); expect(await inv(i.id)).toEqual({ status: "paid", refunded_paise: 0 });
  });
  it("matches a refund whose answer was lost, by its receipt", async () => {
    const i = await invoice(); net.mockRejectedValueOnce(new Error("reset")); await rf.requestRefund(staff, i.id, 500, "x"); const id = (await rows(i.id))[0].id; await hook("refund.processed", i, { id: "rfnd_lost", amount: 500, receipt: id }); expect(await rows(i.id)).toMatchObject([{ id, status: "processed", provider_refund_id: "rfnd_lost" }]);
  });
  it("adds a partial dashboard refund without marking the whole invoice refunded, once even if it was recorded by hand", async () => {
    const i = await invoice(); await hook("refund.processed", i, { id: "rfnd_dash", amount: 30000 }); expect(await inv(i.id)).toEqual({ status: "paid", refunded_paise: 30000 }); await expect(rf.recordRefund(staff, i.id, 30000, "x", "rfnd_dash")).rejects.toThrow(/already listed/);
    await rf.recordRefund(staff, i.id, 20000, "By hand"); await hook("refund.processed", i, { id: "rfnd_hand", amount: 20000 }); expect(await rows(i.id)).toHaveLength(2); expect((await inv(i.id)).refunded_paise).toBe(50000);
  });
  it("reports events it cannot place instead of guessing", async () => { expect(await hook("refund.processed", { order: "order_X", pay: "pay_X" }, { id: "rfnd_x", amount: 1 })).toBe("failed"); });
});
