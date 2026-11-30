# Alpha 04b: protected evidence rehearsal, local only

This adds an opt-in protected Core rehearsal (CORE_V2_EVIDENCE_TEST_ONLY=true,
requires the existing explicit local sandbox identity test). It is forbidden
on Railway and in preproduction/production. Only internal VCOIN synthetic
operators participate. No HTTP endpoint, live wallet, operator credentials,
actual player evidence, commercial tariff or invoice is enabled.

Separate Ed25519 test public keys are pinned per operator and role. Operator
statement signatures bind version, sandbox, deployment, operator, game,
complete closed time window, nonce, issuance time, and rows. Exact replays
are idempotent; new overlapping windows and nonce reuse are rejected.
Transport HMAC v2 remains unchanged. The statement is not compatible with the
Genesis evidence endpoint without a separately qualified adapter.

Provider-side comparison reads existing local session access journal and round
records plus immutable debit/credit/reversal journal; does not initiate game
actions or wallet operations. Usage rows and check history are append-only.
At launch, each enrolled test session pins an immutable test policy and existing
display currency snapshot. Supports operator default and game override;
gross/net round or fixed access model only, with hypothetical TESTFEE values.
Purchase revenue requires a distinct independently verified source and is NOT
implemented. Net below zero, late settlement, missing snapshots, incomplete
coverage, pending evidence, mismatches and open disputes fail closed for
candidate fees. Matched rows are audit records, not billable usage. Unique
(operator, event kind, transaction reference) prevents duplicate journal rows.

Dispute events and hourly scheduler ticks are persisted; caller must invoke
the tick (no deployed cron/worker). Signed report exports use separate
provider report test keys; no private key is stored. Test key revocation
blocks new statements, retains historical signature verification. No live
staff approval, production signing key provisioning, or independent operator
qualification is claimed. Corrections/overlapping statements, credit notes,
external wallet receipts and full source adapters remain future work.

The CI suite can export an actual signed JSON test fixture and its signed
reconciliation report with public test keys when XDPLAY_QA_EXPORT=1. The
artifact is useful for independently reproducing signature verification, but
does not prove real operator identity or external wallet evidence. No private
keys or launch credentials are exported. The hosted Development dashboard
explicitly displays that protected ingestion is local-test-only.
