# Portal reliability review

Initial risk matrix before edits. Paths relative to frontend/src unless marked backend. Evidence and release decision follow below.

|Risk|Case and files|Initial behavior|Controlled reproduction|Proposed fix|
|---|---|---|---|---|
|Critical|Duplicate payment, services/razorpayCheckout.js, pages/student/StudentOnlinePayments.jsx, backend/src/controllers/razorpayController.js|Server settlement checks exist. Pending checkout is held in component state. Shared mutation retry can repeat other writes.|Mock a 503 after checkout, reload and reconcile the same order. Run Mongo settlement tests.|Retain the pending order per account, lock repeated callbacks and submissions, never retry writes by default.|
|Critical|Expired session, services/api.js and context/AuthContext.jsx|401 removes drafts. A late response can clear a newer session.|Expire an in-flight token, switch accounts and replay the old response.|Compare request credentials, preserve scoped tab drafts on expiry and clear on explicit logout.|
|High|Invalid links, pages/student/StudentDashboard.jsx and backend/src/controllers/notificationController.js|Only an inbox and mark-read action exist. Missing and forbidden return different errors. No native push handler or post model.|Delete synthetic item, revoke access, pass malformed IDs and double tap.|Validate inbox IDs, resolve only authorized messages, use one unavailable response and a safe inbox return. Never follow payload URLs.|
|High|Network handover, attendance/pages/teacher/TeacherAttendanceMark.jsx|Queued offline submit exists. Lost acknowledgement leaves outcome unclear.|Drop response after save and reload register.|Read back register before another attempt. Preserve unconfirmed draft.|
|High|Server failures, main.jsx, App.jsx, pages/admin/DailyReview.jsx|No React boundary. Malformed trend can break render.|Inject 500, malformed JSON, invalid shape and throw in render.|Root and route recovery, schema checks, anonymous diagnostic IDs.|
|High|API restricted, services/api.js, queryClient.mjs|Queries retry even on forbidden. Error bodies may reach UI.|Compare forbidden, network abort and 503.|Classify failures and redact unexpected server responses.|
|High|Slow API, services/api.js|No default deadline.|Delay a synthetic read past deadline.|Bound ordinary requests, respect explicit timeouts.|
|Medium|Constrained bandwidth, queryClient.mjs|Retries compound slow requests. Reconnect disabled.|Throttle stub response, disconnect and restore.|Bound read retries, allow reconnect, show accessible status.|
|Medium|Missing images, main.jsx|Image recovery varies by component.|Fail image request and check alternative.|Add a single local fallback for uncaught load errors.|
|N/A|AI provider outage|No runtime provider found in app sources.|No provider call to stub.|No new integration.|

## Results and release decision

Hold release. Local synthetic regression evidence below covers the tested screens only. Production, external payment services, real student records and deployment settings were not used for fault injection. No staging target or physical device was verified. Require a human review of payment, authentication and authorization changes before any release.

|Case|Local status|Evidence and residual scope|
|---|---|---|
|Network handover|Pass|loginAccessBrowser queues offline, loses the POST acknowledgement, reads matching saved marks and locks the day with exactly one POST. Actual Wi-Fi to cellular transition is blocked.|
|Constrained bandwidth|Pass|Slow summary displays a status and recovers. Chromium transferred a synthetic 12 KiB fixture at 24 KiB/s with 120 ms latency. The refresh control stayed usable. Mobile carrier behavior remains unverified.|
|Restricted API|Pass|reliabilityBrowser aborts the API and compares 403 against 503. Service failures retain the session. Corporate DNS and captive portals are untested.|
|Slow API|Pass|Injected 450 ms summary delay, 80 ms override against a 350 ms endpoint and successful refresh. Shared Axios default is 30 seconds. Independent SDK requests have their own policies.|
|AI outage|Not applicable|No runtime AI dependency identified.|
|Duplicate payments|Pass|razorpayRecoveryBrowser sends the checkout callback twice. One order, one verify, 503, reload, inconsistent success with CREATED rejected, same-order COMPLETED required. Mongo settlement tests ran in isolation. Real provider sandbox and multi-device concurrency remain blocked.|
|Session expiry|Pass|401 removes current token while scoped drafts remain in tab storage. Tests cover mismatched account and stale credential comparisons. Manual logout clears drafts. Full multi-tab Firebase rotation and live OAuth remain unverified.|
|Missing images|Pass|Broken image switches to a rendered local placeholder. CSS backgrounds and external PDF images need separate visual checks.|
|Server failures|Pass|500, 503, invalid JSON, wrong trend schema, offline, render throw and recovery button checked. errorHandler test confirms same opaque reference in log and response without fixture data. Shared diagnostics only. Legacy controller logs and third-party browser logs need separate review.|
|Invalid links|Pass|Operations test opens an allowed fixture, denies another role, deletes only this test item and verifies identical missing response. Browser tests cover direct route, visibility event, invalid query, sign-out, retry destination and inbox return. Two synchronous taps produced one authorized detail request. Invalid attendance and result shapes no longer interrupt the inbox. No native push handler or linked post model exists.|
|Release acceptance|Blocked|Real devices, OS lifecycle, staging, external test gateway, live OAuth and human review outstanding. No release approval implied.|

### Reproduction

Use isolated local MongoMemoryReplSet with the test database name schoolportal_test_attendance_classid and NODE_ENV=test. Never point Mongo tests at shared databases. The backend run covered 103 passing tests across 13 suites including operations, errorHandler, auth_flow, security_e2e, googleIdentity and razorpay_mongo. The frontend run covered 17 passing tests. From frontend run

```
node --test --test-concurrency=1 tests/razorpayRecoveryBrowser.test.mjs tests/googleSignInBrowser.test.mjs tests/secureProduction.test.mjs tests/authHeader.test.mjs tests/offlineAttendance.test.mjs tests/loginAccessBrowser.test.mjs tests/studentNavigationBrowser.test.mjs tests/reliabilityBrowser.test.mjs
```

Chrome with Playwright used mocked APIs, synthetic accounts and mobile viewport sizes. Vite build passed in a temporary output folder. Main bundle about 610 kB minified triggers a size warning. Loading and recovery controls were located by accessible names and status or alert roles. A screen reader audit is still required.

### Limits and rollback

A pending checkout lock is scoped to a browser tab and account. Losing tab storage or starting on another device needs server-side payment history review. Do not infer a failed payment from an interrupted connection. Compare the original gateway order with the school ledger before any further charge. Attendance notes stay in memory. Draft expiry and storage restrictions still apply. Notification details resolve the message itself and ignore embedded URLs. No arbitrary target routing was added.

Review changes by batch and preserve earlier uncommitted work. For a future release, record a known-good client and API artifact first. Roll back the affected client batch to its prior build before retiring the corresponding backend route. For local rollback, reverse only the reviewed hunks in these groups, including their tests. Avoid resetting the whole workspace.

1. Payment and register recovery in razorpayCheckout, StudentOnlinePayments and TeacherAttendanceMark.
2. Session and network handling in AuthContext, api, queryClient, reliability, main, Recovery, App, DailyReview and backend errorHandler.
3. Inbox flow in inbox, Notice, LoginPage, StudentDashboard, App, api, useSystemQueries, notificationRoutes, notificationController and Notification. Preserve access checks and any recorded expiry dates.

Re-run the same isolated suites after rollback. No data migration, payment reversal or configuration change is needed. Never delete receipt, settlement, session or audit records as part of code rollback.

## Follow-up verification

|Check|Outcome|Evidence|
|---|---|---|
|Firebase Google provider|Pass for provider and popup|Read-only API returned enabled. Real Chrome reached Google's account selector. No personal credentials entered. A full OAuth session with a provisioned test identity remains blocked.|
|Integrated mobile web flow|Pass in emulation|Run `node --test ../frontend/tests/mobilePortalApi.test.mjs` from backend with the cached MongoMemoryServer binary and Chrome. Pixel 5 touch emulation used the local Express API, ephemeral MongoDB and synthetic accounts. Signed-out inbox link returned to the correct authorized item. A deleted item became unavailable on simulated resume. Student logout, admin login, authenticator enrollment, second sign-in with recovery code and daily review passed. Student accounts were synthetic without a linked roster profile.|
|Regression follow-up|Pass|103 backend tests, 3 student navigation tests, 2 reliability tests and the additional integrated test passed. Concurrent Vite startup initially exceeded the old test navigation budget. An isolated rerun passed with a 45 second navigation limit. Vite built successfully with the existing size warning.|
|Physical device and hosted staging|Blocked|No connected device bridge or ready Vercel preview found. Chromium did not emit OS lifecycle events in headless mode, so the test explicitly dispatched resume after freeze and unfreeze. An isolated local database does not attest to hosted infrastructure.|
|Gateway sandbox|Blocked|Only a test-prefixed credential pair in test mode was used. The sandbox order request returned HTTP 401. No order confirmation, payment or charge. Never substitute live credentials.|
|Human release review|Blocked|Reviewer should check same-order settlement, auth expiry and draft isolation, Google sign-in with a provisioned account, admin second-factor enforcement and notification authorization before release.|

Additional rollback scope includes the missing-settings fallback in backend/src/controllers/publicSiteController.js and lifecycle listeners in frontend/src/pages/student/Notice.jsx. Revert only the specific follow-up hunks if necessary. Keep the isolated tests. No production deployment or configuration change was made during this follow-up.
