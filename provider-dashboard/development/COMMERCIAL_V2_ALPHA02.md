# Alpha 02: operator metadata, identity rehearsal and display

Scope: isolated development workspace only; nonredeemable synthetic values.
Company data must be explicitly synthetic, domains must be .invalid, and player
references must match TEST-P followed by six digits. No credentials, actual
wallets, actual usage or live operator contract activation. Limits are metadata,
not session enforcement. No native game changes or protected core migration.

- Append-only profile revisions and optimistic version checking.
- Stable pseudonymous identity independent of currency in one workspace.
- Legacy alias rehearsal reproduces the old currency-dependent key on synthetic
  records, without rewriting any historical key.
- Exact display formatting with pinned currency snapshot; original units retained.
- Existing SQLite session store persists configurations and identities over restart
  until the workspace expires or is reset. Cross-browser and cross-device identity
  is intentionally unqualified; production needs a protected tenant identity store.
- Feature-disabled bootstrap no longer exposes internal V2 arrays.
- Existing production locks, staff authentication and wallet pathways untouched.
