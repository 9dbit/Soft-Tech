import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createSandboxAdapter} from '../operator-adapter.mjs';

test('operator adapter restricts launch to the funded sandbox player and the operator catalog',async()=>{
 const env={WALLET_ENVIRONMENT:'sandbox',WALLET_TEST_CONTROL_ENABLED:'false',WETUBE_ADAPTER_TOKEN:randomBytes(32).toString('hex'),XDPLAY_OPERATOR_ID:'op_wetube',WALLET_PILOT_OPERATOR_ID:'op_wetube',WALLET_PILOT_PLAYER_REF:'qa',WETUBE_GAME_ZONE_URL:'https://operator.example/game'};
 const game={id:'uno-luck',enabled:true,maintenance:false,operator_mode:'sandbox',origin:'https://game.example',play_path:'/'};
 const calls=[];const api={games:async()=>({games:[game,{...game,id:'other',maintenance:true}]}),launch:async(body,opts)=>{calls.push({body,opts});return {operator_id:'op_wetube',game_id:'uno-luck',launch_url:'https://game.example/#softtech_launch=sample'}}};
 const adapter=createSandboxAdapter(env,api); assert.throws(()=>adapter.authorize(null),/AUTH_REQUIRED/);adapter.authorize('Bearer '+env.WETUBE_ADAPTER_TOKEN);
 assert.throws(()=>createSandboxAdapter({...env,WALLET_ENVIRONMENT:'production'},api));assert.equal(createSandboxAdapter({},api),null);
 await assert.rejects(adapter.launch({game_id:'uno-luck',player_ref:'another'},'sample-action'),/PLAYER_REQUIRED/);
 await assert.rejects(adapter.launch({game_id:'other',player_ref:'qa'},'sample-action'),/GAME_UNAVAILABLE/);
 await assert.rejects(adapter.launch({game_id:'uno-luck',player_ref:'qa'},''),/IDEMPOTENCY/);
 await adapter.launch({game_id:'uno-luck',player_ref:'qa'},'sample-action');
 assert.deepEqual(calls,[{body:{game_id:'uno-luck',player_ref:'qa',return_url:env.WETUBE_GAME_ZONE_URL},opts:{idempotencyKey:'sample-action'}}]);
 api.launch=async()=>({operator_id:'op_wetube',game_id:'uno-luck',launch_url:'https://other.example/#softtech_launch=wrong'});
 await assert.rejects(adapter.launch({game_id:'uno-luck',player_ref:'qa'},'sample-action'),/UNEXPECTED_PROVIDER_LAUNCH/);
});
