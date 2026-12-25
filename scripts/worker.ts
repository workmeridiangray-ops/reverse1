/* Long-running worker: drains the job queue every few seconds. Alternative to calling POST /api/jobs/run from cron. */
import "../lib/job-handlers";
import { runDueJobs } from "../lib/jobs";
async function loop() { for (;;) { try { const r = await runDueJobs(25); if (r.done || r.failed) console.log(new Date().toISOString(), r); } catch (e) { console.error("worker error", e); } await new Promise((r) => setTimeout(r, 5000)); } }
loop();
