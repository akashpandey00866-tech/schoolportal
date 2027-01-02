# School portal operations

## Monitoring

Open System health as the owner or super admin. Readings describe the current Node process only and reset on restart. CPU is measured relative to one core. The API counts use the last 500 completed responses. Database samples cover up to 500 successful instrumented Mongoose operations, including time spent waiting on the driver. They exclude direct driver calls, failures and some writes. No query text, URLs or student data are sampled. Heap history covers ten minutes at most. A rising baseline after several periods of low traffic warrants investigation.

Storage is a one-minute snapshot from MongoDB dbStats. Atlas billing and quota displays can use different measurements. Statistics may be unavailable if the database role lacks permission. Use Audit Logs for recorded changes and device sign-outs. Activity tracking retains its existing deployment setting.

## Daily backups

The worker is inactive until explicitly configured by the operator. Use one always-on backend instance with MongoDB Database Tools on PATH. A sleeping server cannot guarantee a daily schedule. Never use an ephemeral deployment filesystem for the only copy.

Use a restricted read-only backup account scoped to the intended school database. Supply MONGODUMP_CONFIG as an absolute path to a protected mongodump configuration for that database, BACKUP_PASSPHRASE as a strong secret kept separately, and SCHOOL_BACKUP_DIR as an absolute private durable directory outside the project. Restrict the directory to the service account. Use mode 0700 on Unix and a private ACL on Windows. Never commit these values or files. Budget storage and arrange retention separately. This job does not delete old archives.

When configured, the backend checks the current UTC day on start and at the next midnight UTC. It runs the existing encrypted backup tool in a child process, verifies the archive and retries failures hourly. An existing file is verified without being overwritten. A damaged archive requires operator review. Verification checks encrypted file integrity. Schedule a separate restore drill into an isolated database and compare record counts before relying on backups. Uploaded files in Firebase Storage require their own backup.

## Sessions and offline attendance

Signed-in devices lists the most recent 50 unexpired Mongo-backed sessions seen by this version. Device type is a browser estimate. Firebase refreshes within a sign-in share a session. Sign-ins for the same Firebase account in the same second can share an entry. Remote sign-out takes effect on the next authenticated API request. Already displayed content can remain on a disconnected device.

Open a full-day roster while online. Keep that tab open during an interruption. A single draft of marks and student IDs is kept in session storage for up to eight hours. Names and remarks are excluded. A new draft replaces the previous one. Sign out on shared devices. Restore requires the same account, session, date, section and roster. Review and submit manually or confirm Submit on reconnect. Keep the same tab open for queued submission. A failed write needs manual review before retrying. Only the server confirmation locks the day.

## Release checks

Before deployment verify that the target database supports the declared indexes and has no duplicate active transaction or gateway IDs. Use the existing role and attendance tests against a disposable local replica set. Check Firebase rules for profile image upload paths. No migration, credential change or deployment is performed by these notes.

## Login access and history

Admins can open Login access under Administration. A maximum of 0 means unlimited, which is the initial setting. Choose 1 through 10000 to set a limit based on your own tested capacity. This setting requires MongoDB. A seat represents one signed-in account across all its devices. The owner is counted in activity but has emergency access outside the seat count. Existing accounts stay admitted if a limit is lowered. New accounts that cannot get a seat receive HTTP 503 and a maintenance message after authentication. Public pages remain available. This controls portal access. Firebase manages its own identity sign-in separately.

Live counts refresh every 15 seconds. An account with recent use in the last five minutes is active. A signed-in account idle for five to thirty minutes is inactive and still holds a seat. After thirty minutes of inactivity the server rejects that session. The normal browser sends an activity heartbeat up to once a minute. Session expiry and network outages can affect counts. Closing a tab without signing out does not immediately release its seat.

The backend takes one aggregate sample each minute while running. History begins when the backend starts with MongoDB and expires after seven days. No historical users or names are stored in those samples. The time selector uses the administrator's local time. There is no reconstruction of gaps when the backend sleeps. Limit changes are logged. Five backend login failures in ten minutes trigger a warning in Login access. Failed provider sign-ins that never reach this API are not included.

System health warnings use a 512 MB storage planning budget. The app does not read Atlas plan settings or send external alerts. Admission form drafts stay in the current tab for up to 30 minutes. Sign out before handing a shared device to another person. Automatic payment checks apply to a pending gateway order on the open payment screen, never create another charge and stop after three attempts. An invalid signature still requires manual review.

## Admin sign-in security

Admin, super admin and owner accounts can enroll individually under Admin > Sign-in security. Sign in again if the session is older than ten minutes. Scan the QR with an authenticator app, confirm the current code and save all eight single-use recovery codes offline. Neither the setup key nor the recovery codes should be sent to support.

Once enrolled, use a fresh code for each new sign-in. If a phone is lost, use a recovery code to sign in and a second unused recovery code to turn off verification. Enroll the replacement phone immediately. Five failed attempts trigger a ten-minute wait.

Enrollment requires MongoDB and a persistent encryption key. Legacy enrollment uses JWT_SECRET (at least 32 characters). An optional server-only ADMIN_FACTOR_KEY accepts 32 random bytes encoded as 64 hexadecimal characters. Keep it in a secret manager, separate from the database and JWT signing keys. Never put it in a VITE variable or share it in a message.

### Two servers using one enrollment

1. Confirm the servers intentionally use the same database and the same admin account. Prefer a separate staging database for development. Do not share a production secret with an untrusted development machine.
2. Confirm unused recovery codes are stored offline. Install compatible backend code on every server before enabling the dedicated key. Never replace JWT_SECRET as a troubleshooting step.
3. With configuration approval, supply the same dedicated ADMIN_FACTOR_KEY to all trusted backends for this database. Keep the original signing key on the enrollment server. Validate secret manager versions before allowing sign-ins.
4. Start a new sign-in on the server where the original code works. A successful fresh authenticator code upgrades that enrollment atomically. A recovery code does not migrate it. Wait for a new code before the next device signs in.
5. Verify both servers. If a server returns ADMIN_FACTOR_KEY_UNAVAILABLE, use a recovery code and check its configuration. A missing key or damaged enrollment can produce the same error. The application never logs a key or code. Use the error reference to match server logs.
6. After migration retain the dedicated key and a compatible backend on rollback. Downgrading to an older reader or removing the key prevents verification of migrated enrollments.

Google sign-in requires the Google provider enabled for the matching Firebase project and the portal hostname listed in authorized domains. Production requires the configured Firebase Admin credentials. Never place private credentials in the browser bundle.
