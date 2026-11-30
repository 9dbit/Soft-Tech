# XDPLAY V2 sample-only integration handoff (draft, 2026-11-30)

This is a design/contract boundary, NOT an active operator API or approved
commercial agreement. The public XDPLAY Development preview accepts only
synthetic values and cannot receive operator credentials, real player IDs,
wallet receipts, signed statements, purchase records, or issue invoices.
No changes are required in WeTube for this preview.

## Future protected contract

- Reuse the existing HMAC v2 signed server-to-server launch and wallet protocol;
  environment, audience, timestamp and nonce are mandatory for a new operator.
- Operator is authoritative for wallet and player authentication; XDPLAY receives
  an opaque stable operator-scoped player reference, not contact/device identifiers.
  Preserve legacy currency-dependent player keys and link them via an additive
  identity map after review. The preview does not implement that migration.
- Currency configuration independently identifies transaction, display,
  reference and invoice currency and precision. Rates are ratios of destination
  minor units per transaction minor unit; use canonical decimal strings, never
  binary floating point. Store snapshots on accepted evidence in protected core.
- A display change must not mutate wallet or original transaction units.
- Unknown wallet outcomes require verified status before retry; no demo fallback.
- Evidence remains in protected service. Genesis signed evidence supplies
  reconciled settled round counts only; it is not a source for purchase revenue.
- Commercial calculation must accept only qualified, reconciled evidence with
  approved versioned policies; one policy per event, no duplicate charges.
- Production remains locked pending legal, compliance, security and human
  release approval. This draft does not authorize paid or redeemable play.

## Preview API (not the operator integration API)

Development cookie and CSRF required. GET /api/commercial-v2/currencies lists
the current workspace's synthetic append-only currency versions. POST to that
route requires operators:write. POST /api/commercial-v2/simulate returns
hypothetical fees only. Fee bps is 0..10000; amounts are canonical nonnegative
integer strings. Currency version is pinned for the calculation. Return amounts
greater than gross are rejected and require separate future adjustment policy.
Purchase inputs are hypothetical invoice minor units, not verified purchases.
Fixed access count is hypothetical and not a metered event. No invoice endpoint.
Preview configurations expire with the development session.
