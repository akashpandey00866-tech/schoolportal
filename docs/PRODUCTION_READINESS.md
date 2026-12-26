# Production readiness and release handoff

The repository contains deployment configuration for a Vercel frontend and a
Render backend. Configuration in this repository does not prove that a live
environment has been deployed or secured. Complete the checks below on a
separate staging environment before approving a production deployment.

## Configuration

- Verify the target service, database, Firebase project, domain, and owner
  identity. `render.yaml` currently names `schoolportal_staging` as its
  database: do not change or deploy that setting blindly. Select the intended
  database in the hosting configuration and verify it before release.
- Configure production `OWNER_EMAIL`, `MONGODB_URI`, `MONGODB_DB_NAME`,
  `CORS_ORIGIN`, `APP_BASE_URL`, Firebase Admin credentials, Firebase web
  configuration, and a verified email provider through the hosting dashboards.
  Do not commit secret values. The backend rejects Firebase emulator endpoints
  in production.
- Keep Razorpay in test mode until test checkout, webhook verification and
  reconciliation pass in staging. Live mode requires the live key pair and
  webhook secret; coordinate activation with the payment account owner.
- The per-user notification-read feature uses a `notificationreads` collection
  with a unique `{ notificationId: 1, userId: 1 }` index. Verify that the
  application database account can create it, or have the database administrator
  create it after checking for duplicates. Existing role-wide read states cannot
  be assigned to individual users; older broadcast notifications may appear unread.

## Verification

- Run GitHub Actions security, dependency, frontend and isolated MongoDB jobs;
  review all failures and skipped tests before release. CodeQL availability may
  depend on GitHub repository settings and licensing.
- In the intended environment, run `npm run verify:config` from `backend` with
  that environment's settings. It performs read-only database checks and does
  not print credential values. A staging-looking database name is a warning,
  not proof of which environment a database contains. Inspect its index report,
  especially the notification-read unique index.
- Confirm health, role isolation, login and logout, fees, payment reconciliation,
  notification reads, results, and PDF downloads using test accounts and test
  payments. Do not seed or run destructive test suites against real data.
- Configure and verify encrypted offsite backups, retention, access controls,
  restore drills, WAF/firewall, MFA, and alerting in the relevant providers.
  The application source and this workflow do not configure those services.
- Rate limiting and public response caching currently use process memory. They
  reset on restart and are not shared across replicas; configure a suitable
  shared protection layer before using multiple backend instances.
- Activity events are opt-in: set both `ACTIVITY_TRACKING_ENABLED=true` on the
  backend and `VITE_ACTIVITY_TRACKING_ENABLED=true` for the frontend build only
  after the school reviews its privacy notice and handling of children's data.
  Events expire after seven days (MongoDB TTL deletion can be delayed); only
  allow-listed pages and generic action categories are recorded. Counts reflect
  accepted browser events, not guaranteed unique people or every click; blockers,
  network failures and rate limits can prevent collection.
  Local development removes expired records on the next accepted activity event;
  it is not a production retention mechanism. The app checks the MongoDB TTL
  index before recording events and the owner screen reports its availability.
- The super-admin IP block applies to API requests only, not the static Vercel
  frontend or traffic outside the application. Verify `TRUST_PROXY` for the
  actual Vercel/Render proxy chain with an external client before enabling it:
  shared or misidentified proxy IPs can affect multiple people. The current IP
  cannot be blocked from its own session. Block state persists until unblocked;
  block/unblock audit records follow the separate audit-log retention policy.
  Cached block decisions may take up to five seconds to refresh across instances.

Rollback should restore the previous frontend and backend versions and follow
the provider's tested database recovery plan if data recovery is needed.
