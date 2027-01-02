# Activity and IP controls audit

Scope covers the super admin screen at /admin/activity, event collection, summary aggregation and API block rules. No production addresses were tested or changed.

|Question|Where to look|Interpretation|
|---|---|---|
|Is the portal recording activity?|Tracking status and What is tracked?|Both browser and server flags and retention readiness are checked. Enabled means configured. It does not certify every event was delivered.|
|Who opened a page?|Recent activity|Latest 500 events within seven days. Role and device are recorded at event time. IP and device labels cannot identify a person on their own.|
|Did a save succeed?|Audit logs|A click is a category of interaction. Check the corresponding recorded change or the saved record for confirmation.|
|Who is online?|Login access|Accounts shows up to 100 recent account and role groups. It combines visitors and shows the current student class. These are historical records.|
|Which addresses are restricted?|IP controls|Active rules persist until removed. The separate recent addresses list covers up to 100 addresses. Counts exclude denied requests.|
|Why is an entry missing?|Refresh, filter and timestamp indicators|Times are Indian Standard Time. Filters apply only to loaded rows including the selected page of blocks. Tracking covers allowlisted pages only.|

## Findings and changes

- The previous block list stopped at 200. The summary now returns the full active count and bounded pages, and checks recent addresses against the full rule set. A regression fixture covers 201 blocks.
- The previous UI treated any fulfilled block response as a success. The updated screen requires an explicit success response. It refreshes after an uncertain change without repeating the write. Compare the active rule with the intended result before retrying.
- Stale data is marked after service failures and changes are paused. A denied summary clears the table. Overlapping refreshes are cancelled. The visible page refreshes every 15 seconds.
- Narrow screens use labeled card rows. The dashboard separates activity totals, blocked addresses, account groups and click categories. Names are rendered as text.
- Manual blocking and removal require confirmation. The server checks the caller's normalized IP to prevent self-blocking. Shared school networks can place multiple users behind one address. The existing API guard exempts health checks and does not block static website delivery.
- Existing collection flags, role checks, retention period, IP normalization and enforcement middleware are unchanged. No new request logging or denial counters were introduced.

## Operational checks

Before taking action, verify the address, time, account and audit records. Confirm the host's proxy configuration separately on staging. The portal uses the API's client IP, which may be shared or change over time. Other API processes can retain cached block decisions for up to five seconds. Verify activity delivery and proxy behavior on the actual host before relying on the list for incident handling.
