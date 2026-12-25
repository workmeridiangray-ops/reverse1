/**
 * RLS read matrix, against real Supabase Postgres.
 * Each row: which rows of each table every role can see, by exact count, plus
 * a blanket check that nobody ever sees another clinic's rows.
 */
import { afterAll, describe, expect, it } from "vitest";
import { as, CLINIC_A, CLINIC_B, failure, ID, pool, type UserKey } from "./helpers";

afterAll(() => pool.end());

type Table =
  | "clinics"
  | "profiles"
  | "patients"
  | "rooms"
  | "appointments"
  | "consultations"
  | "prescriptions"
  | "invoices"
  | "invoice_lines"
  | "payments"
  | "invoice_balances"
  | "audit_log"
  | "patient_allergies"
  | "lab_test_types"
  | "lab_reference_ranges"
  | "lab_orders"
  | "lab_results"
  | "stock_products"
  | "stock_batches"
  | "stock_movements"
  | "dispenses"
  | "dispense_items"
  | "appointment_requests"
  | "consultation_addenda"
  | "refunds"
  | "invitations"
  | "message_threads"
  | "messages";

const TABLES: Table[] = [
  "clinics",
  "profiles",
  "patients",
  "rooms",
  "appointments",
  "consultations",
  "prescriptions",
  "invoices",
  "invoice_lines",
  "payments",
  "invoice_balances",
  "audit_log",
  "patient_allergies",
  "lab_test_types",
  "lab_reference_ranges",
  "lab_orders",
  "lab_results",
  "stock_products",
  "stock_batches",
  "stock_movements",
  "dispenses",
  "dispense_items",
  "appointment_requests",
  "consultation_addenda",
  "refunds",
  "invitations",
  "message_threads",
  "messages",
];

// Expected visible row counts from supabase/seed.sql. "audit" = any (>0).
const EXPECTED: Record<UserKey, Partial<Record<Table, number | "some">>> = {
  adminA: { clinics: 1, profiles: 8, patients: 7, rooms: 4, appointments: 10, consultations: 0, prescriptions: 0, invoices: 3, invoice_lines: 4, payments: 2, invoice_balances: 3, audit_log: "some", patient_allergies: 0, lab_test_types: 4, lab_reference_ranges: 6, lab_orders: 0, lab_results: 0, stock_products: 4, stock_batches: 6, stock_movements: 6, dispenses: 0, dispense_items: 0, appointment_requests: 1, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 1, messages: 1 },
  doctorA: { clinics: 1, profiles: 8, patients: 7, rooms: 4, appointments: 10, consultations: 3, prescriptions: 3, invoices: 0, invoice_lines: 0, payments: 0, invoice_balances: 0, audit_log: 0, patient_allergies: 3, lab_test_types: 4, lab_reference_ranges: 6, lab_orders: 3, lab_results: 4, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 0, consultation_addenda: 1, refunds: 0, invitations: 0, message_threads: 1, messages: 1 },
  doctorA2: { clinics: 1, profiles: 8, patients: 7, rooms: 4, appointments: 10, consultations: 3, prescriptions: 3, invoices: 0, invoice_lines: 0, payments: 0, invoice_balances: 0, audit_log: 0, patient_allergies: 3, lab_test_types: 4, lab_reference_ranges: 6, lab_orders: 3, lab_results: 4, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 0, consultation_addenda: 1, refunds: 0, invitations: 0, message_threads: 1, messages: 1 },
  deskA: { clinics: 1, profiles: 8, patients: 7, rooms: 4, appointments: 10, consultations: 0, prescriptions: 0, invoices: 3, invoice_lines: 4, payments: 2, invoice_balances: 3, audit_log: 0, patient_allergies: 0, lab_test_types: 0, lab_reference_ranges: 0, lab_orders: 0, lab_results: 0, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 1, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 1, messages: 1 },
  labA: { clinics: 1, profiles: 8, patients: 7, rooms: 4, appointments: 0, consultations: 0, prescriptions: 0, invoices: 0, invoice_lines: 0, payments: 0, invoice_balances: 0, audit_log: 0, patient_allergies: 0, lab_test_types: 4, lab_reference_ranges: 6, lab_orders: 3, lab_results: 4, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 0, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 0, messages: 0 },
  pharmA: { clinics: 1, profiles: 8, patients: 7, rooms: 4, appointments: 0, consultations: 0, prescriptions: 3, invoices: 0, invoice_lines: 0, payments: 0, invoice_balances: 0, audit_log: 0, patient_allergies: 3, lab_test_types: 0, lab_reference_ranges: 0, lab_orders: 0, lab_results: 0, stock_products: 4, stock_batches: 6, stock_movements: 6, dispenses: 0, dispense_items: 0, appointment_requests: 0, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 0, messages: 0 },
  // Amal: own record, own 2 appointments, only the ACTIVE prescription, own ISSUED invoice and its lines/payments.
  patientA: { clinics: 1, profiles: 1, patients: 1, rooms: 0, appointments: 2, consultations: 0, prescriptions: 1, invoices: 1, invoice_lines: 2, payments: 1, invoice_balances: 1, audit_log: 0, patient_allergies: 1, lab_test_types: 1, lab_reference_ranges: 0, lab_orders: 0, lab_results: 1, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 1, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 2, messages: 2 },
  // Deactivated staff: everything resolves to nothing.
  inactiveDeskA: { clinics: 0, profiles: 1, patients: 0, rooms: 0, appointments: 0, consultations: 0, prescriptions: 0, invoices: 0, invoice_lines: 0, payments: 0, invoice_balances: 0, audit_log: 0, patient_allergies: 0, lab_test_types: 0, lab_reference_ranges: 0, lab_orders: 0, lab_results: 0, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 0, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 0, messages: 0 },
  adminB: { clinics: 1, profiles: 4, patients: 2, rooms: 1, appointments: 2, consultations: 0, prescriptions: 0, invoices: 1, invoice_lines: 1, payments: 0, invoice_balances: 1, audit_log: "some", patient_allergies: 0, lab_test_types: 2, lab_reference_ranges: 3, lab_orders: 0, lab_results: 0, stock_products: 1, stock_batches: 1, stock_movements: 1, dispenses: 0, dispense_items: 0, appointment_requests: 1, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 1, messages: 1 },
  doctorB: { clinics: 1, profiles: 4, patients: 2, rooms: 1, appointments: 2, consultations: 1, prescriptions: 0, invoices: 0, invoice_lines: 0, payments: 0, invoice_balances: 0, audit_log: 0, patient_allergies: 1, lab_test_types: 2, lab_reference_ranges: 3, lab_orders: 1, lab_results: 1, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 0, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 0, messages: 0 },
  deskB: { clinics: 1, profiles: 4, patients: 2, rooms: 1, appointments: 2, consultations: 0, prescriptions: 0, invoices: 1, invoice_lines: 1, payments: 0, invoice_balances: 1, audit_log: 0, patient_allergies: 0, lab_test_types: 0, lab_reference_ranges: 0, lab_orders: 0, lab_results: 0, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 1, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 1, messages: 1 },
  patientB: { clinics: 1, profiles: 1, patients: 1, rooms: 0, appointments: 1, consultations: 0, prescriptions: 0, invoices: 1, invoice_lines: 1, payments: 0, invoice_balances: 1, audit_log: 0, patient_allergies: 1, lab_test_types: 0, lab_reference_ranges: 0, lab_orders: 0, lab_results: 0, stock_products: 0, stock_batches: 0, stock_movements: 0, dispenses: 0, dispense_items: 0, appointment_requests: 1, consultation_addenda: 0, refunds: 0, invitations: 0, message_threads: 1, messages: 1 },
};

const HOME_CLINIC: Record<UserKey, string> = {
  adminA: CLINIC_A, doctorA: CLINIC_A, doctorA2: CLINIC_A, deskA: CLINIC_A, labA: CLINIC_A, pharmA: CLINIC_A,
  patientA: CLINIC_A, inactiveDeskA: CLINIC_A,
  adminB: CLINIC_B, doctorB: CLINIC_B, deskB: CLINIC_B, patientB: CLINIC_B,
};

const users = Object.keys(EXPECTED) as UserKey[];
const cases = users.flatMap((u) => TABLES.map((t) => [u, t] as const));

describe("RLS read matrix", () => {
  it.each(cases)("%s sees the expected rows of %s", async (user, table) => {
    const expected = EXPECTED[user][table];
    const rows = await as(user, (q) => q<{ n: number }>(`select count(*)::int as n from public.${table}`));
    const n = rows[0]?.n ?? -1;
    if (expected === "some") expect(n).toBeGreaterThan(0);
    else expect(n).toBe(expected);
  });
});

describe("clinic isolation", () => {
  const withClinic: Table[] = TABLES.filter((t) => t !== "clinics");
  it.each(users.flatMap((u) => withClinic.map((t) => [u, t] as const)))(
    "%s never sees another clinic's rows in %s",
    async (user, table) => {
      const other = HOME_CLINIC[user] === CLINIC_A ? CLINIC_B : CLINIC_A;
      const rows = await as(user, (q) =>
        q<{ n: number }>(`select count(*)::int as n from public.${table} where clinic_id = $1`, [other]),
      );
      expect(rows[0]?.n).toBe(0);
    },
  );

  it.each(users)("%s cannot read another clinic's patient by id", async (user) => {
    const target = HOME_CLINIC[user] === CLINIC_A ? ID.jon : ID.amal;
    const rows = await as(user, (q) => q(`select id from public.patients where id = $1`, [target]));
    expect(rows).toHaveLength(0);
  });
});

describe("patient self-scoping", () => {
  it("patient sees only their own patient record", async () => {
    const rows = await as("patientA", (q) => q<{ id: string }>(`select id from public.patients`));
    expect(rows.map((r) => r.id)).toEqual([ID.amal]);
  });
  it("patient cannot see draft prescriptions", async () => {
    const rows = await as("patientA", (q) => q(`select id from public.prescriptions where id = $1`, [ID.rxDraft]));
    expect(rows).toHaveLength(0);
  });
  it("patient cannot see clinical notes, even their own", async () => {
    const rows = await as("patientA", (q) => q(`select id from public.consultations where patient_id = $1`, [ID.amal]));
    expect(rows).toHaveLength(0);
  });
  it("patient cannot see other staff profiles", async () => {
    const rows = await as("patientA", (q) => q<{ role: string }>(`select role from public.profiles`));
    expect(rows.map((r) => r.role)).toEqual(["patient"]);
  });
});

describe("minimum necessary access for staff", () => {
  it("reception and admin cannot read clinical notes", async () => {
    for (const u of ["deskA", "adminA"] as const) {
      const rows = await as(u, (q) => q(`select id from public.consultations`));
      expect(rows, u).toHaveLength(0);
    }
  });
  it("doctors cannot read billing", async () => {
    const rows = await as("doctorA", (q) => q(`select id from public.invoices`));
    expect(rows).toHaveLength(0);
  });
  it("lab and pharmacy cannot read the schedule", async () => {
    for (const u of ["labA", "pharmA"] as const) {
      expect(await as(u, (q) => q(`select id from public.appointments`)), u).toHaveLength(0);
    }
  });
});

describe("table privileges", () => {
  it("no table in public grants TRUNCATE (which ignores RLS) to a request role", async () => {
    const rows = await as("adminA", (q) =>
      q<{ table_name: string; grantee: string }>(
        `select table_name, grantee from information_schema.role_table_grants
          where table_schema = 'public' and privilege_type = 'TRUNCATE' and grantee in ('anon', 'authenticated')`,
      ),
    );
    expect(rows).toEqual([]);
  });
  it("anon has no privileges of any kind on public tables", async () => {
    const rows = await as("adminA", (q) =>
      q<{ table_name: string }>(
        `select distinct table_name from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'`,
      ),
    );
    expect(rows).toEqual([]);
  });
  it("no table has RLS disabled", async () => {
    const rows = await as("adminA", (q) =>
      q<{ relname: string }>(
        `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
      ),
    );
    expect(rows).toEqual([]);
  });
});

describe("minimum necessary access: Phase 2", () => {
  it("reception and admin cannot read allergies or lab data", async () => {
    for (const u of ["deskA", "adminA"] as const) {
      expect(await as(u, (q) => q(`select id from public.patient_allergies`)), u).toHaveLength(0);
      expect(await as(u, (q) => q(`select id from public.lab_results`)), u).toHaveLength(0);
    }
  });
  it("the pharmacist sees allergies but not lab results", async () => {
    expect((await as("pharmA", (q) => q(`select id from public.patient_allergies`))).length).toBeGreaterThan(0);
    expect(await as("pharmA", (q) => q(`select id from public.lab_results`))).toHaveLength(0);
  });
  it("a patient sees only RELEASED results: the unreleased ferritin is hidden by the database", async () => {
    const rows = await as("patientA", (q) => q<{ flag: string; released_at: Date | null }>(`select flag, released_at from public.lab_results`));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.released_at).toBeInstanceOf(Date);
    const hidden = await as("patientA", (q) => q(`select id from public.lab_results where id = 'ca000000-0000-4000-8000-000000000002'`));
    expect(hidden).toHaveLength(0);
  });
});

describe("anonymous access", () => {
  it.each(TABLES)("anon is refused on %s", async (table) => {
    const msg = await failure(as(null, (q) => q(`select 1 from public.${table} limit 1`)));
    expect(msg).toMatch(/permission denied/);
  });

  it("anon cannot call log_record_access", async () => {
    const msg = await failure(as(null, (q) => q(`select public.log_record_access('patients', $1)`, [ID.amal])));
    expect(msg).toMatch(/permission denied/);
  });

  it("internal helper schema is not reachable by anon", async () => {
    const msg = await failure(as(null, (q) => q(`select app.clinic_id()`)));
    expect(msg).toMatch(/permission denied/);
  });
});
