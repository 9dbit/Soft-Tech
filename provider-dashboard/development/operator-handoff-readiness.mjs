// Read-only status of the Development preview boundary, not a live release
// assessment or a credential/activation API. No request can unlock production.
export function operatorHandoffReadiness(){
 return {
  environment:'development',scope:'synthetic_workspace_only',dashboard_demo_available:true,
  external_operator_integration_ready:false,production_enabled:false,manual_activation_available:false,
  activation_reason:'PROTECTED_EXTERNAL_QUALIFICATION_REQUIRED',
  requires_manual_protected_release:true,
  gates:[
   {id:'dashboard_demo',label:'Internal dashboard rehearsal',status:'available',detail:'Use synthetic, nonredeemable sample records only.'},
   {id:'operator_contract',label:'Operator contract and integration handoff',status:'partial',detail:'Versioned local fixture contract and developer handoff available; protected operator acceptance pending.'},
   {id:'hosted_staging',label:'Protected hosted staging',status:'not_verified',detail:'Independent authenticated services, TLS, storage and test credentials.'},
   {id:'native_adapters',label:'Five-game authenticated adapter qualification',status:'partial',detail:'Three native adapters have local QA; two games have UI-only QA. No hosted five-game qualification.'},
   {id:'external_operator',label:'Independent WeTube operator acceptance',status:'not_verified',detail:'Operator-owned test wallet and independently reconciled evidence.'},
   {id:'recovery',label:'Cloud storage and hosted recovery',status:'not_verified',detail:'Local encrypted recovery passed previously; actual R2 and Railway loss recovery require separate evidence.'},
   {id:'security_review',label:'Security, legal and compliance signoff',status:'not_verified',detail:'Independent external review and required lawful authorization.'},
   {id:'manual_signoff',label:'Named staff MFA and independent release approval',status:'not_verified',detail:'Protected release workflow only. Development personas cannot approve production.'}
  ]
 };
}
