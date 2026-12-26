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
