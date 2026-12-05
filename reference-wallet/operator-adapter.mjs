import {createHash, timingSafeEqual} from 'node:crypto';
import {createOperatorClient} from '../provider-dashboard/sdk/operator-client.mjs';
import {WalletFault} from './wallet.mjs';

const hash = value => createHash('sha256').update(value).digest();
const reject = (status,code) => { throw new WalletFault(status,code); };

// Server-to-server only. The caller must authenticate the viewer before forwarding its opaque player reference.
export function createSandboxAdapter(env, client) {
  if (!env.WETUBE_ADAPTER_TOKEN) return null;
  if (env.WALLET_ENVIRONMENT !== 'sandbox' || env.WALLET_TEST_CONTROL_ENABLED === 'true' || env.WETUBE_ADAPTER_TOKEN.length < 40 ||
      !env.XDPLAY_OPERATOR_ID || env.XDPLAY_OPERATOR_ID !== env.WALLET_PILOT_OPERATOR_ID || !env.WALLET_PILOT_PLAYER_REF) throw Error('Invalid operator sandbox configuration');
  const returnUrl = new URL(env.WETUBE_GAME_ZONE_URL);
  if (returnUrl.protocol !== 'https:' || returnUrl.username || returnUrl.password || returnUrl.hash || returnUrl.search) throw Error('Invalid operator return URL');
  const api = client ?? createOperatorClient({origin:env.XDPLAY_CORE_ORIGIN,keyId:env.XDPLAY_KEY_ID,secret:env.XDPLAY_CLIENT_SECRET,environment:'sandbox',audience:env.XDPLAY_AUDIENCE});
  const expected = hash('Bearer '+env.WETUBE_ADAPTER_TOKEN);
  return {
    authorize(header) { if (typeof header !== 'string' || !timingSafeEqual(hash(header),expected)) reject(401,'OPERATOR_BACKEND_AUTH_REQUIRED'); },
    async games() { const {games} = await api.games(); return games.filter(g=>g.enabled && !g.maintenance && g.operator_mode === 'sandbox'); },
    async launch(input, actionId) {
      if (input.player_ref !== env.WALLET_PILOT_PLAYER_REF || Object.keys(input).some(k=>!['game_id','player_ref'].includes(k))) reject(403,'PILOT_PLAYER_REQUIRED');
      if (typeof actionId !== 'string' || !/^[\x21-\x7e]{8,100}$/.test(actionId)) reject(422,'IDEMPOTENCY_KEY_REQUIRED');
      const available = await this.games(); const game = available.find(g=>g.id === input.game_id);
      if (!game) reject(403,'GAME_UNAVAILABLE');
      const result = await api.launch({game_id:game.id,player_ref:input.player_ref,return_url:returnUrl.href},{idempotencyKey:actionId});
      const launch = new URL(result.launch_url);
      if (result.operator_id !== env.XDPLAY_OPERATOR_ID || result.game_id !== game.id || launch.protocol !== 'https:' || launch.origin !== game.origin ||
          launch.pathname !== game.play_path || launch.username || launch.password || launch.search || !/^#softtech_launch=[A-Za-z0-9_-]+$/.test(launch.hash)) reject(502,'UNEXPECTED_PROVIDER_LAUNCH');
      return result;
    },
    invoiceBasis(input) { return api.invoiceBasis(input); },
    schema() { return api.schema(); }
  };
}
