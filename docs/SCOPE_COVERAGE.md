# Scope coverage: what is built, what is tested, what is not

Source: *College and University ERP SaaS: Full scope* (22 sections). This is the result of the **second review**, made by reading the scope section by section against the code.

* **Built**: done, and exercised by an automated test in this repository (see README → Tests).
* **Partly**: the main path is built and tested; the last column says what is missing or untested.

Nothing here has run against live Razorpay or Brevo accounts, on a real domain, or under load. Nothing is deployed.

| # | Scope section | State | What is there | Missing or untested |
|---|---|---|---|---|
| 1 | Product boundary | Built | One credit-based semester model, English, INR with GST | |
| 2 | Public site and access | Partly | Marketing, pricing, solutions, add-ons, help, updates, demo, contact, sign-up, verification, sign-in, two-factor, recovery, invitations, workspace chooser, profile, security, session list, denied and expired states | Legal pages are drafts for counsel. No SSO (optional in the scope) |
| 3 | Subscriptions and setup | Partly | Checklist, plans, checkout, upgrade, downgrade, renewal, grace, read-only, cancellation, invoices, colour and **logo**, sample data, export, closure | No saved payment methods: each renewal is paid by hand. Real Razorpay never called |
| 4 | Roles and isolation | Built | Role editor, invitations, **change of role, department and campuses**, suspension, audit trail, support-access approval. **Campus limits are enforced in the database** for lists, files, exports and reports. Nobody can grant a sensitive role without the right to manage roles | A user's campus limit covers students and what belongs to them; shared catalogues (courses, programmes) stay visible |
| 5 | Institution and regulations | Built | Campus to batch, courses, credits, prerequisites, curriculum per regulation version | |
| 6 | Admissions | Partly | Enquiry, public application, documents, merit, seat matrix, offers, waitlist, deposit, enrolment | The application form's fields are fixed. No online application fee |
| 7 | Student lifecycle | Built | Record, documents, guardians, ID card, deferment, withdrawal, return, **programme and campus transfer that keeps identity, results and money**, service requests with fixed steps, separate accommodation records, clearance | A guardian login covers one student per workspace |
| 8 | Registration and advising | Built | Seats, basket with reasons, prerequisites, clashes, adviser approval, waitlist, add/drop, withdrawal, overrides, **section cancellation** | Add/drop does not change fees (see Decisions) |
| 9 | Timetable and attendance | Built | Conflict checks, room booking, substitutes, registers, corrections with reason, shortage review | Editing is by form, not drag-and-drop |
| 10 | Teaching and learning | Built | Assignments, rubrics, submissions, grade release, resources, **weekly teaching plan, notices, academic calendar**. Only the section's teacher, a substitute, the head of its department or the registrar can work on a section | |
| 11 | Exams | Built | **Exam application with fee reference and approval**, eligibility, exceptions, schedule, **printable seating plan, hall attendance**, invigilators, versioned hall tickets (withdrawn when the schedule changes), incidents. **A student who joins late gets a seat with the ticket** | |
| 12 | Assessment and results | Built | Mark entry with a **conflict warning when two people edit**, internal and external minimums, moderation, second-person approval, publication, revaluation, backlogs, transcript, **semester grade sheet** | PDF is the browser's Print |
| 13 | Fees | Partly | Plans, demands, instalments, receipts, scholarships, concessions, sponsors, refunds with second person, reconciliation, online payment with the institution's own keys, clearance | No automatic late fees. Real Razorpay never called |
| 14 | Campus services | Built | Library, hostel, maintenance, transport, placements | The library fine (₹5 a day) is fixed. No barcode scanning |
| 15 | Portals and reports | Built | Home page with **today's duties and notices** per role, student and guardian portal, nine reports with CSV. **Each report needs its own permission; a head of department sees only that department** | |
| 16 | Migration and graduation | Built | CSV import of students, courses, opening balances and **past results**, control totals, **institution sign-off**, refusal of a file already imported, progression that **moves the semester**, graduation review, award, **alumni** | Column names are fixed; there is no column-mapping screen |
| 17 | Platform administration | Partly | Workspaces, plans, coupons, credits, refund records, payments, jobs and retry, incidents, announcements, staff, usage, closures, audit | Refunds are recorded here and made in the provider's dashboard. Deleting a closed workspace is an operator script, on purpose |
| 18 | Integrations | Partly | Razorpay, Brevo, read-only API with keys, signed webhooks with log and retry | No screens for retention periods. Virus scanning (ClamAV) is built but never run against a real scanner |
| 19 | Interface | Partly | Scope palette and type, light and dark, saved views, two bulk actions, unsaved-work protection, all states | No quick-preview drawers, no other bulk actions |
| 20 | Engineering and acceptance | Partly | Isolation, concurrency and retry tests, backup and a restore drill, CI | No load test, penetration test, real-device test or browser other than Chromium. The Docker image was never built. No linter is set up |
| 21–22 | Handover | Partly | Source, migrations, deployment, operations and administrator guides | No editable design files, no training |

## What the second review found and fixed
These were wrong although the earlier version of this page called the sections done.

* Promoting a student did not move them to the next semester.
* Campus limits could be stored for a user but had no effect.
* A member's role, department or campus could not be changed after the invitation, and a user manager could hand out roles above their own.
* Some pages, reports and exports showed more than the person's section, department or permission allowed.
* Withdrawing a student also ended courses that were already finished.
* A student could be marked graduated from the status form, without the graduation review.
* Two people entering marks could overwrite each other silently; returned marks kept the moderated figure; a revaluation could pass a student below the external minimum, and a second revaluation measured from the wrong starting total.
* Cancelling an exam deleted its incidents; old hall tickets stayed valid after the schedule changed.
* The same opening-balance file could be posted twice.
* Receipts, scholarships and refunds on one student were not protected against simultaneous changes.

Each has a fix and a rule test in `tests/db/rules-review.test.ts`, `rules-data.test.ts` or `rules-exams.test.ts`.

## Decisions to confirm
* Plan prices (₹14,999 / ₹39,999 / ₹89,999 a month; yearly = 10 months) and limits are placeholders in `scripts/bootstrap-platform.ts`.
* Trial 14 days; renewal grace 7 days, then read-only; GST 18% frozen on each invoice; closed workspaces kept 30 days.
* Attendance older than 3 days needs a permission and a reason.
* Results, refunds, scholarships, graduation and past-results imports need two different people. An institution with one user cannot finish them.
* Add/drop and programme transfer never change fees by themselves; finance is told about a transfer and decides.
* Student fees go to the institution's own Razorpay account; subscriptions go to the platform's.
