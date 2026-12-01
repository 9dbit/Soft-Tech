# Beta 01 continuation: synthetic analytics and invoice calculation

This feature is a Development-only extension of saved workspace reconciliation
runs. It is not a commercial reporting system, does not expose Core or wallet
credentials, and cannot receive externally supplied evidence. All report data
comes from existing synthetic runs, never from live game sessions.

GET /api/commercial-v2/analytics supports operator_id, game_id, player_id,
status, q, from, to, page, limit. Dates are inclusive UTC calendar days.
Rows represent reconciliation references (including missing or unexpected
receipts), not paid accesses. Only matched completed rows contribute totals.
Group raw integer minor units by currency AND scale; group converted reference
net by reference currency and scale using each run's snapshot and per-event
rounding. Existing runs without player attribution remain unattributed.
Optional player_id on usage-runs must already be resolved in the same workspace
and operator. New runs snapshot the approved policy effective at creation.

GET /api/commercial-v2/analytics.csv exports all filtered rows, not just the
current page. GET /api/commercial-v2/analytics/transactions/{reference} returns
the stored synthetic provider and receipt rows, policy and currency snapshot.
No raw cross-currency sum, recognized revenue, actual active session metric or
external transaction is inferred. All endpoints require an existing sample
workspace session and honor the V2 preview flag. Role switching is only a
rehearsal, not actual MFA or independent-person approval.

GET /api/commercial-v2/invoice-previews/{run_id} is strictly NONPAYABLE and
read-only. It calculates gross/net fee using only a completely matched run and
its historical approved sample policy, exact integer arithmetic and invoice
rate snapshot. Missing/pending/mismatched runs, older runs without policy
snapshots, purchase revenue and fixed access fee models without corresponding
source evidence fail closed. No invoice is issued or stored and no funds move.
Existing demo finance functionality is unchanged. Real invoice issuance,
credit notes, PDF, payment tracking and actual commercial evidence remain
separate unqualified work; production admission remains locked.

No database migration: new fields are additive to the existing per-session
workspace JSON persisted in the existing isolated SQLite store. Existing
session expiry/reset semantics apply. No production, WeTube or native repo
change in this checkpoint.
