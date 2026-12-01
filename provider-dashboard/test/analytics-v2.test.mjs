import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {saveSampleCurrency} from '../development/commercial-v2.mjs';
import {resolveSamplePlayer} from '../development/workspace-v2.mjs';
import {draftPolicy,approvePolicy} from '../development/policy-v2.mjs';
import {runSampleUsage} from '../development/usage-v2.mjs';
import {analyticsFilters,sampleAnalytics,transactionDetail,sampleAnalyticsCSV,csvCell,sampleInvoicePreview} from '../development/analytics-v2.mjs';
const op='op_dev_alpha',game='uno-luck';
const config=(extra={})=>({operator_id:op,expected_version:0,transaction_code:'TESTCOIN',transaction_scale:0,display_code:'TESTCOIN',display_scale:0,display_name:'Test coin',display_symbol:'TC',display_rate_n:'1',display_rate_d:'1',reference_code:'IDR',reference_scale:0,reference_rate_n:'100',reference_rate_d:'1',invoice_code:'IDR',invoice_scale:0,invoice_rate_n:'100',invoice_rate_d:'1',locale:'id-ID',rounding:'HALF_UP',...extra});
const req=(extra={})=>({request_id:'test_'+randomUUID(),operator_id:op,game_id:game,currency_version:1,scenario:'matched',...extra});
const f=(extra={})=>analyticsFilters(Object.entries(extra));
function fixture(){
 const w={operators:[{id:op,environment:'development',status:'enabled',games:[game,'mahjong-wild']},{id:'op_dev_beta',environment:'development',status:'enabled',games:[game]}]};
 saveSampleCurrency(w,config(),1);
 return w;
}
function policy(w,extra={}){
 const p=draftPolicy(w,{operator_id:null,game_id:null,expected_version:0,model:'net_consumption',fee_bps:2000,fixed_invoice_minor:'0',effective_at:null,...extra},'owner',2);
 approvePolicy(w,p.policy_id,'approver',3);return p;
}
test('analytics keeps reconciliation states, currency units, pagination and exact per-event snapshot valuations distinct',()=>{
 const w=fixture(),p=resolveSamplePlayer(w,{operator_id:op,sample_ref:'TEST-P000001',currency_version:1},2);
 const a=runSampleUsage(w,req({scenario:'mixed',player_id:p.player_id}),4);
 saveSampleCurrency(w,config({expected_version:1,transaction_code:'TESTALT',transaction_scale:2,display_code:'TESTALT',display_scale:2,reference_rate_n:'2',invoice_rate_n:'2'}),5);
 runSampleUsage(w,req({game_id:'mahjong-wild',currency_version:2}),6);
 const data=sampleAnalytics(w,f({limit:'1'}));
 assert.equal(data.total_rows,9);assert.equal(data.rows.length,1);
 assert.equal(data.status_counts.matched,2);assert.equal(data.raw_totals.length,2);
 assert.equal(data.by_game.length,2);assert.equal(data.attributed_players,1);
 assert.equal(data.reference_totals[0].net_minor,'81600');
 assert.equal(sampleAnalytics(w,f({player_id:p.player_id})).total_rows,8);
 assert.equal(sampleAnalytics(w,f({status:'pending'})).raw_totals.length,0);
 assert.equal(sampleAnalytics(w,f({q:a.run_id})).total_rows,8);
 assert.equal(sampleAnalytics(w,f({page:'20'})).rows.length,0);
 assert.equal(sampleAnalytics(w,f({from:'2026-01-01'})).total_rows,0);
 assert.equal(data.live_session_metrics,null);assert.equal(data.commercial_invoice_eligible,false);
 const matched=a.result.results.find(x=>x.status==='matched');
 const detail=transactionDetail(w,matched.reference);
 assert.equal(detail.row.player_id,p.player_id);assert.equal(detail.row.net_eligible_minor,'800');
 assert.equal(detail.operator_fixture_receipts.length,1);
 assert.throws(()=>transactionDetail(fixture(),matched.reference),/TRANSACTION_NOT_FOUND/);
 const csv=sampleAnalyticsCSV(w,f({status:'matched',limit:'1'}));
 assert.equal(csv.trim().split('\r\n').length,3);assert.ok(csv.includes(p.fingerprint));
 assert.equal(csvCell(' =SUM(1,2)'),"\"' =SUM(1,2)\"");
 assert.throws(()=>analyticsFilters([['page','1'],['page','2']]),/INVALID_FILTERS/);
 assert.throws(()=>f({from:'2026-02-30'}),/INVALID_DATE/);
 assert.throws(()=>f({limit:'0'}),/INVALID_PAGE/);
 assert.throws(()=>runSampleUsage(w,req({operator_id:'op_dev_beta',player_id:p.player_id}),7),/PLAYER_NOT_FOUND/);
});
test('nonpayable invoice previews require a clean run with a historical eligible policy and do not reprice old records',()=>{
 const w=fixture(),old=runSampleUsage(w,req(),1),p=policy(w);
 const run=runSampleUsage(w,req(),4);
 assert.equal(sampleInvoicePreview(w,run.run_id).fee_minor,'16000');
 assert.equal(sampleInvoicePreview(w,run.run_id).policy_id,p.policy_id);
 assert.throws(()=>sampleInvoicePreview(w,old.run_id),/HISTORICAL_POLICY_REQUIRED/);
 assert.throws(()=>sampleInvoicePreview(w,runSampleUsage(w,req({scenario:'mixed'}),4).run_id),/COMPLETE_MATCH_REQUIRED/);
 const later=draftPolicy(w,{operator_id:null,game_id:null,expected_version:1,model:'gross_usage',fee_bps:5000,fixed_invoice_minor:'0',effective_at:null},'owner',5);
 approvePolicy(w,later.policy_id,'approver',5);
 assert.equal(sampleInvoicePreview(JSON.parse(JSON.stringify(w)),run.run_id).fee_minor,'16000');
 const fixed=draftPolicy(w,{operator_id:op,game_id:game,expected_version:0,model:'fixed_usage',fee_bps:0,fixed_invoice_minor:'10',effective_at:null},'owner',6);
 approvePolicy(w,fixed.policy_id,'approver',6);
 assert.throws(()=>sampleInvoicePreview(w,runSampleUsage(w,req(),7).run_id),/SOURCE_EVIDENCE_UNAVAILABLE/);
 assert.equal(sampleInvoicePreview(w,run.run_id).commercial_invoice_eligible,false);
});
