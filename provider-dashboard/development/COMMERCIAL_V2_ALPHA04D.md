# Alpha 04d: protected local operational qualification

Adds local-only scoped HMAC v2 evidence credential issuance, same-scope
rotation and revocation. Uses existing encrypted credential storage and audit.
Existing launch and wallet credentials are not overwritten. No hosted
provisioning endpoint or production credentials are enabled.

An actual timer-driven worker polls an explicit bounded list of synthetic
reference operators. The existing database-backed hourly claim and check
are committed together; replay, restart and repeated polls deduplicate.
Errors are surfaced as sanitized status. There is no claim of hosted worker,
distributed scheduling, historical missed-slot catchup or availability SLA.

The recovery rehearsal uses the existing STBK02 encrypted SQLite backup/restore
format. It archives independent provider and reference databases while open,
closes the test servers, removes only temporary working databases, restores
both to fresh paths and starts the services again. It verifies table equality,
integrity, foreign keys, signed-statement replay, credential authentication,
wallet reconciliation and scheduler continuity. CI publishes only a sanitized
JSON proof, never the database archives, secrets or private signing keys.
The elapsed time is local fixture recovery, not production RTO. This is not an
offsite R2 disaster drill, production release, or admission of paid play.

Hosted protected staging remains pending: a separately reviewed isolation
design, distinct service identities, volumes, TLS and credential storage,
operator source qualification, legal/compliance approval and human release
controls are required. Do not relax the existing local-only test gates.
