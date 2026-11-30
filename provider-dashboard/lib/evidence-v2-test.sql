-- All tables are local synthetic rehearsal only; not a wallet or billable ledger.
CREATE TABLE IF NOT EXISTS v2_test_evidence_keys(
 key_id TEXT PRIMARY KEY,operator_id TEXT NOT NULL REFERENCES operators(id),
 role TEXT NOT NULL CHECK(role IN('operator','provider_report')),public_pem TEXT NOT NULL,
 registered_at INTEGER NOT NULL, UNIQUE(operator_id,key_id,role)
);
CREATE TABLE IF NOT EXISTS v2_test_evidence_key_revocations(
 key_id TEXT PRIMARY KEY REFERENCES v2_test_evidence_keys(key_id),revoked_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v2_test_commercial_policies(
 id TEXT PRIMARY KEY,operator_id TEXT NOT NULL REFERENCES operators(id),game_scope TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),effective_at INTEGER NOT NULL,config_json TEXT NOT NULL,
 UNIQUE(operator_id,game_scope,version),UNIQUE(operator_id,id)
);
CREATE TABLE IF NOT EXISTS v2_test_commercial_session_policy(
 session_id TEXT PRIMARY KEY REFERENCES v2_test_session_snapshots(session_id),
 operator_id TEXT NOT NULL,policy_id TEXT NOT NULL,
 FOREIGN KEY(operator_id,policy_id) REFERENCES v2_test_commercial_policies(operator_id,id)
);
CREATE TRIGGER IF NOT EXISTS v2_test_commercial_session_scope BEFORE INSERT ON v2_test_commercial_session_policy
 WHEN NOT EXISTS(SELECT 1 FROM v2_test_session_snapshots v JOIN sessions s ON s.id=v.session_id
 JOIN v2_test_commercial_policies p ON p.id=NEW.policy_id
 WHERE v.session_id=NEW.session_id AND v.operator_id=NEW.operator_id AND p.operator_id=NEW.operator_id
 AND (p.game_scope='*' OR p.game_scope=s.game_id) AND p.effective_at<=s.created_at)
 BEGIN SELECT RAISE(ABORT,'v2 commercial scope mismatch'); END;
CREATE TABLE IF NOT EXISTS v2_test_signed_statements(
 id TEXT PRIMARY KEY,operator_id TEXT NOT NULL REFERENCES operators(id),game_id TEXT NOT NULL REFERENCES games(id),
 key_id TEXT NOT NULL REFERENCES v2_test_evidence_keys(key_id),nonce TEXT NOT NULL,
 period_start INTEGER NOT NULL,period_end INTEGER NOT NULL CHECK(period_end>period_start),
 payload_json TEXT NOT NULL,signature TEXT NOT NULL,received_at INTEGER NOT NULL,
 UNIQUE(key_id,nonce),UNIQUE(operator_id,game_id,period_start,period_end)
);
CREATE INDEX IF NOT EXISTS v2_test_statement_scope ON v2_test_signed_statements(operator_id,game_id,period_start,period_end);
CREATE TABLE IF NOT EXISTS v2_test_usage_journal(
 usage_id TEXT PRIMARY KEY,operator_id TEXT NOT NULL REFERENCES operators(id),game_id TEXT NOT NULL REFERENCES games(id),
 session_id TEXT NOT NULL REFERENCES v2_test_session_snapshots(session_id),
 event_kind TEXT NOT NULL CHECK(event_kind IN('access','round')),transaction_ref TEXT NOT NULL,
 currency_version INTEGER NOT NULL,policy_id TEXT NOT NULL,record_json TEXT NOT NULL,
 created_at INTEGER NOT NULL,UNIQUE(operator_id,event_kind,transaction_ref),
 FOREIGN KEY(operator_id,currency_version) REFERENCES v2_test_currency_versions(operator_id,version),
 FOREIGN KEY(operator_id,policy_id) REFERENCES v2_test_commercial_policies(operator_id,id)
);
CREATE TRIGGER IF NOT EXISTS v2_test_usage_scope BEFORE INSERT ON v2_test_usage_journal
 WHEN NOT EXISTS(SELECT 1 FROM v2_test_session_snapshots v JOIN sessions s ON s.id=v.session_id
 JOIN v2_test_commercial_session_policy p ON p.session_id=v.session_id
 WHERE v.session_id=NEW.session_id AND v.operator_id=NEW.operator_id AND s.game_id=NEW.game_id
 AND v.currency_version=NEW.currency_version AND p.policy_id=NEW.policy_id)
 BEGIN SELECT RAISE(ABORT,'v2 usage scope mismatch'); END;
CREATE TABLE IF NOT EXISTS v2_test_evidence_checks(
 id TEXT PRIMARY KEY,statement_id TEXT NOT NULL REFERENCES v2_test_signed_statements(id),
 operator_id TEXT NOT NULL REFERENCES operators(id),checked_at INTEGER NOT NULL,result_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS v2_test_dispute_events(
 id TEXT PRIMARY KEY,dispute_id TEXT NOT NULL,statement_id TEXT NOT NULL REFERENCES v2_test_signed_statements(id),
 operator_id TEXT NOT NULL REFERENCES operators(id),event TEXT NOT NULL CHECK(event IN('opened','resolved')),
 reason_code TEXT NOT NULL,actor TEXT NOT NULL,created_at INTEGER NOT NULL,UNIQUE(dispute_id,event)
);
CREATE TABLE IF NOT EXISTS v2_test_schedule_runs(
 statement_id TEXT NOT NULL REFERENCES v2_test_signed_statements(id),slot INTEGER NOT NULL,
 check_id TEXT NOT NULL REFERENCES v2_test_evidence_checks(id),PRIMARY KEY(statement_id,slot)
);
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_keys_immutable_update BEFORE UPDATE ON v2_test_evidence_keys BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_keys_immutable_delete BEFORE DELETE ON v2_test_evidence_keys BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_key_revocations_immutable_update BEFORE UPDATE ON v2_test_evidence_key_revocations BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_key_revocations_immutable_delete BEFORE DELETE ON v2_test_evidence_key_revocations BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_commercial_policies_immutable_update BEFORE UPDATE ON v2_test_commercial_policies BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_commercial_policies_immutable_delete BEFORE DELETE ON v2_test_commercial_policies BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_commercial_session_policy_immutable_update BEFORE UPDATE ON v2_test_commercial_session_policy BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_commercial_session_policy_immutable_delete BEFORE DELETE ON v2_test_commercial_session_policy BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_signed_statements_immutable_update BEFORE UPDATE ON v2_test_signed_statements BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_signed_statements_immutable_delete BEFORE DELETE ON v2_test_signed_statements BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_usage_journal_immutable_update BEFORE UPDATE ON v2_test_usage_journal BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_usage_journal_immutable_delete BEFORE DELETE ON v2_test_usage_journal BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_checks_immutable_update BEFORE UPDATE ON v2_test_evidence_checks BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_checks_immutable_delete BEFORE DELETE ON v2_test_evidence_checks BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_dispute_events_immutable_update BEFORE UPDATE ON v2_test_dispute_events BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_dispute_events_immutable_delete BEFORE DELETE ON v2_test_dispute_events BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_schedule_runs_immutable_update BEFORE UPDATE ON v2_test_schedule_runs BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_schedule_runs_immutable_delete BEFORE DELETE ON v2_test_schedule_runs BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;

-- Reject REPLACE even when recursive SQLite triggers are disabled.
CREATE TRIGGER IF NOT EXISTS v2_test_usage_no_replace BEFORE INSERT ON v2_test_usage_journal
 WHEN EXISTS(SELECT 1 FROM v2_test_usage_journal WHERE usage_id=NEW.usage_id OR (operator_id=NEW.operator_id AND event_kind=NEW.event_kind AND transaction_ref=NEW.transaction_ref))
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_statement_no_replace BEFORE INSERT ON v2_test_signed_statements
 WHEN EXISTS(SELECT 1 FROM v2_test_signed_statements WHERE id=NEW.id OR (key_id=NEW.key_id AND nonce=NEW.nonce) OR (operator_id=NEW.operator_id AND game_id=NEW.game_id AND period_start<NEW.period_end AND period_end>NEW.period_start))
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_policy_no_replace BEFORE INSERT ON v2_test_commercial_policies
 WHEN EXISTS(SELECT 1 FROM v2_test_commercial_policies WHERE id=NEW.id OR (operator_id=NEW.operator_id AND game_scope=NEW.game_scope AND version=NEW.version))
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_check_no_replace BEFORE INSERT ON v2_test_evidence_checks
 WHEN EXISTS(SELECT 1 FROM v2_test_evidence_checks WHERE id=NEW.id)
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;

CREATE TABLE IF NOT EXISTS v2_test_evidence_transport_keys(
 key_id TEXT PRIMARY KEY REFERENCES api_keys(id),
 operator_id TEXT NOT NULL REFERENCES operators(id),created_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_transport_key_scope BEFORE INSERT ON v2_test_evidence_transport_keys
 WHEN NOT EXISTS(SELECT 1 FROM api_keys k WHERE k.id=NEW.key_id AND k.operator_id=NEW.operator_id)
 BEGIN SELECT RAISE(ABORT,'v2 evidence key scope mismatch'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_transport_key_no_replace BEFORE INSERT ON v2_test_evidence_transport_keys
 WHEN EXISTS(SELECT 1 FROM v2_test_evidence_transport_keys WHERE key_id=NEW.key_id)
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_transport_key_no_update BEFORE UPDATE ON v2_test_evidence_transport_keys
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS v2_test_evidence_transport_key_no_delete BEFORE DELETE ON v2_test_evidence_transport_keys
 BEGIN SELECT RAISE(ABORT,'v2 records are immutable'); END;
