# Alpha 04e: encrypted object-storage recovery transport qualification

This checkpoint extends the existing local reference rehearsal to real HTTPS
transport against a disk-backed S3-compatible fixture. It uses ephemeral
loopback certificates and role-specific test credentials. The client pins the
fixture certificate; untrusted TLS and cross-role credentials fail. The
fixture rechecks signed request metadata using the existing SigV4 signer;
this is a regression test, not independent AWS/R2 SigV4 certification.

Both existing STBK02 encrypted snapshots are uploaded through the existing
streaming file API, checked for encrypted format and verified SHA-256.
Local archive copies are removed, both archives are downloaded again,
and the independent fixture databases are restored to fresh paths using the
existing restore flow. Database integrity, provider identity, statement
history, replay protection and operator reconciliation are verified.

Only sanitized evidence JSON is exported. No test private keys, storage
credentials, archive bytes or actual operator data are published. No runtime
wallet or production admission changes. No cloud services are contacted.

## Hosted qualification boundary
The current hosted Development dashboard is a passwordless sample workspace.
Do not attach protected evidence credentials or real operator records to it.
A separately authorized staging project must have distinct service identities,
volumes and trust keys, private ingress or authenticated TLS, dedicated
least-privilege backup object prefixes/credentials and a reviewed data
retention policy. The local-only reference gateway must not be exposed or
enabled by removing its guards. Actual Cloudflare R2 upload/restore and
Railway volume-loss recovery are separate pending qualifications; no hosted
staging readiness is implied by this test.
