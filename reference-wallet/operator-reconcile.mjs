// Pembanding WeTube, tools/xdplay/reconcile.mjs dari Backend !15 (fb26ba7).
import {createHash} from 'node:crypto';

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
const minor = value => typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value);
const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const id = value => typeof value === 'string' && /^[\w:-]{1,160}$/.test(value);

// The operator exports one entry per business transaction for rounds closed in the requested window.
// A reserve may have been recorded before the window. Its receipt still belongs to this comparison.
export async function reconcile(client, wallet, operatorId, audience) {
  const {from,to} = wallet.period ?? {};
  requireValue(id(operatorId) && id(audience) && wallet.operator_id === operatorId && wallet.core_deployment_id === audience &&
    wallet.environment === 'sandbox' && validTime(from) && validTime(to) && from < to &&
    wallet.period.time_basis === 'round.finished_at' && Array.isArray(wallet.transactions), 'INVALID_WALLET_EXPORT');
  requireValue(wallet.coverage?.source === 'operator_wallet_inventory' && wallet.coverage.complete === true &&
    Array.isArray(wallet.coverage.unresolved_round_ids) && wallet.coverage.unresolved_round_ids.every(id), 'INCOMPLETE_WALLET_INVENTORY');
  const receipts = new Map();
  for (const receipt of wallet.transactions) {
    requireValue(id(receipt.transaction_id) && id(receipt.round_id) && !receipts.has(receipt.transaction_id), 'INVALID_OR_DUPLICATE_WALLET_REFERENCE');
    receipts.set(receipt.transaction_id, receipt);
  }
  const lines = [], roundIds = new Set(), groups = new Map(), exceptions = [];
  for (const round_id of new Set(wallet.coverage.unresolved_round_ids)) exceptions.push({round_id,reason:'unverified_round_cutoff'});
  let first, offset = 0;
  do {
    const page = await client.invoiceBasis({from,to,offset});
    const e = page.evidence;
    requireValue(page.operator_id === operatorId && page.core_deployment_id === audience && page.environment === 'sandbox' &&
      page.period?.from === from && page.period.to === to && page.period.time_basis === 'round.finished_at' && page.period.bounds === '[from,to)' &&
      page.currency === wallet.currency && Number.isInteger(wallet.scale) && page.scale === wallet.scale &&
      page.production_enabled === false && page.commercial_invoice_eligible === false && page.fee_basis === 'gross_settled_stake' &&
      page.fee_bps === 2000 && page.rounding === 'DOWN_PER_GAME', 'REPORT_SCOPE_OR_POLICY_MISMATCH');
    requireValue(e?.version === 1 && /^[a-f0-9]{64}$/.test(e.digest) && Number.isInteger(e.total) && e.total >= 0 && e.total <= 10000 &&
      e.offset === offset && Array.isArray(e.rounds) && e.rounds.length === Math.min(100,e.total-offset), 'INVALID_EVIDENCE_PAGE');
    if (!first) first = page;
    requireValue(e.digest === first.evidence.digest && e.total === first.evidence.total, 'REPORT_CHANGED_DURING_READ');
    for (const r of e.rounds) {
      requireValue(id(r.round_id) && !roundIds.has(r.round_id) && id(r.game_id) && id(r.session_id) && validTime(r.finished_at) && r.finished_at >= from && r.finished_at < to &&
        r.reserve_reference === r.round_id + ':debit' && r.settlement_reference === r.round_id + ':credit' && minor(r.stake_minor) && r.stake_minor !== '0' && minor(r.payout_minor), 'INVALID_EVIDENCE_ROUND');
      roundIds.add(r.round_id);
      lines.push({round_id:r.round_id,game_id:r.game_id,session_id:r.session_id,finished_at:r.finished_at,reserve_reference:r.reserve_reference,settlement_reference:r.settlement_reference,stake_minor:r.stake_minor,payout_minor:r.payout_minor});
      const g = groups.get(r.game_id) ?? {count:0,stake:0n,payout:0n};
      g.count++; g.stake += BigInt(r.stake_minor); g.payout += BigInt(r.payout_minor); groups.set(r.game_id,g);
      for (const [reference,action,amount] of [[r.reserve_reference,'debit',r.stake_minor],[r.settlement_reference,'credit',r.payout_minor]]) {
        const local = receipts.get(reference);
        if (!local) exceptions.push({reference,reason:'missing_wallet_receipt'});
        else if (local.action !== action || local.status !== 'applied' || local.round_id !== r.round_id || local.amount_minor !== amount ||
          local.currency !== wallet.currency || local.scale !== wallet.scale || local.game_id !== r.game_id || local.session_id !== r.session_id) exceptions.push({reference,reason:'wallet_receipt_mismatch'});
        receipts.delete(reference);
      }
    }
    const next = offset + e.rounds.length;
    requireValue(e.next_offset === (next < e.total ? next : null), 'INVALID_NEXT_PAGE');
    offset = e.next_offset;
  } while (offset !== null);
  for (const reference of receipts.keys()) exceptions.push({reference,reason:'wallet_only_receipt'});
  const identity = [1,operatorId,'sandbox',audience,from,to,wallet.currency,wallet.scale,first.fee_basis,first.fee_bps,first.rounding,lines];
  const digest = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  requireValue(digest === first.evidence.digest, 'EVIDENCE_DIGEST_MISMATCH');
  let stake=0n,payout=0n,fee=0n;
  requireValue(Array.isArray(first.games) && first.games.length === groups.size, 'REPORT_GAME_TOTAL_MISMATCH');
  const seenGames = new Set();
  for (const reported of first.games) {
    const g = groups.get(reported.game_id);
    requireValue(g && !seenGames.has(reported.game_id), 'REPORT_GAME_TOTAL_MISMATCH');
    const gameFee = g.stake * BigInt(first.fee_bps) / 10000n;
    requireValue(reported.settled_rounds === g.count && reported.coin_played_minor === String(g.stake) &&
      reported.payout_minor === String(g.payout) && reported.draft_fee_minor === String(gameFee), 'REPORT_GAME_TOTAL_MISMATCH');
    seenGames.add(reported.game_id);
    stake += g.stake; payout += g.payout; fee += gameFee;
  }
  const totals=first.totals;
  requireValue(totals?.settled_rounds === lines.length && totals.coin_played_minor === String(stake) &&
    totals.payout_minor === String(payout) && totals.draft_fee_minor === String(fee), 'REPORT_TOTAL_MISMATCH');
  return {status:exceptions.length ? 'review_required' : lines.length ? 'matched' : 'no_activity',operator_id:operatorId,
    core_deployment_id:audience,period:{from,to},currency:wallet.currency,scale:wallet.scale,digest,games:first.games,totals,exceptions,payable:false};
}
