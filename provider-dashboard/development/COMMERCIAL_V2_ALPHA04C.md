# Alpha 04c: protected local reference integration

Executable loopback-only qualification, not a hosted operator API. Existing
local test gates remain mandatory. A third explicit test flag requires an
exact 127.0.0.1 reference-wallet URL and matching allowlist, with no Railway
variables. Only internal VCOIN HMAC-v2 reference operators are eligible.

Reference wallet uses its own SQLite database and independent access journal.
Its existing HMAC v2 callback transport handles nonredeemable test receipts.
The evidence adapter reads reference wallet receipts and ledger directly,
resolves payload hashes against independently observed test accesses, checks
the balance chain, and signs a bounded complete fixture. It does not query
the provider database. One closed fixture interval is supported; ambiguous
metadata and truncated or out-of-period scope are rejected.

The isolated HTTP listener uses existing Core durable HMAC v2 authentication,
nonce protection, and explicit test-only evidence:write / evidence:read scopes.
Normal Core and hosted development servers do not expose these routes.
Provider reconciliation compares signed rows with local sessions, rounds,
ledger and wallet-operation acknowledgements. No real funds or invoice.
Test-only setup grants scopes; no onboarding credential changes.

QA exports signed statements/reports, public test keys and reference balance
reconciliation. Keys are ephemeral. No private keys, launch tokens or wallet
credentials are exported. Hosted protected staging, external operator
acceptance, worker activation, production signing keys, and backup/restore
qualification remain pending. Do not deploy the loopback test gateway.
