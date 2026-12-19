# Sahra — Agency, Host Management & Performance System

This specification is for **Sahra (سهرة)**. Do not use the Migo Live product name in UI, API names, labels, or documentation.

## Delivery principles
- Owner/admin controls approvals, agency terms, commission splits, targets, rewards, suspensions, and payout approval.
- Agencies manage only their own staff and assigned hosts. They cannot credit their own wallet, alter host performance records, edit ledger entries, or recharge another agency.
- Hosts may be assigned to at most one active agency at a time, or operate independently after approval.
- Monetary and coin balances are server-authoritative ledger projections. Every credit/debit and payout uses an idempotency key and immutable audit record.
- Never trust client-submitted broadcast duration, gift value, commission, or payout amount.
- Host live time is derived from authenticated server-side LiveKit session events; overlapping sessions are deduplicated and offline intervals are excluded.
- Performance score is not a sole reason to confiscate earned balances, deny an already-earned payout, or suspend a host. Enforcement requires documented policy, review, and appeal.

## 1. Agencies
### Application and lifecycle
Agency application fields: name, logo, owner, contact details, unique public agency ID, submittedAt, reviewedAt, reviewedBy, and status (pending, active, suspended, rejected). Only owner/admin approval activates an agency.

Owner-configurable commercial terms:
- Approval fee: default USD 500.
- Grace period: default one calendar month from activation.
- Sales target after grace: default 5,000,000 coins per target month.
- Terms are versioned; each agency stores accepted terms version and effective dates. Changing terms must not silently rewrite prior periods.

### Agency wallet and charging
- Owner/admin sells coin inventory to an agency; server credits agency wallet and records the transaction.
- Agency employees may recharge ordinary users only, within role permissions and per-employee limits.
- A recharge atomically debits agency inventory, credits the user's coin wallet, and writes a unique reference and immutable ledger records.
- Agency-to-agency transfers are forbidden.
- Agencies cannot set balances or write ledger entries directly.
- Corrections/refunds are owner/admin-only, require a reason, and create compensating entries; never edit or delete historical ledger rows.
- Each operation uses a unique idempotency key and is safe against retries/double taps.

### Agency dashboard and staff
Show balance, purchased/sold/remaining coins, customers charged, assigned hosts, commission totals, transactions, daily/monthly reports, and target progress.
Agency staff roles: agency manager and recharge employee. Owner assigns permissions and per-employee recharge limits; staff can be disabled and all actions are attributable to an actor.
Monthly snapshots are retained for at least two months. Reports include sales, remaining inventory, customer count, commissions, and target progress.

## 2. Hosts
### Application and approval
Host application includes display name, avatar, public host ID, contact details, requested mode (agency or independent), and requested agency when applicable. Owner/admin approves or rejects and sets work start date and status (pending, active, inactive, suspended).
A host may have only one active agency assignment. Joining, transfer, and removal are approval-controlled and effective-dated. A host can be independent only after owner/admin approval.

### Host profile and dashboard
Show agency/independent status, join date, live hours, active days, hosted rooms, gifts received, earned coins, new followers, average/concurrent listeners, performance score and level, targets, pending/approved earnings, rewards, payouts, and historical reports.
Agency dashboards may see only their own assigned hosts and their performance/earnings summaries. They may submit reward, transfer, or suspension requests but cannot finalize owner-controlled decisions.

## 3. Performance
### Server-derived metrics
Daily/weekly/monthly reports include authenticated live minutes/hours, sessions, average session duration, active days, schedule adherence when a schedule exists; unique visitors, average/peak concurrent listeners, messages, new followers, returning audience, retention and engagement; gift count, unique senders, gift coin value, gift value per live hour, host earnings, agency share, platform share, and bonuses.
Live duration comes from server-verified LiveKit room/session events, not a device timer. Reject or reconcile overlapping intervals for the same host. Gift values are loaded from the server gift catalog and ledger, never from client claims.

### Goals and scoring
Owner-configurable targets per host or cohort: live hours, active days, sessions, gift coins, follower growth, and engagement. Show progress and time remaining.
Score out of 100: work-hour commitment 25; activity consistency 15; audience interaction 20; audience retention 15; follower growth 10; goal completion 15.
Gift value is reported but is not itself the performance score. Bands: Excellent 90–100; Very good 80–89; Good 70–79; Needs improvement 50–69; Low below 50. Missing metrics must be marked unavailable, not fabricated.

### Rewards, earnings and payouts
Owner configures reward rules and effective dates: hours, consistency, gift goals, follower growth, retention, events/contests, and monthly top host. Owner explicitly configures host/agency/platform splits; do not invent default percentages.
Each gift transaction snapshots the applicable split at transaction time. Host payable, agency commission, and platform share are calculated server-side and recorded in separate ledger entries. Distinguish pending from approved earnings. Hosts may request withdrawals; owner/admin reviews and approves/rejects them. Payouts are idempotent and fully auditable.

## 4. Owner control center
Sections: agency applications and active/suspended agencies; agency inventory, charging ledger, staff and limits; host applications, approved hosts, independent hosts, agency hosts; live time, activity, performance score and reports; targets, rewards and leaderboard; earnings, split configuration, withdrawals and payments; warnings, violations, appeals and audit trail.

## 5. Warnings, notifications and appeals
Notifications: low live hours, inactivity, approaching target deadline, goal achieved, reward earned, performance decline, and confirmed policy violations.
Warnings follow first warning, second warning, administrative review, and temporary suspension where justified. Hosts can appeal. Record evidence, policy clause, reviewer, timestamps, outcome, and appeal. Do not deduct earned funds or hold already-earned payouts solely because a score fell.

## 6. Leaderboards and reporting
Daily, weekly, and monthly rankings by live hours, engagement, audience growth, gifts, consistency, and overall score. Reports are available per host and agency with period comparisons.

## 7. Suggested API/domain boundaries
Implement separate domain modules and authorization policies for /api/agencies, /api/hosts, /api/host-performance, /api/host-earnings, and /api/moderation.
All writes must be validated, role-scoped, auditable, and idempotent where they move value. Do not expose these features as operational until backed by persistent database models, owner/agency/host authorization tests, ledger transaction tests, and LiveKit event reconciliation tests.

## 8. Implementation phases
1. Persistent data models, owner-controlled terms, audit log, agency/host applications, role policies.
2. Agency inventory purchase and user recharge ledger with atomic/idempotent transactions.
3. Host assignment lifecycle, host and agency dashboards.
4. LiveKit session accounting and performance metrics.
5. Owner-configurable targets, scoring, rewards, earnings splits and payout workflow.
6. Notifications, leaderboards, warnings/appeals, monthly snapshots and end-to-end tests.

## 9. Current integration constraint
Sahra currently has a generic data API and a user wallet ledger, but those are not sufficient for agency inventory, host earnings, multi-party split accounting, or LiveKit-derived work sessions. Keep agency balances and host earnings out of generic client-writable collections. Build dedicated server routes and transactional ledgers before exposing charging or payouts in the UI.