import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {generateKeyPairSync} from 'node:crypto';
import {Core} from '../lib/core.mjs';
import {random,sha,signerV2} from '../lib/security.mjs';
import {startReferenceEvidenceGateway} from '../lib/evidence-v2-http-test.mjs';
import {createWalletServer} from '../../reference-wallet/server.mjs';
import {ReferenceEvidenceSource} from '../../reference-wallet/evidence-v2-test.mjs';
import {verifyEvidence} from '../sdk/evidence-signature.mjs';

const OP='op_v2test_refalpha',GAME='uno-luck',PLAYER='TEST-P000001';
const DEPLOY='xdplay-local-reference-qa';
async function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'xdplay-v2-ref-'));
 let now=Date.now();const clock=()=>now;
 const envW={NODE_ENV:'test',WALLET_V2_REFERENCE_TEST_ONLY:'true',WALLET_ENVIRONMENT:'sandbox',WALLET_DEPLOYMENT_ID:'refwallet-local-qa',WALLET_CORE_AUDIENCE:DEPLOY,WALLET_DB_PATH:join(dir,'operator.sqlite'),WALLET_MASTER_KEY:random(40),WALLET_ADMIN_TOKEN:random(40),WALLET_TEST_CONTROL_ENABLED:'true'};
 const {server,wallet}=createWalletServer({env:envW,clock});
 let core,gateway;
 t.after(async()=>{await gateway?.close();core?.close();server.closeAllConnections();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const env={NODE_ENV:'test',CORE_ENVIRONMENT:'sandbox',CORE_DEPLOYMENT_ID:DEPLOY,CORE_V2_IDENTITY_TEST_ONLY:'true',CORE_V2_EVIDENCE_TEST_ONLY:'true',CORE_V2_REFERENCE_TEST_ONLY:'true',CORE_V2_REFERENCE_WALLET_URL:origin+'/wallet',CORE_ALLOWED_WALLET_ORIGINS:origin,PANEL_SESSION_SECRET:random(40),CORE_DB_PATH:join(dir,'provider.sqlite'),UNO_PROVIDER_ORIGIN:'http://127.0.0.1:18001'};
 core=new Core({env,clock});
 const created=core.createOperator({name:'Synthetic Reference Alpha',games:[GAME],currency:'VCOIN',scale:0,wallet_mode:'seamless',wallet_url:origin+'/wallet',protocol_version:2,initial_minor:'0'},'test',{internal:true,id:OP});
 const credential=created.credential;
 core.run('UPDATE api_keys SET scopes_json=? WHERE id=?',JSON.stringify(['evidence:write','evidence:read']),credential.key_id);
 const admin=async(path,body)=>{const r=await fetch(origin+path,{method:'POST',headers:{authorization:'Bearer '+envW.WALLET_ADMIN_TOKEN,'content-type':'application/json'},body:JSON.stringify(body)});assert.ok(r.ok,'reference admin '+r.status);return r.json();};
 await admin('/admin/operators',{operator_id:OP,secret:created.wallet_signing_secret,currency:'VCOIN',scale:0,protocol_version:2});
 await admin('/admin/accounts',{operator_id:OP,player_ref:PLAYER,amount_minor:'10000'});
 const source=new ReferenceEvidenceSource(wallet),keys=generateKeyPairSync('ed25519'),reportKeys=generateKeyPairSync('ed25519');
 core.evidenceRehearsal.registerKey(OP,'operator',keys.publicKey);
 core.evidenceRehearsal.registerKey(OP,'provider_report',reportKeys.publicKey);
 core.identityRehearsal.saveDisplay(OP,{expected_version:0,transaction:{code:'VCOIN',scale:0},display:{code:'VCOIN',scale:0,rate:{numerator:'1',denominator:'1'},symbol:'TC'},locale:'en-US',rounding:'HALF_UP'});
 const policy=core.evidenceRehearsal.savePolicy(OP,{game_scope:'*',expected_version:0,effective_at:now,model:'net_consumption',fee_bps:2000,fixed_minor:'0',rate_n:'100',rate_d:'1',rounding:'HALF_UP'});
 gateway=await startReferenceEvidenceGateway(core);
 const call=async({method='POST',path='/test/v2/evidence/statements',packet,nonce=random(18),secret=credential.secret,keyId=credential.key_id,audience=DEPLOY,version='2',unsigned=false}={})=>{
  const body=packet===undefined?'':JSON.stringify(packet),sig=signerV2(secret,'softtech.v2','sandbox',audience,method,path,body,String(Math.floor(now/1000)),nonce);
  const headers=unsigned?{}:{'x-softtech-key':keyId,'x-softtech-version':version,'x-softtech-environment':'sandbox','x-softtech-audience':audience,'x-softtech-timestamp':sig.timestamp,'x-softtech-nonce':sig.nonce,'x-softtech-signature':sig.signature};
  if(method==='POST')headers['content-type']='application/json';
  const r=await fetch(gateway.origin+path,{method,headers,...(method==='POST'?{body}:{})});
  return {status:r.status,data:await r.json()};
 };
 return {get core(){return core;},get now(){return now;},wallet,source,keys,reportKeys,credential,policy,call,advance(){now+=10;},admin,env,async restartCore(){await gateway.close();gateway=null;core.close();core=new Core({env,clock});gateway=await startReferenceEvidenceGateway(core);}};
}
function launch(f){
 const c=f.core,l=c.createLaunch(c.operator(OP),{game_id:GAME,player_ref:PLAYER},random(20));
 const token=new URLSearchParams(new URL(l.launch_url).hash.slice(1)).get('softtech_launch');
 c.redeem({game:GAME},{token,request_id:'redeem-'+sha(token)});
 f.source.observeAccess({operator_id:OP,session_id:l.session_id,player_ref:PLAYER,game_id:GAME});
 return l;
}
const packet=(f,start)=>f.source.statement({operator_id:OP,game_id:GAME,period_start:start,period_end:f.now,privateKey:f.keys.privateKey,publicKey:f.keys.publicKey});
test('reference gate rejects hosted or nonloopback integration before DB open',()=>{
 const base={NODE_ENV:'test',CORE_ENVIRONMENT:'sandbox',CORE_V2_IDENTITY_TEST_ONLY:'true',CORE_V2_EVIDENCE_TEST_ONLY:'true',CORE_V2_REFERENCE_TEST_ONLY:'true',CORE_ALLOWED_WALLET_ORIGINS:'http://127.0.0.1:12345'};
 for(const extra of [{CORE_V2_REFERENCE_WALLET_URL:'https://example.org/wallet'},{CORE_V2_REFERENCE_WALLET_URL:'http://127.0.0.1:12345/other'},{CORE_V2_REFERENCE_WALLET_URL:'http://127.0.0.1:12345/wallet',RAILWAY_PROJECT_ID:'x'},{CORE_V2_REFERENCE_WALLET_URL:'http://127.0.0.1:12345/wallet',NODE_ENV:'production'}])
  assert.throws(()=>new Core({env:{...base,...extra}}),/local sandbox|loopback reference/);
});
test('independent reference wallet, authenticated evidence HTTP and ledger reconciliation survive restart',async t=>{
 const f=await fixture(t),start=f.now,s=launch(f);
 f.advance();
 const r=await f.core.reserve({game:GAME},{tenant_id:OP,session_id:s.session_id,round_ref:'test-ref-round-one',stake:'1000',max_payout:'1000'});
 f.advance();
 await f.core.settle({game:GAME},{tenant_id:OP,round_id:r.id,payout:'200',evidence:'synthetic-fixture'});
 f.advance();
 const reversed=await f.core.reserve({game:GAME},{tenant_id:OP,session_id:s.session_id,round_ref:'test-ref-round-two',stake:'300',max_payout:'300'});
 f.advance();
 await f.core.voidRound({game:GAME},{tenant_id:OP,round_id:reversed.id});
 f.advance();
 const p=packet(f,start),nonce=random(18);
 assert.notEqual(f.wallet.databasePath,f.core.databasePath);
 assert.equal(p.payload.rows.length,3);
 assert.equal(p.payload.rows.find(x=>x.reference===r.id).returns_minor,'200');
 assert.equal(p.payload.rows.find(x=>x.reference===reversed.id).state,'reversed');
 assert.equal((await f.call({packet:p,unsigned:true})).status,401);
 assert.equal((await f.call({packet:p,audience:'another-deployment'})).status,401);
 assert.equal((await f.call({packet:p,version:'1'})).status,401);
 const other=f.core.createOperator({name:'Another synthetic',games:[GAME],currency:'VCOIN',scale:0,protocol_version:2,initial_minor:'0'},'test',{internal:true,id:'op_v2test_other'}).credential;
 assert.equal((await f.call({packet:p,secret:other.secret,keyId:other.key_id})).status,403);
 const tamper={...p,payload:{...p.payload,rows:[]}};
 assert.equal((await f.call({packet:tamper})).data.error,'INVALID_STATEMENT_SIGNATURE');
 const first=await f.call({packet:p,nonce});assert.equal(first.status,201);
 assert.equal((await f.call({packet:p,nonce})).data.error,'REPLAY_DETECTED');
 assert.equal((await f.call({packet:p})).data.replayed,true);
 const id=first.data.statement_id,path='/test/v2/evidence/statements/'+id+'/latest-check';
 assert.equal((await f.call({method:'GET',path})).status,404);
 const balance=f.wallet.get('SELECT balance_minor FROM accounts WHERE operator_id=? AND player_ref=?',OP,PLAYER).balance_minor;
 assert.equal(balance,'9200');
 const check=f.core.evidenceRehearsal.reconcile(OP,id);
 assert.equal(check.status,'matched');assert.equal(check.matched_count,2);assert.equal(check.simulation_candidate_count,1);assert.equal(check.simulated_fee_by_policy[0].fee_minor,'16000');
 assert.equal(check.commercial_invoice_eligible,false);
 assert.equal(f.wallet.get('SELECT balance_minor FROM accounts WHERE operator_id=? AND player_ref=?',OP,PLAYER).balance_minor,balance);
 assert.equal(f.wallet.reconcile(OP).status,'matched');
 assert.equal(f.core.get('SELECT COUNT(*) n FROM v2_test_usage_journal').n,2);
 const report=await f.call({method:'GET',path});assert.equal(report.status,200);assert.equal(report.data.report.id,check.id);
 const signed=f.core.evidenceRehearsal.signedReport(OP,check.id,f.core.get("SELECT key_id FROM v2_test_evidence_keys WHERE operator_id=? AND role='provider_report'",OP).key_id,f.reportKeys.privateKey);
 assert.ok(verifyEvidence('XDPLAY_SYNTHETIC_REPORT_V1',signed.payload,signed.signature,f.reportKeys.publicKey));
 if(process.env.XDPLAY_QA_EXPORT==='1'){
  const out='qa-artifacts/xdplay-reference';mkdirSync(out,{recursive:true});
  writeFileSync(join(out,'reference-integration-proof.json'),JSON.stringify({notice:'Isolated nonredeemable synthetic reference wallet; no production trust or commercial invoice eligibility',separate_databases:true,operator_public_key:f.keys.publicKey.export({type:'spki',format:'pem'}),report_public_key:f.reportKeys.publicKey.export({type:'spki',format:'pem'}),statement:p,signed_report:signed,reference_reconciliation:f.wallet.reconcile(OP),reference_balance_minor:balance},null,2)+'\n',{mode:0o600});
 }
 const journal=f.core.get('SELECT * FROM v2_test_usage_journal LIMIT 1');
 assert.throws(()=>f.core.run('INSERT OR REPLACE INTO v2_test_usage_journal VALUES(?,?,?,?,?,?,?,?,?,?)',journal.usage_id,journal.operator_id,journal.game_id,journal.session_id,journal.event_kind,journal.transaction_ref,journal.currency_version,journal.policy_id,'{}',journal.created_at),/immutable/);
 await f.restartCore();
 assert.equal((await f.call({packet:p,nonce})).data.error,'REPLAY_DETECTED');
 assert.equal((await f.call({packet:p})).data.replayed,true);
 assert.equal(f.core.evidenceRehearsal.reconcile(OP,id).simulated_fee_by_policy[0].fee_minor,'16000');
 assert.equal(f.core.get('SELECT COUNT(*) n FROM v2_test_usage_journal').n,2);
 assert.equal(f.core.all('PRAGMA foreign_key_check').length,0);
 f.core.run('UPDATE api_keys SET scopes_json=? WHERE id=?',JSON.stringify(['evidence:read']),f.credential.key_id);
 assert.equal((await f.call({packet:p})).data.error,'SCOPE_DENIED');
});
test('pending reference receipt and missing provider acknowledgement block simulated fees',async t=>{
 const f=await fixture(t),start=f.now,s=launch(f);f.advance();
 const r=await f.core.reserve({game:GAME},{tenant_id:OP,session_id:s.session_id,round_ref:'test-ref-pending',stake:'100',max_payout:'100'});
 f.advance();
 const p=packet(f,start);
 assert.equal(p.payload.rows.find(x=>x.reference===r.id).state,'pending');
 const received=await f.call({packet:p});assert.equal(received.status,201);
 f.core.run("UPDATE wallet_ops SET status='unknown' WHERE operator_id=? AND round_id=? AND action='debit'",OP,r.id);
 const check=f.core.evidenceRehearsal.reconcile(OP,received.data.statement_id);
 assert.equal(check.status,'attention');assert.equal(check.simulation_candidate_count,0);
 assert.ok(check.issues.some(x=>x.code==='PENDING_EVIDENCE'));
 assert.ok(check.issues.some(x=>x.code==='PROVIDER_RECEIPT_MISMATCH'));
 assert.equal(check.commercial_invoice_eligible,false);
});
