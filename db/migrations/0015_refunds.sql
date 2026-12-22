-- One row per refund of a platform invoice. platform_invoices.refunded_paise is the sum of processed rows.
-- sending: the provider's answer is not known yet (safe to retry with the same key); pending: accepted by the provider, money not returned yet.
create table platform_refunds (id uuid primary key default gen_random_uuid(), invoice_id uuid not null references platform_invoices(id), company_id uuid not null references companies(id),
  amount_paise bigint not null check (amount_paise > 0), reason text not null, source text not null check (source in ('app','recorded','provider')),
  provider text, payment_id text, provider_refund_id text, status text not null check (status in ('sending','pending','processed','failed')), attempts int not null default 0, error text,
  created_by uuid references users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index platform_refund_provider_id on platform_refunds(provider, provider_refund_id) where provider_refund_id is not null;
create unique index platform_refund_one_unknown on platform_refunds(invoice_id) where status = 'sending';   -- settle an uncertain refund before starting another
create index platform_refund_invoice on platform_refunds(invoice_id);
insert into platform_refunds(invoice_id, company_id, amount_paise, reason, source, provider, status)
  select id, company_id, refunded_paise, 'Recorded before refunds were itemised', 'recorded', provider, 'processed' from platform_invoices where refunded_paise > 0;
grant select, insert, update on platform_refunds to mfg_app;
