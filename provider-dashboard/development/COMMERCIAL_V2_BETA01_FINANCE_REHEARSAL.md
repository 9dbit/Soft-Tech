# Beta 01 finance rehearsal (Development only)

This checkpoint is a separate, nonpayable exercise over saved synthetic
reconciliation results. It never uses external receipts, real funds,
operator purchase revenue, payment gateways, bank details or tax assessment.
It does not enable /api/commercial-v2/invoices or modify protected Core.

Owner saves one sample draft per fully matched run with a historical approved
gross/net policy. The run is allocated once even if the rehearsal is voided.
The original calculated snapshot is retained. Owner submits; Approver
rehearses approval. Owner may record simulated partial payment; Approver may
record a simulated credit against the remaining sample amount. The lifecycle
is derived from append-only event history; no rewrite of original amounts.
No money moves. Role switching is not independent-person approval or MFA.

All amounts are canonical integer strings in invoice minor units. Reject
over-recording, missing evidence, unsupported billing basis and nonpositive
draft totals. Stable request IDs deduplicate exact retries and reject altered
payloads. All reads/writes remain scoped to the current browser workspace.
CSV includes an explicit nonpayable column. There is no payable PDF or invoice.
This is not a durable real-world accounts receivable or accounting ledger.
Existing isolated SQLite session persistence/expiry/reset apply; no migration.
Production, WeTube, native game deployments and real commercial activation
are unchanged.

Endpoints (Development cookie; existing CSRF protection on writes):
GET/POST /api/commercial-v2/finance-rehearsals
GET /api/commercial-v2/finance-rehearsals/{id}
POST /api/commercial-v2/finance-rehearsals/{id}/events
GET /api/commercial-v2/finance-rehearsals/{id}/detail.csv

Create payload: run_id, request_id. Event payload: action, request_id;
amount_minor is required only for record_sample_payment and
record_sample_credit. Actions: submit, approve, void,
record_sample_payment, record_sample_credit.
