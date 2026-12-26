# Administrator guide

## Institution owner / registrar (first week)
1. Sign up at `/signup`, verify your email, sign in. A 14-day trial starts.
2. **Setup** checklist (auto-detects progress): institution details → campus → department → **regulation version** (grading scale JSON, credit limits, attendance minimum; set status *Active* before a batch uses it) → programme → **batch** (binds a cohort to one regulation version) → courses (+ prerequisites and curriculum under Academics) → term (status *Registration* or *Running*, set the add/drop date).
3. **People & roles → Invite** registrar, admissions, faculty, exam controller, finance. Roles are editable (sensitive permissions are highlighted; every change needs a reason). Suspending someone ends their access immediately.
4. Admissions: Academics → Admission cycles and **Seat matrix** (seats per programme/category, deposit). Applications → verify documents → shortlist → offer (claims a seat; refused when none left) → record acceptance (deposit) → enrol (creates the student and, optionally, a portal invitation).
5. Teaching: create sections (seat limit, teacher), schedule classes (rooms/teachers cannot be double-booked), open registration. Students register; advisers approve; waitlists promote automatically.
6. Results: faculty enter marks (AB absent, WH withheld) and submit → **exam controller moderates** (note required) → a **different** user approves → publish (students notified, source marks locked). Corrections after publication are revaluations; the previous result is kept.
7. Fees: Fee heads → Fee plans → *Raise demands*; record receipts; scholarships/concessions need a reason and a second person; refunds need a different approver. Students pay online once the institution adds **its own** Razorpay keys (Fees → Online payments).
8. **Billing**: choose plan (monthly/yearly + 18% GST), upgrade (prorated), downgrade at renewal (blocked with an explanation if usage exceeds the lower plan), cancel at period end. After a failed renewal you keep full access for 7 days, then the workspace is read-only (data is safe, exports remain possible).

### Settings, views and bulk actions
* **Settings** (owner/registrar with `workspace.manage`): brand colour, sample data (staging/dev only), full export, closure.
* **Theme**: every user picks light / dark / system from the header (stored in a cookie, so it also works on public pages).
* **Saved views**: filter the Students or Admissions list, name it, and it appears for you only.
* **Bulk actions**: tick rows, then use the bar under the table (message selected students; mark selected applications under review).
* **Recently opened** records appear on the home page.

## Platform staff (`/admin`)
Roles: *owner* (all), *billing* (payments), *support* (workspaces, leads), *tech* (jobs). Suspend/reactivate needs a reason and is audited; suspension ends all sessions. Support-access requests (platform request → owner approval → read-only, time-limited entry) are NOT built; support works from the audit log and the data the institution shares. Failed jobs: `/admin/jobs` → Retry.

## Not covered by the UI yet
Logo upload, quick-preview drawers, SSO, storage-quota reports. See `docs/SCOPE_COVERAGE.md`.
