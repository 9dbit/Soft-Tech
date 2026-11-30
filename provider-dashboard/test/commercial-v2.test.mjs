import test from 'node:test';
import assert from 'node:assert/strict';
import {saveSampleCurrency,getSampleCurrency,simulateSample,roundRational,formatMinor,convertMinor,validateCurrencyConfig} from '../development/commercial-v2.mjs';
const workspace=()=>({operators:[{id:'op_dev_alpha',environment:'development'},{id:'op_dev_beta',environment:'development'}]});
const config=(extra={})=>({operator_id:'op_dev_alpha',expected_version:0,transaction_code:'WTCOIN',transaction_scale:0,display_code:'WTCOIN',display_scale:0,display_name:'Coin',display_symbol:'C',display_rate_n:'1',display_rate_d:'1',reference_code:'IDR',reference_scale:0,reference_rate_n:'100',reference_rate_d:'1',invoice_code:'IDR',invoice_scale:0,invoice_rate_n:'100',invoice_rate_d:'1',rounding:'HALF_UP',locale:'id-ID',...extra});
const simulation=(extra={})=>({operator_id:'op_dev_alpha',currency_version:1,model:'gross_usage',gross_minor:'1000',returns_minor:'200',purchase_invoice_minor:'200000',access_count:'4',fee_bps:2000,fixed_invoice_minor:'500',...extra});
test('four hypothetical billing models use exact minor units',()=>{
 const w=workspace();saveSampleCurrency(w,config(),100);
 for(const [model,fee] of [['gross_usage','20000'],['net_consumption','16000'],['purchase_revenue','40000'],['fixed_usage','2000']]){
  const r=simulateSample(w,simulation({model}));assert.equal(r.fee_minor,fee);assert.equal(r.commercial_invoice_eligible,false);assert.equal(r.production_enabled,false);
 }
});
test('display updates cannot change historical fee or original transaction units',()=>{
 const w=workspace();saveSampleCurrency(w,config(),100);
 const before=simulateSample(w,simulation());
 saveSampleCurrency(w,config({expected_version:1,display_code:'IDR',display_name:'Rupiah',display_symbol:'Rp',display_rate_n:'100',display_rate_d:'1'}),101);
 const after=simulateSample(w,simulation({currency_version:2}));
 assert.equal(after.fee_minor,before.fee_minor);assert.equal(after.gross_minor,before.gross_minor);
 assert.equal(after.display_gross_minor,'100000');assert.equal(before.display_gross_minor,'1000');
 assert.deepEqual(simulateSample(w,simulation()),before);
});
test('operator isolation, optimistic versions, and immutable history',()=>{
 const w=workspace();saveSampleCurrency(w,config(),100);
 assert.throws(()=>getSampleCurrency(w,'op_dev_beta',1),/CURRENCY_CONFIG_REQUIRED/);
 saveSampleCurrency(w,config({operator_id:'op_dev_beta',transaction_code:'TESTUSD',display_code:'TESTUSD',reference_code:'USD',reference_rate_n:'1',invoice_code:'USD',invoice_rate_n:'1'}),100);
 assert.equal(getSampleCurrency(w,'op_dev_beta',1).invoice.code,'USD');
 assert.equal(getSampleCurrency(w,'op_dev_alpha',1).invoice.code,'IDR');
 assert.throws(()=>saveSampleCurrency(w,config(),101),/STALE_VERSION/);
 assert.throws(()=>saveSampleCurrency(w,config({expected_version:1}),99),/INVALID_EFFECTIVE_DATE/);
});
test('fractional conversion and percentage are rounded exactly once',()=>{
 const w=workspace();
 saveSampleCurrency(w,config({reference_rate_n:'1',reference_rate_d:'3',invoice_rate_n:'1',invoice_rate_d:'3'}),1);
 assert.equal(simulateSample(w,simulation({gross_minor:'5',returns_minor:'0',fee_bps:3000})).fee_minor,'1');
 assert.equal(roundRational(5n,2n,'HALF_EVEN'),2n);
 assert.equal(roundRational(7n,2n,'HALF_EVEN'),4n);
 assert.equal(roundRational(5n,2n,'DOWN'),2n);
 assert.equal(roundRational(5n,2n,'HALF_UP'),3n);
 assert.equal(convertMinor('9007199254740993',{rate:{numerator:'100',denominator:'1'}},'HALF_UP'),'900719925474099300');
});
test('strict input validation rejects invalid amounts, inconsistent currencies and evidence injection',()=>{
 const w=workspace();saveSampleCurrency(w,config(),1);
 for(const patch of [{gross_minor:'1.5'},{gross_minor:10},{gross_minor:'-1'},{gross_minor:'001'},{returns_minor:'1001'},{fee_bps:10001},{model:'unknown'},{commercial_invoice_eligible:true},{source_verified:true},{currency_version:99}])assert.throws(()=>simulateSample(w,simulation(patch)));
 for(const patch of [{invoice_rate_d:'0'},{invoice_rate_n:'1.5'},{invoice_scale:9},{invoice_rate_n:'99'},{display_symbol:'\n'},{locale:'invalid_locale'},{secret:'x'}])assert.throws(()=>validateCurrencyConfig(config(patch)));
});
test('large amounts format without conversion to Number',()=>{
 assert.equal(formatMinor('900719925474099301',{code:'USD',scale:2},'en-US','$'),'$ 9,007,199,254,740,993.01');
});
