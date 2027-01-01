# Administrator guide

## Institution owner / registrar (first week)
1. Sign up at `/signup`, verify your email, sign in. A 14-day trial starts.
2. **Setup** checklist (auto-detects progress): institution details → campus → department → **regulation version** (grading scale JSON, credit limits, attendance minimum; set status *Active* before a batch uses it) → programme → **batch** (binds a cohort to one regulation version) → courses (+ prerequisites and curriculum under Academics) → term (status *Registration* or *Running*, set the add/drop date).
3. **People & roles → Invite** registrar, admissions, faculty, exam controller, finance. Roles are editable (sensitive permissions are highlighted; every change needs a reason). Suspending someone ends their access immediately.
   * **Change access** (next to each person) changes role, department and campuses; a reason is required. A head of department needs a department, or sees no reports.
   * Ticking campuses limits that person to students of those campuses, everywhere. No tick means all campuses. Giving a role with sensitive permissions needs the right to manage roles.
4. Admissions: Academics → Admission cycles and **Seat matrix** (seats per programme/category, deposit). Applications → verify documents → shortlist → offer (claims a seat; refused when none left) → record acceptance (deposit) → enrol (creates the student and, optionally, a portal invitation).
5. Teaching: create sections (seat limit, teacher), schedule classes (rooms/teachers cannot be double-booked), open registration. Students register; advisers approve; waitlists promote automatically.
6. Results: faculty enter marks (AB absent, WH withheld) and submit → **exam controller moderates** (note required) → a **different** user approves → publish (students notified, source marks locked). Corrections after publication are revaluations; the previous result is kept.
7. Fees: Fee heads → Fee plans → *Raise demands*; record receipts; scholarships/concessions need a reason and a second person; refunds need a different approver. Students pay online once the institution adds **its own** Razorpay keys (Fees → Online payments).
8. **Billing**: choose plan (monthly/yearly + 18% GST), upgrade (prorated), downgrade at renewal (blocked with an explanation if usage exceeds the lower plan), cancel at period end. After a failed renewal you keep full access for 7 days, then the workspace is read-only (data is safe, exports remain possible).

### During the year
* **Notices & calendar**: the office posts to everyone, students or staff; teachers post to their own sections. Term dates appear in the calendar by themselves.
* **Exam applications**: tick *Students must apply for exams* on the term. Students apply under Exams; decide under Exams & results → Exam applications. Without an approved application the hall ticket is withheld.
* **Exam day**: Exams & results → Schedule → the exam's seating plan. Print it, and record who was absent there. Invigilators see only their own exams. If the schedule changes, earlier hall tickets are withdrawn: issue them again.
* **Progression**: promoting moves the student up one semester; changing the decision moves them back. Graduation goes through Progression → Graduation only; afterwards a graduate can be marked alumni.
* **Transfer**: student record → *Move to another programme or campus*. Running registrations end; results and fees stay. Finance is notified and decides about fees.
* **Grade sheet**: transcript → *Grade sheet* next to a semester, then print.

### Bringing in old data
Data → Import: students, courses, opening balances, past results. Check the preview and the totals, tick the sign-off, then import. Rows with errors are left out and stay listed. Create the old terms first (status *Closed*). **Past results must be signed off by a different person than the one who uploaded them**, with the right to approve results. A file can be imported once.

### Settings, views and bulk actions
* **Settings** (owner/registrar with `workspace.manage`): brand colour, logo (PNG or JPG, up to 300 KB), sample data (staging/dev only), full export, closure.
* **Theme**: every user picks light / dark / system from the header (stored in a cookie, so it also works on public pages).
* **Saved views**: filter the Students or Admissions list, name it, and it appears for you only.
* **Bulk actions**: tick rows, then use the bar under the table (message selected students; mark selected applications under review).
* **Recently opened** records appear on the home page.

## Platform staff (`/admin`)
Roles: *owner* (all), *billing* (payments), *support* (workspaces, leads), *tech* (jobs). Suspend/reactivate needs a reason and is audited; suspension ends all sessions. Support access: request it on the workspace's page with a reason; the institution's owner approves or refuses under **Support access**. It is read-only, ends by itself, and is audited. Failed jobs: `/admin/jobs` → Retry.

## Not in the product
See `docs/SCOPE_COVERAGE.md`.
