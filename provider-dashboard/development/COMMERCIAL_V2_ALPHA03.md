# V2 Alpha 03 protected identity and display SDK checkpoint

This commit moves exact conversion/formatting into a shared, side-effect-free
SDK. The development server reuses it. Native games are not yet connected.

An additive protected Core identity rehearsal is gated by
CORE_V2_IDENTITY_TEST_ONLY=true, NODE_ENV=test, CORE_ENVIRONMENT=sandbox and
absence of Railway variables. It is deliberately unavailable in deployed
production/preproduction/development services. Only internal VCOIN sandbox
operators with an op_v2test_ prefix and HMAC v2 configuration participate.
Player references must be synthetic TEST-P plus six digits.

The test migration adds four immutable identity/alias/config/session tables.
Existing legacy player IDs and ledger rows are not rewritten. New launches
pin a display version and map legacy currency aliases within the operator
scope. Historical sessions without snapshots are not backfilled. Existing
launch and redeem response fields are retained. The opt-in test extension
returns stable identity and display configuration, not authorization to
charge a user. The SDK checks currency consistency, not authentication.

No real wallet, paid or redeemable gameplay, commercial invoice, evidence
import, production gate change, or live data migration. Production needs
a qualified, independently reviewed protected identity rollout and retention
policy. No WeTube or native game repository changes in this checkpoint.
