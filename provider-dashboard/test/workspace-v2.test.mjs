import test from 'node:test';
import assert from 'node:assert/strict';
import {saveSampleCurrency} from '../development/commercial-v2.mjs';
import {saveSampleProfile,resolveSamplePlayer,displaySampleAmount,workspaceV2View} from '../development/workspace-v2.mjs';
const ws=()=>({operators:[{id:'op_dev_alpha',environment:'development',status:'enabled',games:['uno-luck']},{id:'op_dev_beta',environment:'development',status:'enabled',games:['skygate']}]});
const cfg=(extra={})=>({operator_id:'op_dev_alpha',expected_version:0,transaction_code:'TESTCOIN',transaction_scale:0,display_code:'TESTCOIN',display_scale:0,display_name:'Test Coin',display_symbol:'TC',display_rate_n:'1',display_rate_d:'1',reference_code:'IDR',reference_scale:0,reference_rate_n:'100',reference_rate_d:'1',invoice_code:'IDR',invoice_scale:0,invoice_rate_n:'100',invoice_rate_d:'1',rounding:'HALF_UP',locale:'id-ID',...extra});
const profile=(extra={})=>({operator_id:'op_dev_alpha',expected_version:0,company_label:'TEST ALPHA',website_domain:'test-alpha.invalid',return_origin:'https://test-alpha.invalid',billing_timezone:'Asia/Jakarta',session_limit:10,usage_limit_minor:'10000',contract_start:'2026-11-30',...extra});
const p=(extra={})=>({operator_id:'op_dev_alpha',sample_ref:'TEST-P000001',currency_version:1,...extra});
test('sample operator profile is versioned, isolated, synthetic and never activates a contract',()=>{
 const w=ws(),a=saveSampleProfile(w,profile(),100);
 assert.equal(a.version,1);assert.equal(a.commercial_agreement_status,'unapproved');assert.equal(a.integration_health,'not_connected');
 const b=saveSampleProfile(w,profile({expected_version:1,session_limit:20}),101);
 assert.equal(b.version,2);assert.equal(a.session_limit,10);assert.deepEqual(workspaceV2View(w).profiles,[a,b]);
 assert.throws(()=>saveSampleProfile(w,profile(),101),/STALE_VERSION/);
 for(const x of [{company_label:'Real company'},{website_domain:'example.com'},{return_origin:'https://example.com'},{billing_timezone:'invalid'},{contract_start:'2026-02-30'},{wallet_secret:'bad'}])assert.throws(()=>saveSampleProfile(w,profile({expected_version:2,...x}),102));
});
test('permanent synthetic identity survives display and transaction currency changes and JSON reload',()=>{
 const w=ws();saveSampleCurrency(w,cfg(),100);
 const a=resolveSamplePlayer(w,p(),101);
 saveSampleCurrency(w,cfg({expected_version:1,display_code:'IDR',display_symbol:'Rp',display_name:'Rupiah',display_rate_n:'100'}),102);
 const b=resolveSamplePlayer(w,p({currency_version:2}),103);
 assert.equal(a.player_id,b.player_id);assert.equal(a.fingerprint,b.fingerprint);assert.equal(b.legacy_aliases.length,1);
 saveSampleCurrency(w,cfg({expected_version:2,transaction_code:'TESTNEW',display_code:'TESTNEW'}),104);
 const restored=JSON.parse(JSON.stringify(w)),c=resolveSamplePlayer(restored,p({currency_version:3}),105);
 assert.equal(c.player_id,a.player_id);assert.equal(c.fingerprint,a.fingerprint);assert.equal(c.legacy_aliases.length,2);
 assert.equal(c.first_resolution_at,101);assert.equal(c.last_resolution_at,105);assert.deepEqual(c.currency_versions,[1,2,3]);
 assert.equal(restored.commercial_v2_players.length,1);
});
test('operator isolation, suspended lookup, and no personal reference ingestion',()=>{
 const w=ws();saveSampleCurrency(w,cfg(),1);saveSampleCurrency(w,cfg({operator_id:'op_dev_beta'}),1);
 const a=resolveSamplePlayer(w,p(),2),b=resolveSamplePlayer(w,p({operator_id:'op_dev_beta'}),2);
 assert.notEqual(a.player_id,b.player_id);assert.notEqual(a.fingerprint,b.fingerprint);
 for(const x of [{sample_ref:'person@example.com'},{sample_ref:'12345678'},{device_id:'abc'},{operator_id:'op_dev_missing'}])assert.throws(()=>resolveSamplePlayer(w,p(x),3));
 w.operators[0].status='disabled';
 assert.throws(()=>resolveSamplePlayer(w,p(),3),/OPERATOR_SUSPENDED/);
 assert.equal(workspaceV2View(w).players.length,2);
});
test('display rendering uses pinned versions, original units never mutate, large integer strings stay exact',()=>{
 const w=ws();saveSampleCurrency(w,cfg(),1);
 const input={operator_id:'op_dev_alpha',currency_version:1,amount_minor:'9007199254740993'};
 const a=displaySampleAmount(w,input);
 saveSampleCurrency(w,cfg({expected_version:1,display_code:'IDR',display_name:'Rupiah',display_symbol:'Rp',display_rate_n:'100'}),2);
 const b=displaySampleAmount(w,{...input,currency_version:2});
 assert.equal(a.transaction_minor,b.transaction_minor);assert.equal(a.display_minor,input.amount_minor);assert.equal(b.display_minor,'900719925474099300');
 assert.match(b.display_text,/^Rp /);assert.deepEqual(displaySampleAmount(w,input),a);
 assert.throws(()=>displaySampleAmount(w,{...input,amount_minor:1.1}));
});
