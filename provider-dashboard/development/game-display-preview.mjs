import {createHash} from 'node:crypto';
import {NATIVE_GAME_IDS} from '../sdk/game-display.mjs';
import {getSampleCurrency} from './commercial-v2.mjs';

const titles = ['UNO LUCK', 'Mahjong Wild', 'Skygate 5000', 'Legend Ball X1000', 'Gachamon'];
const example = Object.freeze({version: 1, transaction: {code: 'VCOIN', scale: 2},
  display: {code: 'IDR', scale: 0, symbol: 'Rp', rate: {numerator: '100', denominator: '1'}},
  locale: 'id-ID', rounding: 'HALF_UP'});

// Read-only display fixtures, not Core sessions or game launches. Browser role
// authentication protects the workspace, but does not certify these samples as
// operator evidence. No external snapshot or credentials are accepted.
export function gameDisplaySamples(workspace, input, now, expiry) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !['operator_id', 'currency_version'].includes(k))) throw Error('INVALID_FIELDS');
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(expiry) || expiry <= now) throw Error('INVALID_SESSION_EXPIRY');
  let config = structuredClone(example), operatorId = 'op_preview_builtin';
  if (Object.keys(input).length) {
    if (!Object.hasOwn(input, 'operator_id') || !Number.isSafeInteger(input.currency_version)) throw Error('INVALID_FIELDS');
    const op = workspace.operators.find(item => item.id === input.operator_id && item.environment === 'development');
    if (!op) throw Error('OPERATOR_NOT_FOUND');
    if (op.status !== 'enabled') throw Error('OPERATOR_SUSPENDED');
    config = getSampleCurrency(workspace, op.id, input.currency_version);
    operatorId = op.id;
  }
  const digest = createHash('sha256').update(operatorId).digest('hex').slice(0,24);
  return {
    data_source: 'development_display_fixture', synthetic_only: true,
    commercial_invoice_eligible: false, production_enabled: false, live_game_launch: false,
    games: NATIVE_GAME_IDS.map((game, index) => ({
      game_id: game, title: titles[index],
      session: {
        session_id: 'ss_preview_' + digest + '_' + index + '_' + config.version,
        operator_id: operatorId, game, xdplay_player_id: 'xp_preview_' + digest,
        player_fingerprint: 'xf_preview_' + digest,
        currency: config.transaction.code, coin_scale: config.transaction.scale,
        currency_display: {version: config.version, transaction: structuredClone(config.transaction),
          display: structuredClone(config.display), locale: config.locale, rounding: config.rounding},
        environment: 'sandbox', v2_synthetic_only: true, expires_at: new Date(expiry).toISOString()
      }
    }))
  };
}
