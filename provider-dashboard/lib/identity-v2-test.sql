-- Additive protected identity rehearsal schema. Only loaded in an explicitly
-- local, synthetic Core test database. Existing legacy player/ledger IDs remain.
CREATE TABLE IF NOT EXISTS v2_test_identities(
 id TEXT PRIMARY KEY, operator_id TEXT NOT NULL REFERENCES operators(id),
 fingerprint TEXT NOT NULL UNIQUE, environment TEXT NOT NULL CHECK(environment='sandbox'),
 first_seen_at INTEGER NOT NULL, UNIQUE(operator_id,id)
);
CREATE TABLE IF NOT EXISTS v2_test_identity_aliases(
 legacy_player_id TEXT PRIMARY KEY REFERENCES players(id),
 operator_id TEXT NOT NULL, identity_id TEXT NOT NULL,
 FOREIGN KEY(operator_id,identity_id) REFERENCES v2_test_identities(operator_id,id)
);
CREATE INDEX IF NOT EXISTS v2_test_alias_identity ON v2_test_identity_aliases(operator_id,identity_id);
CREATE TRIGGER IF NOT EXISTS v2_test_alias_scope BEFORE INSERT ON v2_test_identity_aliases
 WHEN NOT EXISTS(SELECT 1 FROM players p WHERE p.id=NEW.legacy_player_id AND p.operator_id=NEW.operator_id)
 BEGIN SELECT RAISE(ABORT,'v2 alias scope mismatch'); END;
CREATE TABLE IF NOT EXISTS v2_test_currency_versions(
 operator_id TEXT NOT NULL REFERENCES operators(id), version INTEGER NOT NULL CHECK(version>0),
 config_json TEXT NOT NULL, effective_at INTEGER NOT NULL, PRIMARY KEY(operator_id,version)
);
CREATE TABLE IF NOT EXISTS v2_test_session_snapshots(
 session_id TEXT PRIMARY KEY REFERENCES sessions(id), operator_id TEXT NOT NULL,
 identity_id TEXT NOT NULL, currency_version INTEGER NOT NULL,
 FOREIGN KEY(operator_id,identity_id) REFERENCES v2_test_identities(operator_id,id),
 FOREIGN KEY(operator_id,currency_version) REFERENCES v2_test_currency_versions(operator_id,version)
);
CREATE TRIGGER IF NOT EXISTS v2_test_session_scope BEFORE INSERT ON v2_test_session_snapshots
 WHEN NOT EXISTS(SELECT 1 FROM sessions s JOIN v2_test_identity_aliases a
 ON a.legacy_player_id=s.player_id AND a.operator_id=s.operator_id
 WHERE s.id=NEW.session_id AND s.operator_id=NEW.operator_id AND a.identity_id=NEW.identity_id)
 BEGIN SELECT RAISE(ABORT,'v2 session scope mismatch'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_identities_immutable_update BEFORE UPDATE ON v2_test_identities BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_identities_immutable_delete BEFORE DELETE ON v2_test_identities BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_identity_aliases_immutable_update BEFORE UPDATE ON v2_test_identity_aliases BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_identity_aliases_immutable_delete BEFORE DELETE ON v2_test_identity_aliases BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_currency_versions_immutable_update BEFORE UPDATE ON v2_test_currency_versions BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_currency_versions_immutable_delete BEFORE DELETE ON v2_test_currency_versions BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_session_snapshots_immutable_update BEFORE UPDATE ON v2_test_session_snapshots BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_session_snapshots_immutable_delete BEFORE DELETE ON v2_test_session_snapshots BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;

-- Access evidence only: one row per successfully redeemed synthetic session.
-- It is not a billable round, a wallet transaction, or commercial usage.
CREATE TABLE IF NOT EXISTS v2_test_access_evidence(
 session_id TEXT PRIMARY KEY REFERENCES v2_test_session_snapshots(session_id),
 usage_id TEXT NOT NULL UNIQUE,
 operator_id TEXT NOT NULL,
 identity_id TEXT NOT NULL,
 game_id TEXT NOT NULL REFERENCES games(id),
 currency_version INTEGER NOT NULL,
 redeemed_at INTEGER NOT NULL,
 FOREIGN KEY(operator_id,identity_id) REFERENCES v2_test_identities(operator_id,id),
 FOREIGN KEY(operator_id,currency_version) REFERENCES v2_test_currency_versions(operator_id,version)
);
CREATE TRIGGER IF NOT EXISTS v2_test_access_scope BEFORE INSERT ON v2_test_access_evidence
 WHEN NOT EXISTS(SELECT 1 FROM v2_test_session_snapshots v JOIN sessions s ON s.id=v.session_id
 WHERE v.session_id=NEW.session_id AND v.operator_id=NEW.operator_id AND v.identity_id=NEW.identity_id
 AND v.currency_version=NEW.currency_version AND s.game_id=NEW.game_id AND s.status='active'
 AND s.redeem_request IS NOT NULL)
 BEGIN SELECT RAISE(ABORT,'v2 access scope mismatch'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_access_immutable_update BEFORE UPDATE ON v2_test_access_evidence
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_access_immutable_delete BEFORE DELETE ON v2_test_access_evidence
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;

-- Append-only audit of the existing synthetic access journal; no financial record.
CREATE TABLE IF NOT EXISTS v2_test_access_checks(
 id TEXT PRIMARY KEY,operator_id TEXT NOT NULL REFERENCES operators(id),checked_at INTEGER NOT NULL,result_json TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS v2_test_access_checks_immutable_update BEFORE UPDATE ON v2_test_access_checks
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_access_checks_immutable_delete BEFORE DELETE ON v2_test_access_checks
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
