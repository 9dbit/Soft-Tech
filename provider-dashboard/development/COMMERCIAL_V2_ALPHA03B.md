# Alpha 03b: access evidence and synthetic policy hierarchy

Local protected Core rehearsal only: one immutable access record per successful
synthetic session redemption, using the existing transaction and pinned
identity/currency snapshot. Failed, revoked, and unredeemed launches do not
produce an access record. Retrying the same redemption returns the same usage ID.
No wallet transaction, actual game usage, commercial eligibility or invoice.

Development workspace: versioned synthetic policy drafts, append-only simulated
approval records, effective time and priority game override > operator default >
global default. The simulator selects a single approved policy version and
records its version in the response. Approval is a role-switch demonstration,
not independent-person finance approval. No protected Core policy activation,
minimum/maximum fees, tax, discounts, evidence reconciliation or commercial
billing. Production remains locked. Policy effective times may be scheduled by
the API; the UI uses the server clock at draft creation. No native game changes.
