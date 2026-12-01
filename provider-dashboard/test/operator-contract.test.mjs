import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {startContractSandbox,validateContractEnvironment} from '../development/operator-contract-sandbox.mjs';
import {contractHeaders,readContractFixture} from '../development/operator-contract-client.mjs';
import {contractPaths,contractFixture,contractOpenAPI,CONTRACT_VERSION} from '../development/operator-contract-spec.mjs';
const env={NODE_ENV:'test',XDPLAY_CONTRACT_TEST_ONLY:'true'};
test('local contract startup denies hosted and non-test configuration',()=>{
 assert.doesNotThrow(()=>validateContractEnvironment(env));
 for(const patch of [{NODE_ENV:'production'},{XDPLAY_CONTRACT_TEST_ONLY:'false'},{RAILWAY_PROJECT_ID:'fixture'},{CORE_ENVIRONMENT:'production'},{CORE_ENVIRONMENT:'preproduction'}])assert.throws(()=>validateContractEnvironment({...env,...patch}),/LOCAL_CONTRACT_FIXTURE_ONLY/);
});
test('read-only local signed fixture and published OpenAPI use the same exact JSON responses',async t=>{
 const f=await startContractSandbox({env});t.after(()=>f.close());
 assert.match(f.origin,/^http:\/\/127\.0\.0\.1:\d+$/);
 const spec=contractOpenAPI();
 assert.equal(spec.info.version,CONTRACT_VERSION);
 assert.deepEqual(Object.keys(spec.paths),contractPaths);
 for(const path of contractPaths){
  const r=await readContractFixture(f.origin,f.credential,path);
  assert.deepEqual(r,contractFixture(path));
  assert.deepEqual(r,spec.paths[path].get.responses['200'].content['application/json'].example);
  assert.equal(r.synthetic_only,true);assert.equal(r.production_enabled,false);assert.equal(r.commercial_invoice_eligible,false);
  assert.equal(r.live_game_launch,false);
 }
 assert.equal(contractFixture('/contract/v2/session-example').launch_url,null);
 assert.equal(contractFixture('/contract/v2/reconciliation-example').invoice_id,null);
 await assert.rejects(readContractFixture('https://example.invalid',f.credential,contractPaths[0]),/LOOPBACK_FIXTURE_ORIGIN_REQUIRED/);
});
test('HMAC scope, nonce replay, tampering, write denial and fixture isolation',async t=>{
 const now=Date.now(),f=await startContractSandbox({env,clock:()=>now});t.after(()=>f.close());
 const path=contractPaths[0],call=async(headers,route=path,method='GET')=>{const r=await fetch(f.origin+route,{method,headers});return {status:r.status,data:await r.json()};};
 const stamp=String(Math.floor(now/1000)),nonce='independent-test-nonce-001';
 const msg=['xdplay.contract.v2','contract-test',f.credential.audience,'GET',path,stamp,nonce,createHash('sha256').update('').digest('hex')].join('\n');
 const signature=createHmac('sha256',f.credential.secret).update(msg).digest('hex');
 const h={'X-SoftTech-Key':f.credential.key_id,'X-SoftTech-Version':'2','X-SoftTech-Environment':'contract-test','X-SoftTech-Audience':f.credential.audience,'X-SoftTech-Timestamp':stamp,'X-SoftTech-Nonce':nonce,'X-SoftTech-Signature':signature};
 assert.equal((await call({})).status,401);
 for(const extra of [{'X-SoftTech-Environment':'production'},{'X-SoftTech-Version':'1'},{'X-SoftTech-Audience':'wrong'},{'X-SoftTech-Key':'wrong'},{'X-SoftTech-Signature':'0'.repeat(64)},{'X-SoftTech-Timestamp':String(Number(stamp)-301)}])assert.equal((await call({...h,...extra})).status,401);
 assert.equal((await call(h,contractPaths[1])).status,401);
 assert.equal((await call({...h,Origin:'http://127.0.0.1'})).status,403);
 assert.equal((await call(h,path,'POST')).status,405);
 assert.equal((await call(h,'/v1/game-launches')).status,404);
 assert.equal((await call(h,path+'?unexpected=1')).status,404);
 assert.equal((await call(h)).status,200);
 assert.equal((await call(h)).data.error,'REPLAY_DETECTED');
 assert.equal((await call(contractHeaders(f.credential,path,{timestamp:stamp}))).status,200);
 const second=await startContractSandbox({env,clock:()=>now});t.after(()=>second.close());
 assert.equal((await fetch(second.origin+path,{headers:h})).status,401);
});
