import test from 'node:test';
import assert from 'node:assert/strict';
import {saveSampleCurrency} from '../development/commercial-v2.mjs';
import {runSampleUsage,sampleUsageRuns} from '../development/usage-v2.mjs';
import {reconcileSyntheticBatch} from '../sdk/reconciliation.mjs';
import {randomUUID} from 'node:crypto';
const op='op_dev_alpha',game='uno-luck';
function ws(){
 const w={operators:[{id:op,environment:'development',games:[game]}]};
 saveSampleCurrency(w,{operator_id:op,expected_version:0,transaction_code:'TESTCOIN',transaction_scale:0,display_code:'TESTCOIN',display_scale:0,display_name:'Test coin',display_symbol:'TC',display_rate_n:'1',display_rate_d:'1',reference_code:'IDR',reference_scale:0,reference_rate_n:'100',reference_rate_d:'1',invoice_code:'IDR',invoice_scale:0,invoice_rate_n:'100',invoice_rate_d:'1',locale:'id-ID',rounding:'HALF_UP'},1);
 return w;
}
const input=(scenario='matched',extra={})=>({request_id:'test_'+randomUUID(),operator_id:op,game_id:game,currency_version:1,scenario,...extra});
test('controlled independent fixture comparisons identify discrepancies and do not count pending/reversed/duplicates',()=>{
 const w=ws(),m=runSampleUsage(w,input('mixed'),2);
 assert.equal(m.result.status,'attention');assert.equal(m.result.matched_count,1);assert.equal(m.result.excluded_count,1);
 for(const code of ['MISSING_RECEIPT','DUPLICATE_RECEIPT','AMOUNT_MISMATCH','CURRENCY_MISMATCH','PENDING_EVIDENCE','UNEXPECTED_RECEIPT'])assert.ok(m.result.issues.some(i=>i.code===code),code);
 assert.deepEqual(m.result.matched_totals_by_currency,[{currency:'TESTCOIN',scale:0,count:1,gross_minor:'1000',returns_minor:'200',net_minor:'800'}]);
 assert.equal(m.commercial_invoice_eligible,false);
 for(const scenario of ['pending','reversed','duplicate','missing','unexpected']){
  const r=runSampleUsage(w,input(scenario),3);assert.equal(r.result.matched_count,0);
 }
 assert.equal(runSampleUsage(w,input('pending'),3).result.status,'pending');
});
test('request replay and versioned history never create duplicate sample usage',()=>{
 const w=ws(),req=input(),one=runSampleUsage(w,req,2),two=runSampleUsage(w,req,3);
 assert.deepEqual(one,two);assert.equal(sampleUsageRuns(w).length,1);
 assert.throws(()=>runSampleUsage(w,{...req,scenario:'amount'},4),/IDEMPOTENCY_CONFLICT/);
 assert.throws(()=>runSampleUsage(w,input('matched',{source_verified:true}),4),/INVALID_FIELDS/);
 assert.throws(()=>runSampleUsage(w,input('matched',{operator_id:'op_dev_other'}),4),/OPERATOR_NOT_FOUND/);
 const restored=JSON.parse(JSON.stringify(w));assert.deepEqual(runSampleUsage(restored,req,5),one);
});
test('exact sums, scope and duplicate identifiers are checked without mixing currencies',()=>{
 const row=(extra={})=>({id:'u1',reference:'ref1',operator_id:op,game_id:game,session_id:'ss1',currency:'TESTCOIN',scale:0,gross_minor:'9007199254740993',returns_minor:'1',state:'completed',synthetic_only:true,...extra});
 const a=row(),b=row({id:'u2',reference:'ref2',currency:'TESTALT',scale:2});
 const result=reconcileSyntheticBatch({operator_id:op,game_id:game,usage:[a,b],receipts:[{...a,id:'r1'},{...b,id:'r2'}]});
 assert.equal(result.matched_totals_by_currency.length,2);
 assert.equal(result.matched_totals_by_currency[0].net_minor,'9007199254740992');
 const bad=reconcileSyntheticBatch({operator_id:op,game_id:game,usage:[a,{...b,id:a.id}],receipts:[{...a,id:'r1'},{...b,id:'r2',operator_id:'op_dev_other'}]});
 assert.equal(bad.matched_count,0);assert.ok(bad.issues.some(i=>i.code==='DUPLICATE_ID'));assert.ok(bad.issues.some(i=>i.code==='SCOPE_MISMATCH'));
});
