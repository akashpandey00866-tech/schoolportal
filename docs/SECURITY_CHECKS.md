# Automated security checks

The GitHub Actions security workflow runs CodeQL static analysis, audits the
backend and frontend dependency lockfiles for high or critical advisories,
and runs the existing backend API and security test suite. It runs for pull
requests, pushes to `main`, and manual dispatch. CodeQL availability for private
repositories depends on the repository's GitHub security settings and license.
An isolated MongoDB service runs the MongoDB-dependent integration suites
sequentially against disposable test databases. The workflow also builds the
frontend and runs its attendance, PDF and browser tests.

Check workflow results and Code Scanning alerts in GitHub after pushing. An
audit failure means an advisory requires review; it does not automatically
change dependencies. The API tests use their own test configuration. Review
any failures before relying on the workflow as a release gate.

These checks do not configure a WAF, firewall, IDS/IPS, EDR, cloud IAM, offsite
backups, or a deployed-site DAST scanner. Those require infrastructure access
or a separately selected and authorized staging target.
See [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) for the release handoff.

## Security event warnings

The existing audit log records `SUSPICIOUS_ACTIVITY` when five failed logins,
denied role checks, reset cooldowns, or failed OTP checks of the same kind come
from one IP within ten minutes. These are warnings for review, not proof of an
attack. Counters are bounded and kept in each application process: they reset
on restart and do not aggregate across instances. The underlying events and
warnings use the existing audit storage. Correct proxy configuration is needed
for reliable client IP addresses. Firebase-side failures that never reach this
API are not included. This does not send email or automatically block an IP.

## Encrypted MongoDB backup

Install MongoDB Database Tools and make `mongodump` available on PATH. Prepare
a MongoDB Database Tools configuration file containing the connection URI and
credentials, restricting access to the operating system account running the
backup. Set `MONGODUMP_CONFIG` to its path and `BACKUP_PASSPHRASE` to a strong,
unique passphrase of at least 16 characters. Keep the passphrase separate from
the backup and protect the environment and configuration file. From `backend`:

```powershell
node scripts/encrypted-backup.js backup C:\secure-backups\school.archive.enc
node scripts/encrypted-backup.js verify C:\secure-backups\school.archive.enc
node scripts/encrypted-backup.js decrypt C:\secure-backups\school.archive.enc C:\secure-backups\restore.archive.gz
```

Use a new output filename for each run; existing files are never overwritten.
The output directory must already exist and have appropriate operating-system
permissions (on Windows, configure its ACL explicitly). Verification checks
the archive's encryption authentication, not that MongoDB can restore it.
The decrypt command creates a sensitive plaintext MongoDB archive. Protect it,
restore it with `mongorestore --archive=<path> --gzip` only to a separately
configured isolated test database, and securely dispose of the plaintext file
according to your storage policy. Decryption does not run a database restore.
Back up and test restoring to an isolated database before relying on a backup.
This script only captures MongoDB data available to `mongodump`; Firebase and
uploaded files need separate backups. It does not schedule jobs or copy files
offsite. Choose external storage and configure its retention and access controls
before relying on disaster recovery.
