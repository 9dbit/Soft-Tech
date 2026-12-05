import {fail, sha, units} from './security.mjs';

const MAX_WINDOW_MS = 31 * 24 * 60 * 60 * 1000;
const MAX_ROUNDS = 10000;
const FEE_BPS = 2000n;
function instant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) fail(422, 'INVALID_USAGE_PERIOD');
  const timestamp = Date.parse(value);
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || new Date(timestamp).toISOString() !== value) fail(422, 'INVALID_USAGE_PERIOD');
  return timestamp;
}

const EVIDENCE_PAGE_SIZE = 100;

export function usageQuery(params) {
  const allowed = ['from', 'to', 'detail', 'offset'];
  for (const key of params.keys()) {
    if (!allowed.includes(key) || params.getAll(key).length !== 1) fail(422, 'INVALID_USAGE_PERIOD');
  }
  const detail = params.get('detail');
  const raw = params.get('offset');
  if ((detail !== null && detail !== 'rounds') ||
      (raw !== null && (detail !== 'rounds' || !/^(0|[1-9][0-9]{0,4})$/.test(raw)))) {
    fail(422, 'INVALID_USAGE_DETAIL');
  }
  return {from: params.get('from'), to: params.get('to'), detail, offset: Number(raw ?? 0)};
}

// Read-only sandbox evidence. No invoice, payment, editable fee policy or ledger
// mutation is created. Monetary summation is exclusively BigInt in this process.
export function operatorUsage(core, op, {from, to, detail = null, offset = 0} = {}) {
  if (!core.operatorV2) fail(409, 'OPERATOR_V2_NOT_ENABLED');
  core.operatorV2.validate(op);
  if ((detail !== null && detail !== 'rounds') || !Number.isSafeInteger(offset) ||
      offset < 0 || offset > MAX_ROUNDS || (detail === null && offset !== 0)) fail(422, 'INVALID_USAGE_DETAIL');
  const start = instant(from), end = instant(to), asOf = core.clock();
  if (!Number.isSafeInteger(asOf) || start >= end || end > asOf || end - start > MAX_WINDOW_MS) fail(422, 'INVALID_USAGE_PERIOD');
  if (core.get("SELECT id FROM rounds WHERE operator_id=? AND status='settled' AND finished_at IS NULL LIMIT 1", op.id)) fail(409, 'USAGE_JOURNAL_MISMATCH');
  const rows = core.all(`
    WITH selected AS (
      SELECT * FROM rounds WHERE operator_id=? AND status='settled' AND finished_at>=? AND finished_at<?
      ORDER BY finished_at,id LIMIT ?
    )
    SELECT r.id,r.game_id,r.session_id,r.finished_at,r.currency,r.scale,r.stake_minor,r.payout_minor,
      COUNT(l.id) AS journal_rows,
      COUNT(CASE WHEN l.kind='debit' AND l.amount_minor='-'||r.stake_minor
        AND l.reference=r.id||':debit' AND l.operator_id=r.operator_id
        AND l.player_id=r.player_id AND l.session_id=r.session_id AND l.game_id=r.game_id
        AND l.currency=r.currency AND l.scale=r.scale THEN 1 END) AS matched_debits,
      COUNT(CASE WHEN l.kind='credit' AND l.amount_minor=r.payout_minor
        AND l.reference=r.id||':credit' AND l.operator_id=r.operator_id
        AND l.player_id=r.player_id AND l.session_id=r.session_id AND l.game_id=r.game_id
        AND l.currency=r.currency AND l.scale=r.scale THEN 1 END) AS matched_credits
    FROM selected r LEFT JOIN ledger l ON l.round_id=r.id
    GROUP BY r.id ORDER BY r.game_id,r.id`, op.id, start, end, MAX_ROUNDS + 1);
  if (rows.length > MAX_ROUNDS) fail(422, 'USAGE_PERIOD_TOO_LARGE');
  const groups = new Map();
  for (const row of rows) {
    if (row.journal_rows !== 2 || row.matched_debits !== 1 || row.matched_credits !== 1 ||
        row.currency !== op.currency || row.scale !== op.scale || row.payout_minor === null) fail(409, 'USAGE_JOURNAL_MISMATCH');
    let stake, payout;
    try { stake = units(row.stake_minor, {zero: false}); payout = units(row.payout_minor); }
    catch { fail(409, 'USAGE_JOURNAL_MISMATCH'); }
    if (!groups.has(row.game_id)) groups.set(row.game_id, {game_id: row.game_id, count: 0, stake: 0n, payout: 0n});
    const group = groups.get(row.game_id);
    group.count++; group.stake += stake; group.payout += payout;
  }
  let stakeTotal = 0n, payoutTotal = 0n, feeTotal = 0n;
  const games = [...groups.values()].map(group => {
    // Positive integer division is DOWN. Each game is one draft billing group;
    // the total is the sum of these game drafts, never a float conversion.
    const fee = group.stake * FEE_BPS / 10000n;
    stakeTotal += group.stake; payoutTotal += group.payout; feeTotal += fee;
    return {game_id: group.game_id, settled_rounds: group.count,
      coin_played_minor: String(group.stake), payout_minor: String(group.payout), draft_fee_minor: String(fee)};
  });
  const report = {
    operator_id: op.id, environment: 'sandbox', core_deployment_id: core.deploymentIdentity.deployment_id,
    evidence_source: 'protected_core_settled_rounds_and_ledger', source_kind: 'operator-sandbox',
    status: rows.length ? 'matched' : 'no_activity', as_of: new Date(asOf).toISOString(),
    period: {from, to, bounds: '[from,to)', time_basis: 'round.finished_at', max_days: 31},
    currency: op.currency, scale: op.scale, max_rounds: MAX_ROUNDS,
    fee_basis: 'gross_settled_stake', fee_bps: Number(FEE_BPS), rounding: 'DOWN_PER_GAME',
    games, totals: {settled_rounds: rows.length, coin_played_minor: String(stakeTotal),
      payout_minor: String(payoutTotal), draft_fee_minor: String(feeTotal)},
    notice: 'DRAFT — NOT AN INVOICE — NOT PAYABLE', commercial_invoice_eligible: false, production_enabled: false,
    limitations: {
      observation: 'Read-time observation; not an immutable or signed billing-period statement.',
      late_settlement: 'Uses Core settlement completion time. A round settled at or after to belongs to a later period even if created earlier.',
      excluded: ['intent', 'reserved', 'rejected', 'voided'],
      rounding: 'Round down once per game; total draft fee is the sum of those game drafts. No display-currency conversion.',
      external_scope: 'Core journal acknowledgements only; does not certify unrelated operator wallet activity or external operator conformance.'
    }
  };
  if (detail === 'rounds') {
    const lines = rows.map(row => ({
      round_id: row.id, game_id: row.game_id, session_id: row.session_id,
      finished_at: new Date(row.finished_at).toISOString(),
      reserve_reference: row.id + ':debit', settlement_reference: row.id + ':credit',
      stake_minor: row.stake_minor, payout_minor: row.payout_minor
    }));
    const identity = [1, op.id, report.environment, report.core_deployment_id, from, to,
      report.currency, report.scale, report.fee_basis, report.fee_bps, report.rounding, lines];
    const next = offset + EVIDENCE_PAGE_SIZE;
    report.evidence = {
      version: 1, digest: sha(JSON.stringify(identity)), total: lines.length, offset,
      next_offset: next < lines.length ? next : null, rounds: lines.slice(offset, next)
    };
  }
  return report;
}
