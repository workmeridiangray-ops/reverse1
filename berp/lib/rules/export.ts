/** What "Export everything" contains. A database test fails if a new company table is in neither list. */
export const EXPORT_TABLES = ["tenants", "memberships", "branches", "warehouses", "tax_codes", "accounts", "customers", "suppliers", "items", "item_units", "enquiries", "quotations", "quotation_lines", "sales_orders", "sales_order_lines", "order_amendments", "reservations", "dispatches", "dispatch_lines", "dispatch_line_lots", "invoices", "invoice_lines", "payments", "payment_allocations", "credit_notes", "credit_note_lines", "refunds", "purchase_requests", "supplier_quotes", "purchase_orders", "purchase_order_lines", "goods_receipts", "goods_receipt_lines", "goods_receipt_lots", "supplier_bills", "supplier_returns", "stock_movements", "stock_lots", "stock_transfers", "stock_transfer_lines", "stock_transfer_lots", "bins", "bin_moves", "pick_lists", "pick_lines", "stock_counts", "stock_count_lines", "journal_entries", "journal_lines", "period_locks", "expenses", "projects", "project_milestones", "project_time", "project_expenses", "project_tasks", "departments", "employees", "leave_requests", "attendance", "shifts", "checklist_items", "assets", "work_orders", "custom_field_defs", "document_template_versions", "approval_rules", "approvals", "approval_delegations", "invitations", "webhook_endpoints", "api_keys", "support_grants", "subscription_events", "attachments", "audit_log"];
/** Left out on purpose, with the reason. */
export const NOT_EXPORTED: Record<string, string> = {
  notifications: "personal, not company records", notification_prefs: "personal", saved_views: "personal", profiles: "personal login details",
  webhook_deliveries: "transport log; the events themselves are exported", coupon_uses: "the operator's record", provider_events: "the operator's record",
};
/** Only these columns, where the rest is a secret or a large file. */
export const EXPORT_COLUMNS: Record<string, string> = {
  invitations: "id,tenant_id,email,role,expires_at,accepted_at,revoked_at", webhook_endpoints: "id,tenant_id,url,active", api_keys: "id,tenant_id,name,prefix,created_at,revoked_at", attachments: "id,tenant_id,entity,entity_id,name,mime,size,created_at",
};
/** Tables without an id column, and what to page by instead. */
export const EXPORT_ORDER: Record<string, string[]> = { attendance: ["employee_id", "day"], memberships: ["user_id"], period_locks: ["tenant_id"] };
