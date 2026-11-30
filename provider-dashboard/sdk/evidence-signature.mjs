import {createHash,createPublicKey,sign,verify} from 'node:crypto';
// Test statement signatures are distinct from existing HMAC v2 transport.
// Canonical JSON: sorted object keys, ordered arrays, safe integers only.
export function canonicalEvidence(value,depth=0){
 if(depth>12)throw Error('EVIDENCE_DEPTH');
 if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isSafeInteger(value))return String(value);
 if(Array.isArray(value))return '['+value.map(v=>canonicalEvidence(v,depth+1)).join(',')+']';
 if(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value)))return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalEvidence(value[k],depth+1)).join(',')+'}';
 throw Error('INVALID_CANONICAL_EVIDENCE');
}
export function evidenceDigest(value){return createHash('sha256').update(canonicalEvidence(value)).digest('hex');}
export function publicEvidenceKey(key){
 const k=key?.type==='public'?key:createPublicKey(key);
 if(k.asymmetricKeyType!=='ed25519')throw Error('ED25519_REQUIRED');
 return k;
}
export function evidenceKeyId(key){return createHash('sha256').update(publicEvidenceKey(key).export({type:'spki',format:'der'})).digest('hex');}
function message(purpose,payload){
 if(!['XDPLAY_SYNTHETIC_OPERATOR_V1','XDPLAY_SYNTHETIC_REPORT_V1'].includes(purpose))throw Error('INVALID_EVIDENCE_PURPOSE');
 const body=canonicalEvidence(payload);
 if(Buffer.byteLength(body)>512000)throw Error('EVIDENCE_SIZE_LIMIT');
 return Buffer.from(purpose+'\n'+body);
}
export function signEvidence(purpose,payload,key){
 if(key?.type!=='private'||key.asymmetricKeyType!=='ed25519')throw Error('ED25519_REQUIRED');
 return sign(null,message(purpose,payload),key).toString('base64url');
}
export function verifyEvidence(purpose,payload,signature,key){
 if(typeof signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(signature))return false;
 const bytes=Buffer.from(signature,'base64url');
 if(bytes.length!==64||bytes.toString('base64url')!==signature)return false;
 try{return verify(null,message(purpose,payload),publicEvidenceKey(key),bytes);}catch{return false;}
}
