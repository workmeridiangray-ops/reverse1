import { describe, expect, it } from "vitest";
import { canHandle, describeWait, looksUrgent, MAX_BODY_LENGTH, replyState, sortQueue, validateNewThread, validateReply, type QueueThread } from "./messaging";
import { ROLES } from "./routing";

describe("lanes", () => {
  it("medical messages go to doctors only; administrative ones to reception and administrators", () => {
    for (const r of ROLES) {
      expect(canHandle(r, "medical"), r).toBe(r === "doctor");
      expect(canHandle(r, "admin"), r).toBe(r === "receptionist" || r === "admin");
    }
  });
});

describe("looksUrgent: a safety net, warned about but never blocking", () => {
  it.each([
    "I have chest pain and feel dizzy", "I can't breathe properly", "I cannot breathe", "she's struggling to breathe", "bit of shortness of breath on stairs",
    "the cut is bleeding heavily", "it won't stop bleeding", "I'm thinking of suicide", "I want to kill myself", "took an overdose", "he collapsed this morning",
    "my father had a seizure", "slurred speech since lunch", "his face is drooping", "my throat is closing", "I think it's anaphylaxis", "is this a heart attack",
    "CHEST PAIN", "I can\u2019t breathe",
    "I can't breath", "cant breath at all", "difficulty breathing", "he is having a fit", "had a mini stroke", "Overdosing on paracetamol",
  ])("flags %j", (text) => expect(looksUrgent(text)).toBe(true));
  it.each([
    "Can I move my appointment to Tuesday?", "I need a repeat prescription for my iron tablets", "My bill looks wrong", "What time do you open?",
    "I have a mild headache that comes and goes", "Question about my blood test results", "", "   ",
    // Words that merely CONTAIN an urgent word must not trip it (no word boundary used to mean they did).
    "I'm benefitting from the iron tablets", "Can you fit me in? Fitting in an appointment is hard", "the fitting room", "backstroke swimming lessons",
    "I passed outside", "my appointment collapsedx", "I can breathe fine now",
  ])("does not flag %j", (text) => expect(looksUrgent(text)).toBe(false));
  it("is a net, not triage: it can miss unusual wording (documented limitation)", () => {
    expect(looksUrgent("my chest feels like an elephant is sitting on it")).toBe(false);
  });
});

describe("validation", () => {
  it("a new thread needs a lane, a title and a message", () => {
    expect(validateNewThread({ category: "medical", subject: "Iron tablets", body: "Are they safe with tea?" })).toEqual({});
    expect(Object.keys(validateNewThread({ category: "x", subject: " ", body: "" })).sort()).toEqual(["body", "category", "subject"]);
    expect(validateNewThread({ category: "admin", subject: "ok", body: "x".repeat(MAX_BODY_LENGTH + 1) }).body).toMatch(/under 4000/);
  });
  it("a reply needs text of sane length", () => {
    expect(validateReply("Thanks")).toBeNull();
    expect(validateReply("  ")).toBe("Write a message.");
    expect(validateReply("x".repeat(4001))).toMatch(/under/);
  });
});

describe("reply target (placeholder policy)", () => {
  const now = new Date("2026-11-13T12:00:00Z");
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  it("ok, due soon (75% of the target), overdue", () => {
    expect(replyState(ago(1), now)).toEqual({ state: "ok", hoursWaiting: 1 });
    expect(replyState(ago(36), now).state).toBe("due_soon");
    expect(replyState(ago(47.9), now).state).toBe("due_soon");
    expect(replyState(ago(48), now).state).toBe("overdue");
    expect(replyState(ago(100), now)).toEqual({ state: "overdue", hoursWaiting: 100 });
  });
  it("nothing waiting means no clock", () => expect(replyState(null, now)).toEqual({ state: "none", hoursWaiting: 0 }));
  it("describes a wait in words", () => {
    expect(describeWait(0)).toBe("less than an hour"); expect(describeWait(1)).toBe("1 hour"); expect(describeWait(5)).toBe("5 hours"); expect(describeWait(72)).toBe("3 days");
  });
});

describe("sortQueue", () => {
  const now = new Date("2026-11-13T12:00:00Z");
  const h = (n: number) => new Date(now.getTime() - n * 3_600_000).toISOString();
  const t = (id: string, o: Partial<QueueThread> = {}): QueueThread => ({ id, urgent: false, awaiting: "staff", waitingSince: h(1), lastMessageAt: h(1), status: "open", ...o });
  it("urgent first, then overdue, then longest-waiting, then waiting on the patient, then closed", () => {
    const sorted = sortQueue([
      t("closed", { status: "closed" }), t("waiting-patient", { awaiting: "patient", waitingSince: null }),
      t("recent", { waitingSince: h(2) }), t("older", { waitingSince: h(10) }), t("overdue", { waitingSince: h(60) }), t("urgent", { urgent: true, waitingSince: h(1) }),
    ], now);
    expect(sorted.map((x) => x.id)).toEqual(["urgent", "overdue", "older", "recent", "waiting-patient", "closed"]);
  });
  it("does not mutate its input", () => {
    const input = [t("a"), t("b", { urgent: true })];
    sortQueue(input, now);
    expect(input.map((x) => x.id)).toEqual(["a", "b"]);
  });
});
