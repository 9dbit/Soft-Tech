import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createDevelopmentServer,validateDevelopmentEnvironment} from '../development/server.mjs';

const localEnvironment=()=>({NODE_ENV:'test',PORT:'0',XDPLAY_DEVELOPMENT_ONLY:'true',CORE_ENVIRONMENT:'development'});
const railwayEnvironment=()=>({...localEnvironment(),
 RAILWAY_ENVIRONMENT_NAME:'development',
 RAILWAY_PROJECT_ID:'11111111-1111-4111-8111-111111111111',
 RAILWAY_ENVIRONMENT_ID:'22222222-2222-4222-8222-222222222222',
 RAILWAY_SERVICE_ID:'33333333-3333-4333-8333-333333333333',
 XDPLAY_DEVELOPMENT_PROJECT_ID:'11111111-1111-4111-8111-111111111111',
 XDPLAY_DEVELOPMENT_ENVIRONMENT_ID:'22222222-2222-4222-8222-222222222222',
 XDPLAY_DEVELOPMENT_SERVICE_ID:'33333333-3333-4333-8333-333333333333'
});

async function fixture(t,env=localEnvironment()){
 let now=Date.UTC(2026,10,18,8);
 const server=createDevelopmentServer({env,clock:()=>now});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));});
 const base='http://127.0.0.1:'+server.address().port;
 const browser=()=>{
  const jar=new Map();let csrf;
  return {
   jar,
   get csrf(){return csrf;},
   async call(path,{method='GET',body,raw,headers={},origin=true,withCsrf=true,withCookies=true,remember=true}={}){
    const mutation=!['GET','HEAD'].includes(method),requestHeaders={
     ...(body!==undefined||raw!==undefined?{'Content-Type':'application/json'}:{}),
     ...(mutation&&origin?{Origin:env.XDPLAY_DEVELOPMENT_ORIGIN||base}:{}),
     ...(mutation&&withCsrf&&csrf?{'X-CSRF-Token':csrf}:{}),
     ...(withCookies&&jar.size?{Cookie:[...jar].map(([key,value])=>key+'='+value).join('; ')}:{}),
     ...headers
    };
    const response=await fetch(base+path,{method,headers:requestHeaders,...(body===undefined&&raw===undefined?{}:{body:raw===undefined?JSON.stringify(body):raw}),redirect:'manual'});
    const text=await response.text();let data;
    try{data=JSON.parse(text);}catch{data={text};}
    const cookies=response.headers.getSetCookie();
    if(remember){
     for(const cookie of cookies){const pair=cookie.split(';',1)[0],separator=pair.indexOf('='),key=pair.slice(0,separator),value=pair.slice(separator+1);if(/(?:^|;)\s*Max-Age=0(?:;|$)/i.test(cookie)||!value)jar.delete(key);else jar.set(key,value);}
     if(typeof data.csrf==='string')csrf=data.csrf;
    }
    return {status:response.status,data,cookies,headers:response.headers,text};
   },
   async login(role){
    const preauth=await this.call('/api/session');expectStatus(preauth,200);
    assert.equal(preauth.data.authenticated,false);
    assert.equal(preauth.data.development,true);
    assert.ok(preauth.data.csrf);
    const signed=await this.call('/api/development/login',{method:'POST',body:{role,csrf:preauth.data.csrf}});
    expectStatus(signed,200);return signed;
   }
  };
 };
 return {base,browser,advance:milliseconds=>{now+=milliseconds;}};
}

function expectStatus(response,expected){assert.equal(response.status,expected,JSON.stringify(response.data));return response.data;}
function expectDenied(response){assert.ok(response.status>=400&&response.status<500,'Expected a client rejection, got '+response.status+': '+JSON.stringify(response.data));return response.data;}
const entity=(data,key)=>data[key]||data;
const operatorPayload=(name='Development Sample Operator')=>({name,games:['uno-luck'],currency:'VCOIN'});
async function createOperator(browser,name){const response=await browser.call('/api/operators',{method:'POST',body:operatorPayload(name)});expectStatus(response,201);const operator=entity(response.data,'operator');assert.ok(operator.id);return operator;}
async function requestRelease(browser,operator){const response=await browser.call('/api/release-requests',{method:'POST',body:{operator_id:operator.id,game_id:'uno-luck'}});expectStatus(response,201);const release=entity(response.data,'request');assert.ok(release.id);return release;}

test('development startup requires explicit opt-in and rejects sandbox, preproduction and production identities',()=>{
 assert.doesNotThrow(()=>validateDevelopmentEnvironment(localEnvironment()));
 for(const patch of [{XDPLAY_DEVELOPMENT_ONLY:undefined},{XDPLAY_DEVELOPMENT_ONLY:'false'},{XDPLAY_DEVELOPMENT_ONLY:'1'},{CORE_ENVIRONMENT:undefined},{CORE_ENVIRONMENT:'sandbox'},{CORE_ENVIRONMENT:'preproduction'},{CORE_ENVIRONMENT:'production'}]){
  assert.throws(()=>validateDevelopmentEnvironment({...localEnvironment(),...patch}),JSON.stringify(patch));
 }
});

test('Railway isolation checks project, environment and service bindings rather than the display name alone',()=>{
 assert.doesNotThrow(()=>validateDevelopmentEnvironment(railwayEnvironment()));
 for(const key of ['RAILWAY_PROJECT_ID','RAILWAY_ENVIRONMENT_ID','RAILWAY_SERVICE_ID','XDPLAY_DEVELOPMENT_PROJECT_ID','XDPLAY_DEVELOPMENT_ENVIRONMENT_ID','XDPLAY_DEVELOPMENT_SERVICE_ID']){
  assert.throws(()=>validateDevelopmentEnvironment({...railwayEnvironment(),[key]:'44444444-4444-4444-8444-444444444444'}),key+' mismatch must reject');
  const missing=railwayEnvironment();delete missing[key];assert.throws(()=>validateDevelopmentEnvironment(missing),key+' absence must reject');
 }
 assert.throws(()=>validateDevelopmentEnvironment({...railwayEnvironment(),RAILWAY_ENVIRONMENT_NAME:'production'}));
});

test('inherited production databases, authentication, engine, wallet and backup configuration prevent startup',()=>{
 const forbidden={CORE_DB_PATH:'/data/provider.sqlite',PANEL_SESSION_SECRET:'fixture-secret',PANEL_ADMIN_PASSWORD:'fixture-password',PANEL_AUDITOR_PASSWORD:'fixture-password',CORE_ENGINE_KEYS_JSON:'[]',UNO_PROVIDER_ORIGIN:'https://engine.example',MAHJONG_PROVIDER_ORIGIN:'https://engine.example',SKYGATE_PROVIDER_ORIGIN:'https://engine.example',DATABASE_URL:'postgres://fixture.invalid/database',WALLET_SECRET:'fixture-wallet-secret',OFFSITE_BACKUP_SECRET_ACCESS_KEY:'fixture-backup-secret'};
 for(const [key,value] of Object.entries(forbidden))assert.throws(()=>validateDevelopmentEnvironment({...localEnvironment(),[key]:value}),key+' must not enter the development server');
});

test('unauthenticated visitors get a bounded preauth cookie but cannot read the dashboard',async t=>{
 const f=await fixture(t),browser=f.browser();
 expectStatus(await browser.call('/api/bootstrap'),401);
 const response=await browser.call('/api/session');expectStatus(response,200);
 assert.equal(response.data.authenticated,false);assert.equal(response.data.development,true);assert.ok(response.data.csrf);
 assert.deepEqual(new Set(response.data.roles.map(role=>typeof role==='string'?role:role.role||role.id)),new Set(['owner','operator','approver','auditor']));
 const cookie=response.cookies.find(value=>value.startsWith('xdplay_dev_login='));assert.ok(cookie);assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i);assert.doesNotMatch(cookie,/Domain=/i);assert.doesNotMatch(cookie,/stp_session/);
});

test('login requires same-origin intent and matching preauth cookie, body and header CSRF',async t=>{
 const f=await fixture(t);
 for(const options of [{origin:false},{headers:{Origin:'https://attacker.example'}},{headers:{'Sec-Fetch-Site':'cross-site'}},{withCsrf:false},{withCookies:false},{headers:{'X-CSRF-Token':'unrelated-token'}},{bodyCsrf:'unrelated-token'},{bodyCsrf:'é'.repeat(43)},{headers:{'X-CSRF-Token':'é'.repeat(43)}}]){
  const browser=f.browser(),pre=await browser.call('/api/session');expectStatus(pre,200);
  const {bodyCsrf,...requestOptions}=options;
  expectDenied(await browser.call('/api/development/login',{method:'POST',body:{role:'owner',csrf:bodyCsrf||pre.data.csrf},...requestOptions}));
  assert.equal((await browser.call('/api/session')).data.authenticated,false);
 }
});

test('unknown roles and client supplied authority cannot create a development session',async t=>{
 const f=await fixture(t);
 for(const role of ['admin','production','OWNER','','__proto__',null]){
  const browser=f.browser(),pre=await browser.call('/api/session');
  expectDenied(await browser.call('/api/development/login',{method:'POST',body:{role,csrf:pre.data.csrf}}));
 }
 const browser=f.browser(),pre=await browser.call('/api/session');
 expectDenied(await browser.call('/api/development/login',{method:'POST',body:{role:'owner',csrf:pre.data.csrf,mfa_verified:true,production_enabled:true}}));
});

test('all four sign-in buttons yield development identities without MFA or production authority',async t=>{
 const f=await fixture(t);
 for(const role of ['owner','operator','approver','auditor']){
  const browser=f.browser(),signed=await browser.login(role);
  const cookie=signed.cookies.find(value=>value.startsWith('xdplay_dev_session='));assert.ok(cookie);assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i);assert.doesNotMatch(cookie,/Domain=/i);assert.equal(browser.jar.has('xdplay_dev_login'),false);
  const session=await browser.call('/api/session');expectStatus(session,200);assert.equal(session.data.authenticated,true);assert.equal(session.data.development,true);
  const bootstrap=await browser.call('/api/bootstrap');expectStatus(bootstrap,200);
  const identity=bootstrap.data.identity||session.data.identity;
  assert.equal(identity.kind,'development');assert.equal(identity.staff?.role||identity.role,role);assert.equal(identity.mfa_verified,false);
  assert.equal(bootstrap.data.production_enabled,false);assert.equal(bootstrap.data.environment,'development');
  assert.equal(signed.cookies.some(value=>value.startsWith('stp_session=')),false);
 }
 const railway=await fixture(t,{...railwayEnvironment(),NODE_ENV:'production',XDPLAY_DEVELOPMENT_ORIGIN:'https://development.example'}),browser=railway.browser();
 const preauth=await browser.call('/api/session');assert.match(preauth.cookies.find(value=>value.startsWith('xdplay_dev_login=')),/; Secure(?:;|$)/);
 const signed=await browser.login('owner');assert.match(signed.cookies.find(value=>value.startsWith('xdplay_dev_session=')),/; Secure(?:;|$)/);
});

test('successful sign-in consumes the preauth token and rejects its replay',async t=>{
 const f=await fixture(t),browser=f.browser(),pre=await browser.call('/api/session'),preauthCookie=[...browser.jar].map(([k,v])=>k+'='+v).join('; ');
 const payload={role:'owner',csrf:pre.data.csrf};expectStatus(await browser.call('/api/development/login',{method:'POST',body:payload}),200);
 expectDenied(await browser.call('/api/development/login',{method:'POST',body:payload,headers:{Cookie:preauthCookie,'X-CSRF-Token':pre.data.csrf},remember:false}));
 expectStatus(await browser.call('/api/bootstrap'),200);
});

test('development sessions and preauth challenges expire using server time',async t=>{
 const f=await fixture(t),expiredPreauth=f.browser(),pre=await expiredPreauth.call('/api/session');f.advance(5*60*1000+1);
 expectDenied(await expiredPreauth.call('/api/development/login',{method:'POST',body:{role:'owner',csrf:pre.data.csrf}}));
 const browser=f.browser();await browser.login('owner');f.advance(2*60*60*1000+1);expectStatus(await browser.call('/api/bootstrap'),401);
});

test('authenticated writes reject missing or forged CSRF and cross-origin requests',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');
 const before=await browser.call('/api/bootstrap');
 for(const options of [{origin:false},{headers:{Origin:'https://attacker.example'}},{headers:{'Sec-Fetch-Site':'cross-site'}},{withCsrf:false},{headers:{'X-CSRF-Token':'forged-token'}}])expectDenied(await browser.call('/api/operators',{method:'POST',body:operatorPayload('Rejected Sample'),...options}));
 const after=await browser.call('/api/bootstrap');assert.equal(after.data.operators.length,before.data.operators.length);
});

test('owner and operator may manage sample operators; approver and auditor remain read-only for operations',async t=>{
 const f=await fixture(t);
 for(const role of ['owner','operator']){const browser=f.browser();await browser.login(role);const operator=await createOperator(browser,'Allowed '+role);expectStatus(await browser.call('/api/operators/'+operator.id,{method:'PATCH',body:{status:'disabled'}}),200);}
 for(const role of ['approver','auditor']){const browser=f.browser();await browser.login(role);const initial=await browser.call('/api/bootstrap');expectStatus(await browser.call('/api/operators',{method:'POST',body:operatorPayload('Forbidden '+role)}),403);if(initial.data.operators[0])expectStatus(await browser.call('/api/operators/'+initial.data.operators[0].id,{method:'PATCH',body:{status:'disabled'}}),403);}
});

test('sample operators cannot carry external callback URLs, real currencies or signing credentials',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');
 for(const patch of [{wallet_url:'https://wallet.example'},{wallet_mode:'seamless'},{currency:'IDR'},{secret:'external-secret'},{environment:'production'}])expectDenied(await browser.call('/api/operators',{method:'POST',body:{...operatorPayload(),...patch}}));
 const op=await createOperator(browser);expectDenied(await browser.call('/api/operators/'+op.id,{method:'PATCH',body:{status:'enabled',wallet_url:'https://wallet.example'}}));
});

test('browser fixtures are isolated and role changes preserve only the current browser fixture',async t=>{
 const f=await fixture(t),first=f.browser(),second=f.browser();await first.login('owner');await second.login('owner');
 const operator=await createOperator(first,'Only Browser One');
 assert.ok(!(await second.call('/api/bootstrap')).data.operators.some(row=>row.id===operator.id));
 const oldToken=first.jar.get('xdplay_dev_session'),oldCsrf=first.csrf;
 expectStatus(await first.call('/api/development/switch-role',{method:'POST',body:{role:'auditor'}}),200);
 assert.notEqual(first.jar.get('xdplay_dev_session'),oldToken);assert.notEqual(first.csrf,oldCsrf);
 assert.ok((await first.call('/api/bootstrap')).data.operators.some(row=>row.id===operator.id));
 expectStatus(await first.call('/api/bootstrap',{headers:{Cookie:'xdplay_dev_session='+oldToken},remember:false}),401);
 expectStatus(await first.call('/api/operators',{method:'POST',body:operatorPayload('No Longer Owner')}),403);
 expectStatus(await second.call('/api/bootstrap'),200);
});

test('role changes reject invalid roles without revoking the current valid session',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');const token=browser.jar.get('xdplay_dev_session');
 expectDenied(await browser.call('/api/development/switch-role',{method:'POST',body:{role:'superadmin'}}));
 assert.equal(browser.jar.get('xdplay_dev_session'),token);expectStatus(await browser.call('/api/bootstrap'),200);
});

test('logout revokes the server token and cannot log out another browser',async t=>{
 const f=await fixture(t),first=f.browser(),second=f.browser();await first.login('owner');await second.login('auditor');const token=first.jar.get('xdplay_dev_session');
 expectStatus(await first.call('/api/logout',{method:'POST',body:{}}),200);assert.equal(first.jar.has('xdplay_dev_session'),false);
 expectStatus(await first.call('/api/bootstrap',{headers:{Cookie:'xdplay_dev_session='+token},remember:false}),401);
 expectStatus(await second.call('/api/bootstrap'),200);
});

test('sample release workflow enforces order, role permissions and independent approval',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');const operator=await createOperator(browser),release=await requestRelease(browser,operator);
 expectDenied(await browser.call('/api/release-requests/'+release.id+'/approve',{method:'POST',body:{}}));
 expectStatus(await browser.call('/api/release-requests/'+release.id+'/validate',{method:'POST',body:{}}),200);
 const ownApproval=await browser.call('/api/release-requests/'+release.id+'/approve',{method:'POST',body:{}});expectStatus(ownApproval,403);assert.equal(ownApproval.data.error,'INDEPENDENT_APPROVER_REQUIRED');
 expectStatus(await browser.call('/api/development/switch-role',{method:'POST',body:{role:'operator'}}),200);
 expectStatus(await browser.call('/api/release-requests/'+release.id+'/approve',{method:'POST',body:{}}),403);
 expectStatus(await browser.call('/api/development/switch-role',{method:'POST',body:{role:'approver'}}),200);
 const approved=await browser.call('/api/release-requests/'+release.id+'/approve',{method:'POST',body:{}});expectStatus(approved,200);
 const record=entity(approved.data,'request');assert.notEqual(record.approved_by,record.requested_by);
 expectStatus(await browser.call('/api/release-requests/'+release.id+'/activate',{method:'POST',body:{}}),403);
});

test('release request cannot be promoted into a production request or activation',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');const operator=await createOperator(browser);
 expectDenied(await browser.call('/api/release-requests',{method:'POST',body:{operator_id:operator.id,game_id:'uno-luck',mode:'production'}}));
 for(const path of ['/api/release-control','/api/release-requests/arbitrary/activate'])expectDenied(await browser.call(path,{method:'POST',body:{mode:'production',confirmation:'CONFIRM PRODUCTION'}}));
});

test('production authentication, keys, launches and operator/engine APIs are absent even for preview owner',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');
 for(const path of ['/api/login','/api/staff/login','/api/staff','/api/staff/bootstrap','/api/game-launches','/api/operators/sample/keys','/v1/game-launches','/api/v4/agency-game/spin'])expectDenied(await browser.call(path,{method:'POST',body:{role:'admin',password:'anything',game_id:'uno-luck'}}));
 for(const path of ['/v1/games','/v1/transactions','/api/v4/agency-game/balance'])expectDenied(await browser.call(path));
});

test('reset is owner-only, requires explicit confirmation and leaves other browsers untouched',async t=>{
 const f=await fixture(t),first=f.browser(),second=f.browser();await first.login('owner');await second.login('owner');
 const firstOp=await createOperator(first,'Reset This Fixture'),secondOp=await createOperator(second,'Keep This Fixture');
 expectDenied(await first.call('/api/development/reset',{method:'POST',body:{confirmation:'RESET PRODUCTION'}}));
 expectStatus(await first.call('/api/development/switch-role',{method:'POST',body:{role:'operator'}}),200);
 expectStatus(await first.call('/api/development/reset',{method:'POST',body:{confirmation:'RESET DEVELOPMENT'}}),403);
 expectStatus(await first.call('/api/development/switch-role',{method:'POST',body:{role:'owner'}}),200);
 expectStatus(await first.call('/api/development/reset',{method:'POST',body:{confirmation:'RESET DEVELOPMENT'}}),200);
 assert.ok(!(await first.call('/api/bootstrap')).data.operators.some(row=>row.id===firstOp.id));
 assert.ok((await second.call('/api/bootstrap')).data.operators.some(row=>row.id===secondOp.id));
});

test('malformed and oversized bodies fail safely without mutating fixtures',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');const before=(await browser.call('/api/bootstrap')).data.operators.length;
 expectDenied(await browser.call('/api/operators',{method:'POST',raw:'{"name":'}));
 expectDenied(await browser.call('/api/operators',{method:'POST',body:operatorPayload(),headers:{'Content-Type':'text/plain'}}));
 expectDenied(await browser.call('/api/operators',{method:'POST',body:operatorPayload('x'.repeat(70000))}));
 assert.equal((await browser.call('/api/bootstrap')).data.operators.length,before);
});


test('SQLite development workspace persists over restart, remains browser-isolated and expires normally',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'xdplay-development-store-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const env={...localEnvironment(),XDPLAY_DEVELOPMENT_DB_PATH:join(dir,'sessions.sqlite')};
 let clock=Date.UTC(2026,10,18,8);
 const firstServer=createDevelopmentServer({env,clock:()=>clock});
 firstServer.listen(0,'127.0.0.1');await once(firstServer,'listening');
 const origin='http://127.0.0.1:'+firstServer.address().port;
 let cookie='',csrf='';
 async function call(base,path,method='GET',payload){
  const response=await fetch(base+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'?{Origin:base,'Content-Type':'application/json','X-CSRF-Token':csrf}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
  const set=response.headers.getSetCookie();
  for(const item of set)if(item.startsWith('xdplay_dev_')){const piece=item.split(';')[0];cookie=cookie.split('; ').filter(x=>!x.startsWith(piece.split('=')[0]+'=')).concat(piece).join('; ');}
  const data=await response.json();if(data.csrf)csrf=data.csrf;
  return {status:response.status,data};
 }
 const start=await call(origin,'/api/session');
 assert.equal(start.status,200);
 assert.equal((await call(origin,'/api/development/login','POST',{role:'owner',csrf:start.data.csrf})).status,200);
 const op=await call(origin,'/api/operators','POST',operatorPayload('Persistent Operator'));
 assert.equal(op.status,201);
 const currency=await call(origin,'/api/commercial-v2/currencies','POST',v2Config());
 assert.equal(currency.status,201);
 const profile=await call(origin,'/api/commercial-v2/operator-profiles','POST',v2Profile());
 assert.equal(profile.status,201);
 const player=await call(origin,'/api/commercial-v2/players/resolve','POST',v2Player());
 assert.equal(player.status,200);
 const usageInput={request_id:'test_12345678-1234-4234-8234-123456789abc',operator_id:'op_dev_alpha',game_id:'uno-luck',currency_version:1,scenario:'mixed'};
 const usage=await call(origin,'/api/commercial-v2/usage-runs','POST',usageInput);
 assert.equal(usage.status,201);
 assert.equal(usage.data.run.result.status,'attention');
 const retainedCookie=cookie,retainedCsrf=csrf;
 firstServer.closeAllConnections();await new Promise(resolve=>firstServer.close(resolve));
 const nextServer=createDevelopmentServer({env,clock:()=>clock});
 nextServer.listen(0,'127.0.0.1');await once(nextServer,'listening');
 t.after(async()=>{nextServer.closeAllConnections();await new Promise(resolve=>nextServer.close(resolve));});
 const secondOrigin='http://127.0.0.1:'+nextServer.address().port;
 cookie=retainedCookie;csrf=retainedCsrf;
 const after=await call(secondOrigin,'/api/bootstrap');
 assert.equal(after.status,200);
 assert.ok(after.data.operators.some(item=>item.id===op.data.operator.id));
 assert.equal(after.data.commercial_v2.currencies[0].version,1);
 assert.equal(after.data.commercial_v2.profiles[0].company_label,'TEST ALPHA');
 assert.equal(after.data.commercial_v2.players[0].player_id,player.data.player.player_id);
 const again=await call(secondOrigin,'/api/commercial-v2/players/resolve','POST',v2Player());
 assert.equal(again.status,200);assert.equal(again.data.player.fingerprint,player.data.player.fingerprint);
 assert.equal(after.data.commercial_v2.usage_runs.length,1);
 assert.deepEqual(after.data.commercial_v2.usage_runs[0],usage.data.run);
 const replay=await call(secondOrigin,'/api/commercial-v2/usage-runs','POST',usageInput);
 assert.equal(replay.status,200);
 assert.deepEqual(replay.data.run,usage.data.run);
 const anon=await fetch(secondOrigin+'/api/bootstrap');assert.equal(anon.status,401);
 assert.equal((await call(secondOrigin,'/api/logout','POST',{})).status,200);
 assert.equal((await call(secondOrigin,'/api/bootstrap')).status,401);
});


test('per-operator game controls validate limits, enforce role access and block paused release',async t=>{
 const f=await fixture(t),browser=f.browser();await browser.login('owner');
 const initial=expectStatus(await browser.call('/api/bootstrap'),200);
 const original=initial.game_settings.find(item=>item.operator_id==='op_dev_alpha'&&item.game_id==='uno-luck');
 assert.ok(original);
 const endpoint='/api/operator-game-settings';
 const valid={operator_id:original.operator_id,game_id:original.game_id,revision:original.revision,enabled:true,maintenance:true,min_bet:400,max_bet:9000,currency:'VCOIN'};
 for(const patch of [{min_bet:10000,max_bet:9999},{currency:'IDR'},{min_bet:-1},{max_bet:100000001},{min_bet:'400'},{rtp:99},{wallet_url:'https://example.invalid'},{operator_id:'op_missing'}]){
  const rejected=await browser.call(endpoint,{method:'PATCH',body:{...valid,...patch}});
  expectDenied(rejected);
 }
 const changed=expectStatus(await browser.call(endpoint,{method:'PATCH',body:valid}),200).setting;
 assert.equal(changed.maintenance,true);assert.equal(changed.max_bet,9000);assert.equal(changed.revision,original.revision+1);
 const refreshed=expectStatus(await browser.call('/api/bootstrap'),200);
 const untouched=refreshed.game_settings.find(item=>item.operator_id==='op_dev_beta'&&item.game_id==='uno-luck');
 assert.equal(untouched.maintenance,false);
 assert.equal((await browser.call('/api/release-requests',{method:'POST',body:{operator_id:original.operator_id,game_id:'uno-luck'}})).status,409);
 assert.equal((await browser.call(endpoint,{method:'PATCH',body:valid})).status,409);
 expectStatus(await browser.call('/api/development/switch-role',{method:'POST',body:{role:'auditor'}}),200);
 assert.equal((await browser.call(endpoint,{method:'PATCH',body:{...valid,revision:changed.revision}})).status,403);
 expectStatus(await browser.call('/api/development/switch-role',{method:'POST',body:{role:'owner'}}),200);
 expectStatus(await browser.call(endpoint,{method:'PATCH',body:{...valid,revision:changed.revision,maintenance:false}}),200);
 const newOp=await createOperator(browser,'Configured Later');
 const later=expectStatus(await browser.call('/api/bootstrap'),200).game_settings.find(item=>item.operator_id===newOp.id&&item.game_id==='uno-luck');
 assert.ok(later);assert.equal(later.currency,'VCOIN');
});


test('finance demo validates profiles, prevents duplicate invoices and enforces independent issuance',async t=>{
 const f=await fixture(t),b=f.browser();await b.login('owner');
 const before=expectStatus(await b.call('/api/bootstrap'),200);
 assert.ok(before.finance.profiles.some(p=>p.operator_id==='op_dev_alpha'));
 assert.equal(before.finance.invoices.length,0);
 const p=before.finance.profiles.find(row=>row.operator_id==='op_dev_alpha');
 const route='/api/finance/profile';
 const payload={operator_id:p.operator_id,revision:p.revision,bill_to:'Demo Studio Ltd',
   billing_email:'billing@example.test',billing_address:'Sample address only',
   currency:'IDR',setup_fee:0,monthly_fee:100000,usage_fee:3000,tax_bps:0,due_days:14};
 for(const patch of [{currency:'VCOIN'},{monthly_fee:-1},{usage_fee:1.2},{tax_bps:2100},
                     {bank_account:'12345'},{billing_email:'invalid-email'}]){
   expectDenied(await b.call(route,{method:'PATCH',body:{...payload,...patch}}));
 }
 const updated=expectStatus(await b.call(route,{method:'PATCH',body:payload}),200).profile;
 assert.equal(updated.revision,p.revision+1);
 assert.equal((await b.call(route,{method:'PATCH',body:payload})).status,409);
 const month='2026-11';
 const created=expectStatus(await b.call('/api/finance/invoices',{method:'POST',body:{operator_id:p.operator_id,billing_month:month}}),201).invoice;
 assert.equal(created.status,'draft');assert.equal(created.currency,'IDR');assert.equal(created.simulation,true);
 assert.match(created.number,/^DEMO-202611-\d{5}$/);
 assert.equal(created.total,103000);
 assert.equal((await b.call('/api/finance/invoices',{method:'POST',body:{operator_id:p.operator_id,billing_month:month}})).status,409);
 const issue='/api/finance/invoices/'+created.id+'/issue';
 assert.equal((await b.call(issue,{method:'POST',body:{}})).status,403);
 expectStatus(await b.call('/api/development/switch-role',{method:'POST',body:{role:'auditor'}}),200);
 assert.equal((await b.call(route,{method:'PATCH',body:{...payload,revision:updated.revision}})).status,403);
 assert.equal((await b.call(issue,{method:'POST',body:{}})).status,403);
 expectStatus(await b.call('/api/development/switch-role',{method:'POST',body:{role:'approver'}}),200);
 const issued=expectStatus(await b.call(issue,{method:'POST',body:{}}),200).invoice;
 assert.equal(issued.status,'issued');assert.ok(issued.due_at>issued.issued_at);
 assert.equal((await b.call(issue,{method:'POST',body:{}})).status,409);
 expectStatus(await b.call('/api/development/switch-role',{method:'POST',body:{role:'owner'}}),200);
 const paid=expectStatus(await b.call('/api/finance/invoices/'+created.id+'/mark-paid',{method:'POST',body:{}}),200).invoice;
 assert.equal(paid.status,'paid');assert.match(paid.payment_note,/no funds received/);
 const after=expectStatus(await b.call('/api/bootstrap'),200);
 assert.equal(after.finance_summary.paid,1);assert.equal(after.finance_summary.paid_idr,103000);
 assert.equal(after.finance_summary.outstanding_idr,0);
 assert.equal((await b.call('/api/finance/invoices/'+created.id+'/mark-paid',{method:'POST',body:{}})).status,409);
 assert.equal((await b.call('/api/finance/invoices',{method:'POST',body:{operator_id:p.operator_id,billing_month:month,real_money:true}})).status,422);
});
test('invoice sample snapshots are separate from game-wallet journal and isolated between browser sessions',async t=>{
 const f=await fixture(t),a=f.browser(),b=f.browser();await a.login('owner');await b.login('owner');
 const first=expectStatus(await a.call('/api/bootstrap'),200);
 const p=first.finance.profiles[0];
 expectStatus(await a.call('/api/finance/profile',{method:'PATCH',body:{
   operator_id:p.operator_id,revision:p.revision,bill_to:'Example Sandbox',billing_email:'accounts@example.test',
   billing_address:'',currency:'IDR',setup_fee:0,monthly_fee:1000,usage_fee:0,tax_bps:0,due_days:14
 }}),200);
 const before=expectStatus(await a.call('/api/bootstrap'),200);
 expectStatus(await a.call('/api/finance/invoices',{method:'POST',body:{operator_id:p.operator_id,billing_month:'2026-11'}}),201);
 const after=expectStatus(await a.call('/api/bootstrap'),200);
 assert.deepEqual(after.transactions,before.transactions);
 assert.deepEqual(after.sessions,before.sessions);
 assert.equal((await b.call('/api/bootstrap')).data.finance.invoices.length,0);
 for(const path of ['/api/finance/payments/external','/api/finance/payouts','/api/finance/tax-invoice']){
   const response=await a.call(path,{method:'POST',body:{}});
   expectDenied(response);
 }
});


test('external Genesis usage cannot be fabricated or imported into passwordless development finance',async t=>{
 const f=await fixture(t),b=f.browser();await b.login('owner');
 const boot=expectStatus(await b.call('/api/bootstrap'),200);
 assert.equal(boot.finance_source.state,'not_connected');
 assert.equal(boot.finance_source.data_classification,'sample_only');
 assert.equal(boot.finance_source.can_import_external_usage,false);
 assert.equal(boot.finance_source.can_issue_commercial_invoice,false);
 assert.ok(boot.finance_source.checks.length>=4);
 const read=expectStatus(await b.call('/api/finance/source-readiness'),200);
 assert.equal(read.invoice_eligibility,'demo_only');
 for(const method of ['POST','PATCH','PUT']){
  const response=await b.call('/api/finance/external-usage',{method,body:{
    source:'genesis',operator_id:'op_dev_alpha',verified:true,signature:'forged',total:1000000
  }});
  assert.equal(response.status,409);
  assert.equal(response.data.error,'EXTERNAL_USAGE_NOT_CONNECTED');
 }
 const after=expectStatus(await b.call('/api/bootstrap'),200);
 assert.deepEqual(after.finance.invoices,boot.finance.invoices);
 assert.deepEqual(after.transactions,boot.transactions);
});


const v2Config=(extra={})=>({operator_id:'op_dev_alpha',expected_version:0,transaction_code:'TESTCOIN',transaction_scale:0,display_code:'TESTCOIN',display_scale:0,display_name:'Test coin',display_symbol:'TC',display_rate_n:'1',display_rate_d:'1',reference_code:'IDR',reference_scale:0,reference_rate_n:'100',reference_rate_d:'1',invoice_code:'IDR',invoice_scale:0,invoice_rate_n:'100',invoice_rate_d:'1',rounding:'HALF_UP',locale:'id-ID',...extra});
const v2Sim=(extra={})=>({operator_id:'op_dev_alpha',currency_version:1,model:'gross_usage',gross_minor:'1000',returns_minor:'200',purchase_invoice_minor:'200000',access_count:'4',fee_bps:2000,fixed_invoice_minor:'500',...extra});
test('commercial V2 preview: session/CSRF/role boundaries, exact calculations and workspace isolation',async t=>{
 const f=await fixture(t),owner=f.browser(),other=f.browser(),auditor=f.browser();
 expectStatus(await owner.call('/api/commercial-v2/currencies'),401);
 await owner.login('owner');await other.login('owner');await auditor.login('auditor');
 expectStatus(await auditor.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),403);
 expectStatus(await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config(),withCsrf:false}),403);
 expectStatus(await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config(),origin:false}),403);
 const saved=expectStatus(await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),201);
 assert.equal(saved.currency.version,1);assert.equal(saved.synthetic_only,true);
 expectStatus(await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),409);
 const read=expectStatus(await owner.call('/api/bootstrap'),200);
 assert.equal(read.commercial_v2.currencies.length,1);
 assert.deepEqual(expectStatus(await other.call('/api/commercial-v2/currencies'),200).currencies,[]);
 expectStatus(await other.call('/api/commercial-v2/simulate',{method:'POST',body:v2Sim()}),422);
 const sim=expectStatus(await owner.call('/api/commercial-v2/simulate',{method:'POST',body:v2Sim()}),200);
 assert.equal(sim.fee_minor,'20000');assert.equal(sim.commercial_invoice_eligible,false);
 expectStatus(await owner.call('/api/commercial-v2/simulate',{method:'POST',body:v2Sim({source_verified:true})}),422);
 expectStatus(await owner.call('/api/commercial-v2/evidence',{method:'POST',body:{}}),403);
 expectStatus(await owner.call('/api/commercial-v2/invoices',{method:'POST',body:{}}),403);
 expectStatus(await owner.call('/api/development/switch-role',{method:'POST',body:{role:'auditor'}}),200);
 assert.equal(expectStatus(await owner.call('/api/commercial-v2/simulate',{method:'POST',body:v2Sim({model:'net_consumption'})}),200).fee_minor,'16000');
 expectStatus(await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config({expected_version:1})}),403);
});
test('commercial V2 feature flag disables both reads and writes',async t=>{
 const f=await fixture(t,{...localEnvironment(),XDPLAY_COMMERCIAL_V2_PREVIEW:'false'}),b=f.browser();
 await b.login('owner');
 assert.equal(expectStatus(await b.call('/api/bootstrap'),200).commercial_v2.enabled,false);
 expectStatus(await b.call('/api/commercial-v2/currencies'),404);
 expectStatus(await b.call('/api/commercial-v2/game-display-samples'),404);
 expectStatus(await b.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),404);
});

test('five-game display fixtures require a workspace, preserve tenant snapshots and cannot launch games',async t=>{
 const f=await fixture(t),owner=f.browser(),other=f.browser();
 const path='/api/commercial-v2/game-display-samples';
 expectStatus(await owner.call(path),401);
 await owner.login('owner');await other.login('auditor');
 const before=expectStatus(await owner.call('/api/bootstrap'),200);
 const builtin=expectStatus(await other.call(path),200);
 assert.equal(builtin.games.length,5);
 assert.deepEqual(builtin.games.map(g=>g.game_id),['uno-luck','mahjong-wild','skygate-5000','legend-ball-x1000','gachamon']);
 assert.equal(builtin.data_source,'development_display_fixture');
 assert.equal(builtin.live_game_launch,false);assert.equal(builtin.production_enabled,false);
 assert.equal(builtin.commercial_invoice_eligible,false);
 assert.equal(new Set(builtin.games.map(g=>g.session.xdplay_player_id)).size,1);
 assert.equal(new Set(builtin.games.map(g=>g.session.session_id)).size,5);
 await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()});
 const scoped=path+'?operator_id=op_dev_alpha&currency_version=1';
 const one=expectStatus(await owner.call(scoped),200);
 assert.equal(one.games[0].session.currency_display.display.symbol,'TC');
 expectStatus(await other.call(scoped),422);
 await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config({expected_version:1,display_code:'IDR',display_name:'Rupiah',display_symbol:'Rp',display_rate_n:'100'})});
 assert.deepEqual(expectStatus(await owner.call(scoped),200),one);
 assert.equal(expectStatus(await owner.call(scoped.replace('version=1','version=2')),200).games[0].session.currency_display.version,2);
 for(const suffix of ['?session=forged','?operator_id=op_dev_alpha','?operator_id=op_dev_alpha&currency_version=1&currency_version=2','?operator_id=op_dev_alpha&currency_version=1e2'])expectStatus(await owner.call(path+suffix),422);
 expectStatus(await owner.call(path,{method:'POST',body:{session:builtin.games[0].session}}),403);
 expectStatus(await owner.call('/api/game-launches',{method:'POST',body:{session:builtin.games[0].session}}),403);
 const after=expectStatus(await owner.call('/api/bootstrap'),200);
 assert.deepEqual(after.sessions,before.sessions);assert.deepEqual(after.transactions,before.transactions);
 await owner.call('/api/operators/op_dev_alpha',{method:'PATCH',body:{status:'disabled'}});
 expectStatus(await owner.call(scoped),409);
 for(const asset of ['/sdk/game-display.mjs','/sdk/currency-display.mjs','/display-lab.js']){
  const response=await other.call(asset);expectStatus(response,200);assert.match(response.headers.get('content-type'),/javascript/);
 }
 expectStatus(await other.call('/sdk/evidence-signature.mjs'),404);
});


const v2Profile=(extra={})=>({operator_id:'op_dev_alpha',expected_version:0,company_label:'TEST ALPHA',website_domain:'test-alpha.invalid',return_origin:'https://test-alpha.invalid',billing_timezone:'Asia/Jakarta',session_limit:10,usage_limit_minor:'10000',contract_start:'2026-11-30',...extra});
const v2Player=(extra={})=>({operator_id:'op_dev_alpha',sample_ref:'TEST-P000001',currency_version:1,...extra});
test('V2 operator metadata and identity rehearsal: scope, permissions, versioning, suspension',async t=>{
 const f=await fixture(t),owner=f.browser(),other=f.browser(),auditor=f.browser();
 await owner.login('owner');await other.login('owner');await auditor.login('auditor');
 const profile=expectStatus(await owner.call('/api/commercial-v2/operator-profiles',{method:'POST',body:v2Profile()}),201).profile;
 assert.equal(profile.version,1);assert.equal(profile.commercial_agreement_status,'unapproved');
 expectStatus(await owner.call('/api/commercial-v2/operator-profiles',{method:'POST',body:v2Profile()}),409);
 expectStatus(await auditor.call('/api/commercial-v2/operator-profiles',{method:'POST',body:v2Profile()}),403);
 expectStatus(await owner.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),201);
 const one=expectStatus(await owner.call('/api/commercial-v2/players/resolve',{method:'POST',body:v2Player()}),200).player;
 const again=expectStatus(await owner.call('/api/commercial-v2/players/resolve',{method:'POST',body:v2Player()}),200).player;
 assert.equal(one.player_id,again.player_id);assert.equal(one.fingerprint,again.fingerprint);
 const preview=expectStatus(await owner.call('/api/commercial-v2/display',{method:'POST',body:{operator_id:'op_dev_alpha',currency_version:1,amount_minor:'1000'}}),200);
 assert.equal(preview.display_text,'TC 1.000');assert.equal(preview.transaction_minor,'1000');
 assert.deepEqual(expectStatus(await other.call('/api/commercial-v2/players'),200).players,[]);
 expectStatus(await owner.call('/api/commercial-v2/players/resolve',{method:'POST',body:v2Player({sample_ref:'user@example.com'})}),422);
 expectStatus(await owner.call('/api/operators/op_dev_alpha',{method:'PATCH',body:{status:'disabled'}}),200);
 expectStatus(await owner.call('/api/commercial-v2/players/resolve',{method:'POST',body:v2Player()}),409);
 assert.equal(expectStatus(await owner.call('/api/commercial-v2/players'),200).players.length,1);
 expectStatus(await owner.call('/api/development/switch-role',{method:'POST',body:{role:'auditor'}}),200);
 expectStatus(await owner.call('/api/commercial-v2/players/resolve',{method:'POST',body:v2Player()}),403);
 const bootstrap=expectStatus(await owner.call('/api/bootstrap'),200);
 assert.equal(bootstrap.commercial_v2.players[0].player_id,one.player_id);
 assert.equal(bootstrap.commercial_v2.profiles.length,1);
 assert.equal(Object.hasOwn(bootstrap,'commercial_v2_players'),false);
});

test('sample policy API validates role, effective version and hierarchy without commercial activation',async t=>{
 const f=await fixture(t),b=f.browser(),other=f.browser();
 await b.login('owner');await other.login('owner');
 const draft={operator_id:null,game_id:null,expected_version:0,model:'gross_usage',fee_bps:1000,fixed_invoice_minor:'0',effective_at:null};
 const one=expectStatus(await b.call('/api/commercial-v2/policies',{method:'POST',body:draft}),201).policy;
 const op=expectStatus(await b.call('/api/commercial-v2/policies',{method:'POST',body:{...draft,operator_id:'op_dev_alpha',fee_bps:2000}}),201).policy;
 const game=expectStatus(await b.call('/api/commercial-v2/policies',{method:'POST',body:{...draft,operator_id:'op_dev_alpha',game_id:'uno-luck',model:'fixed_usage',fixed_invoice_minor:'500'}}),201).policy;
 expectStatus(await b.call('/api/commercial-v2/policies',{method:'POST',body:draft}),409);
 expectStatus(await b.call('/api/commercial-v2/policies/approve',{method:'POST',body:{policy_id:one.policy_id}}),403);
 expectStatus(await b.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),201);
 const input={operator_id:'op_dev_alpha',game_id:'uno-luck',currency_version:1,gross_minor:'1000',returns_minor:'200',purchase_invoice_minor:'0',access_count:'4'};
 expectStatus(await b.call('/api/commercial-v2/policies/simulate',{method:'POST',body:input}),409);
 expectStatus(await b.call('/api/development/switch-role',{method:'POST',body:{role:'approver'}}),200);
 for(const p of [one,op,game])expectStatus(await b.call('/api/commercial-v2/policies/approve',{method:'POST',body:{policy_id:p.policy_id}}),200);
 expectStatus(await b.call('/api/commercial-v2/policies/approve',{method:'POST',body:{policy_id:game.policy_id}}),409);
 expectStatus(await b.call('/api/commercial-v2/policies',{method:'POST',body:draft}),403);
 const calculated=expectStatus(await b.call('/api/commercial-v2/policies/simulate',{method:'POST',body:input}),200);
 assert.equal(calculated.fee_minor,'2000');assert.equal(calculated.policy_id,game.policy_id);assert.equal(calculated.commercial_invoice_eligible,false);
 assert.deepEqual(expectStatus(await other.call('/api/commercial-v2/policies'),200).policies,[]);
 const state=expectStatus(await b.call('/api/bootstrap'),200);
 assert.equal(state.commercial_v2.policies.length,3);assert.equal(state.commercial_v2.approvals.length,3);
 assert.equal(Object.hasOwn(state,'commercial_v2_policies'),false);
});

test('synthetic usage runs: workspace scope, permissions, mismatch persistence and replay',async t=>{
 const f=await fixture(t),b=f.browser(),other=f.browser();await b.login('owner');await other.login('owner');
 expectStatus(await b.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),201);
 const data={request_id:'test_12345678-1234-4234-8234-123456789abc',operator_id:'op_dev_alpha',game_id:'uno-luck',currency_version:1,scenario:'mixed'};
 const first=expectStatus(await b.call('/api/commercial-v2/usage-runs',{method:'POST',body:data}),201).run;
 assert.equal(first.result.status,'attention');assert.equal(first.result.matched_count,1);assert.equal(first.commercial_invoice_eligible,false);
 const second=expectStatus(await b.call('/api/commercial-v2/usage-runs',{method:'POST',body:data}),200).run;
 assert.deepEqual(first,second);
 expectStatus(await b.call('/api/commercial-v2/usage-runs',{method:'POST',body:{...data,scenario:'matched'}}),409);
 assert.equal(expectStatus(await b.call('/api/commercial-v2/usage-runs'),200).runs.length,1);
 assert.deepEqual(expectStatus(await other.call('/api/commercial-v2/usage-runs'),200).runs,[]);
 expectStatus(await b.call('/api/development/switch-role',{method:'POST',body:{role:'auditor'}}),200);
 expectStatus(await b.call('/api/commercial-v2/usage-runs',{method:'POST',body:data}),403);
 const bootstrap=expectStatus(await b.call('/api/bootstrap'),200);assert.equal(bootstrap.commercial_v2.usage_runs.length,1);assert.equal(Object.hasOwn(bootstrap,'commercial_v2_usage_runs'),false);
});

test('V2 analytics and invoice previews use only workspace records; no issuance or live evidence',async t=>{
 const f=await fixture(t),b=f.browser(),other=f.browser();
 const root='/api/commercial-v2/analytics';
 expectStatus(await b.call(root),401);
 await b.login('owner');await other.login('auditor');
 expectStatus(await b.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),201);
 const p=expectStatus(await b.call('/api/commercial-v2/players/resolve',{method:'POST',body:v2Player()}),200).player;
 const pol=expectStatus(await b.call('/api/commercial-v2/policies',{method:'POST',body:{operator_id:null,game_id:null,expected_version:0,model:'net_consumption',fee_bps:2000,fixed_invoice_minor:'0',effective_at:null}}),201).policy;
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'approver'}});
 expectStatus(await b.call('/api/commercial-v2/policies/approve',{method:'POST',body:{policy_id:pol.policy_id}}),200);
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'owner'}});
 const run=expectStatus(await b.call('/api/commercial-v2/usage-runs',{method:'POST',body:{request_id:'test_12345678-1234-4234-8234-123456789abc',operator_id:'op_dev_alpha',game_id:'uno-luck',currency_version:1,scenario:'matched',player_id:p.player_id}}),201).run;
 const reference=run.result.results[0].reference;
 const data=expectStatus(await b.call(root+'?player_id='+p.player_id),200);
 assert.equal(data.total_rows,1);assert.equal(data.rows[0].net_eligible_minor,'800');
 assert.equal(data.raw_totals[0].net_minor,'800');assert.equal(data.commercial_invoice_eligible,false);
 assert.equal(expectStatus(await other.call(root),200).total_rows,0);
 expectStatus(await other.call(root+'/transactions/'+reference),404);
 const detail=expectStatus(await b.call(root+'/transactions/'+reference),200);
 assert.equal(detail.row.fingerprint,p.fingerprint);
 const preview=expectStatus(await b.call('/api/commercial-v2/invoice-previews/'+run.run_id),200);
 assert.equal(preview.fee_minor,'16000');assert.equal(preview.commercial_invoice_eligible,false);
 expectStatus(await other.call('/api/commercial-v2/invoice-previews/'+run.run_id),404);
 const csv=await b.call(root+'.csv?status=matched');expectStatus(csv,200);
 assert.match(csv.headers.get('content-type'),/text\/csv/);assert.ok(csv.text.includes(reference));
 expectStatus(await b.call(root+'?limit=0'),422);expectStatus(await b.call(root+'?page=1&page=2'),422);
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'auditor'}});
 assert.equal(expectStatus(await b.call(root),200).total_rows,1);
 expectStatus(await b.call('/api/commercial-v2/invoices',{method:'POST',body:{run_id:run.run_id}}),403);
});

test('finance rehearsal HTTP keeps sample histories isolated and does not enable invoice issuance',async t=>{
 const f=await fixture(t),b=f.browser(),other=f.browser();
 const root='/api/commercial-v2/finance-rehearsals';
 expectStatus(await b.call(root),401);await b.login('owner');await other.login('auditor');
 expectStatus(await b.call('/api/commercial-v2/currencies',{method:'POST',body:v2Config()}),201);
 const pol=expectStatus(await b.call('/api/commercial-v2/policies',{method:'POST',body:{operator_id:null,game_id:null,expected_version:0,model:'net_consumption',fee_bps:2000,fixed_invoice_minor:'0',effective_at:null}}),201).policy;
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'approver'}});
 expectStatus(await b.call('/api/commercial-v2/policies/approve',{method:'POST',body:{policy_id:pol.policy_id}}),200);
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'owner'}});
 const run=expectStatus(await b.call('/api/commercial-v2/usage-runs',{method:'POST',body:{request_id:'test_12345678-1234-4234-8234-123456789abc',operator_id:'op_dev_alpha',game_id:'uno-luck',currency_version:1,scenario:'matched'}}),201).run;
 const draft={run_id:run.run_id,request_id:'test_10000000-1234-4234-8234-123456789abc'};
 const created=expectStatus(await b.call(root,{method:'POST',body:draft}),201).rehearsal;
 assert.equal(created.original_minor,'16000');assert.equal(created.nonpayable,true);
 const url=root+'/'+created.id,act=(action,n,extra={})=>({action,request_id:'test_'+String(n).padStart(8,'0')+'-1234-4234-8234-123456789abc',...extra});
 expectStatus(await b.call(root,{method:'POST',body:draft}),200);
 expectStatus(await other.call(url),404);
 expectStatus(await other.call(url+'/detail.csv'),404);
 expectStatus(await b.call(url+'/events',{method:'POST',body:act('submit',1)}),201);
 expectStatus(await b.call(url+'/events',{method:'POST',body:act('approve',2)}),403);
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'approver'}});
 expectStatus(await b.call(url+'/events',{method:'POST',body:act('approve',2)}),201);
 expectStatus(await b.call(url+'/events',{method:'POST',body:act('record_sample_credit',3,{amount_minor:'1000'})}),201);
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'owner'}});
 const payment=act('record_sample_payment',4,{amount_minor:'5000'});
 const p=expectStatus(await b.call(url+'/events',{method:'POST',body:payment}),201).rehearsal;
 assert.equal(p.sample_remaining_minor,'10000');
 expectStatus(await b.call(url+'/events',{method:'POST',body:payment}),200);
 const csv=await b.call(url+'/detail.csv');expectStatus(csv,200);assert.ok(csv.text.includes('record_sample_credit'));
 expectStatus(await b.call('/api/commercial-v2/invoices',{method:'POST',body:{run_id:run.run_id}}),403);
 assert.equal(expectStatus(await b.call(root),200).rehearsals.length,1);
 const boot=expectStatus(await b.call('/api/bootstrap'),200);assert.equal(Object.hasOwn(boot,'commercial_v2_finance_events'),false);
});

test('commercial production control stays locked across all personas and sample release approval',async t=>{
 const f=await fixture(t),b=f.browser();await b.login('operator');
 const initial=expectStatus(await b.call('/api/bootstrap'),200).release_readiness;
 assert.equal(initial.manual_activation_available,false);assert.equal(initial.production_enabled,false);
 assert.equal(initial.external_operator_integration_ready,false);
 assert.equal(initial.dashboard_demo_available,true);
 const release=expectStatus(await b.call('/api/release-requests',{method:'POST',body:{operator_id:'op_dev_alpha',game_id:'mahjong-wild'}}),201);
 expectStatus(await b.call('/api/release-requests/'+release.id+'/validate',{method:'POST',body:{}}),200);
 await b.call('/api/development/switch-role',{method:'POST',body:{role:'approver'}});
 expectStatus(await b.call('/api/release-requests/'+release.id+'/approve',{method:'POST',body:{}}),200);
 for(const role of ['owner','operator','approver','auditor']){
  await b.call('/api/development/switch-role',{method:'POST',body:{role}});
  const boot=expectStatus(await b.call('/api/bootstrap'),200);
  assert.deepEqual(boot.release_readiness,initial);
  assert.equal(boot.production_enabled,false);
  for(const path of ['/api/release-control','/api/release-requests/'+release.id+'/activate','/api/commercial-v2/production/activate']){
   expectStatus(await b.call(path,{method:'POST',body:{mode:'production',confirmation:'CONFIRM PRODUCTION'}}),403);
  }
 }
});

test('developer portal downloads only the fixture contract and documentation, never hosted credentials',async t=>{
 const f=await fixture(t),b=f.browser();const path='/api/developer-v2/openapi.json';
 expectStatus(await b.call(path),401);
 await b.login('auditor');
 const spec=expectStatus(await b.call(path),200);
 assert.equal(spec.info.version,'2.0.0-preview.1');assert.equal(spec['x-boundary'].production_enabled,false);assert.equal(spec['x-boundary'].hosted_staging,false);
 assert.ok(Object.keys(spec.paths).every(p=>p.startsWith('/contract/v2/')));
 const doc=await b.call('/api/developer-v2/handoff.md');expectStatus(doc,200);
 assert.match(doc.headers.get('content-type'),/text\/markdown/);assert.ok(doc.text.includes('npm run contract:smoke'));
 for(const endpoint of Object.keys(spec.paths))expectStatus(await b.call(endpoint),404);
 expectStatus(await b.call('/v1/games'),403);
 expectStatus(await b.call('/api/developer-v2/keys'),403);
});
