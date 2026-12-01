-- Additive authenticated operator sandbox metadata. Existing wallet, player
-- and ledger records retain their original identities and transaction units.
CREATE INDEX IF NOT EXISTS operator_v2_usage_period ON rounds(operator_id,status,finished_at,id);
CREATE TABLE IF NOT EXISTS operator_v2_identities(
 id TEXT PRIMARY KEY, operator_id TEXT NOT NULL REFERENCES operators(id),
 player_ref TEXT NOT NULL, fingerprint TEXT NOT NULL UNIQUE, environment TEXT NOT NULL CHECK(environment='sandbox'),
 first_seen_at INTEGER NOT NULL, UNIQUE(operator_id,id), UNIQUE(operator_id,player_ref)
);
CREATE TABLE IF NOT EXISTS operator_v2_identity_aliases(
 legacy_player_id TEXT PRIMARY KEY REFERENCES players(id),
 operator_id TEXT NOT NULL, identity_id TEXT NOT NULL,
 FOREIGN KEY(operator_id,identity_id) REFERENCES operator_v2_identities(operator_id,id)
);
CREATE INDEX IF NOT EXISTS operator_v2_alias_identity ON operator_v2_identity_aliases(operator_id,identity_id);
CREATE TRIGGER IF NOT EXISTS operator_v2_alias_scope BEFORE INSERT ON operator_v2_identity_aliases
 WHEN NOT EXISTS(SELECT 1 FROM players p WHERE p.id=NEW.legacy_player_id AND p.operator_id=NEW.operator_id)
 BEGIN SELECT RAISE(ABORT,'operator V2 alias scope mismatch'); END;
CREATE TABLE IF NOT EXISTS operator_v2_currency_versions(
 operator_id TEXT NOT NULL REFERENCES operators(id), version INTEGER NOT NULL CHECK(version>0),
 config_json TEXT NOT NULL, effective_at INTEGER NOT NULL, created_by TEXT NOT NULL, PRIMARY KEY(operator_id,version)
);
CREATE TABLE IF NOT EXISTS operator_v2_session_snapshots(
 session_id TEXT PRIMARY KEY REFERENCES sessions(id), operator_id TEXT NOT NULL,
 identity_id TEXT NOT NULL, currency_version INTEGER NOT NULL,
 FOREIGN KEY(operator_id,identity_id) REFERENCES operator_v2_identities(operator_id,id),
 FOREIGN KEY(operator_id,currency_version) REFERENCES operator_v2_currency_versions(operator_id,version)
);
CREATE TRIGGER IF NOT EXISTS operator_v2_session_scope BEFORE INSERT ON operator_v2_session_snapshots
 WHEN NOT EXISTS(SELECT 1 FROM sessions s JOIN operator_v2_identity_aliases a
 ON a.legacy_player_id=s.player_id AND a.operator_id=s.operator_id
 WHERE s.id=NEW.session_id AND s.operator_id=NEW.operator_id AND a.identity_id=NEW.identity_id)
 BEGIN SELECT RAISE(ABORT,'operator V2 session scope mismatch'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_identities_immutable_update BEFORE UPDATE ON operator_v2_identities BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_identities_immutable_delete BEFORE DELETE ON operator_v2_identities BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_identity_aliases_immutable_update BEFORE UPDATE ON operator_v2_identity_aliases BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_identity_aliases_immutable_delete BEFORE DELETE ON operator_v2_identity_aliases BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_currency_versions_immutable_update BEFORE UPDATE ON operator_v2_currency_versions BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_currency_versions_immutable_delete BEFORE DELETE ON operator_v2_currency_versions BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_session_snapshots_immutable_update BEFORE UPDATE ON operator_v2_session_snapshots BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS operator_v2_session_snapshots_immutable_delete BEFORE DELETE ON operator_v2_session_snapshots BEGIN SELECT RAISE(ABORT,'operator V2 records are immutable'); END;

