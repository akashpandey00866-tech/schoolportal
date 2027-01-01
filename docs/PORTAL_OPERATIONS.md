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

Open a full-day roster while online. Keep that tab open during an interruption. A single draft of marks and student IDs is kept in session storage for up to eight hours. Names and remarks are excluded. A new draft replaces the previous one. Sign out on shared devices. Restore requires the same account, session, date, section and roster. Reconnect, review and submit manually. Only the server confirmation locks the day.

## Release checks

Before deployment verify that the target database supports the declared indexes and has no duplicate active transaction or gateway IDs. Use the existing role and attendance tests against a disposable local replica set. Check Firebase rules for profile image upload paths. No migration, credential change or deployment is performed by these notes.
