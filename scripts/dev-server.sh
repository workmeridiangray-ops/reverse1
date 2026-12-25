#!/usr/bin/env bash
# Starts the production build on :3100 with local test settings (used by the e2e scripts).
export APP_ENV=staging DATABASE_URL=${DATABASE_URL:-postgresql://campusrun_app:app@127.0.0.1:5432/campusrun} JOBS_SECRET=dev-jobs-secret
exec npx next start -p ${PORT:-3100}
