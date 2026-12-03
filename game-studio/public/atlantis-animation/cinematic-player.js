/* Shared raster canvas player used by the runtime and the animation workbench. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.XDCinematic=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const model=typeof module==='object'&&module.exports?require('./animation-model.js'):root.XDAnimationModel;
  class TextureCache {
    constructor({budget=40*1024*1024,load}={}){this.budget=budget;this.entries=new Map();this.bytes=0;this.loadImage=load||this.browserLoad;}
    async browserLoad(url,page){
      const response=await fetch(url,{cache:'force-cache',signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('Animation texture unavailable');
      const bytes=await response.arrayBuffer();if(bytes.byteLength!==page.bytes)throw Error('Texture size mismatch');
      if(root.crypto?.subtle){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==page.sha256)throw Error('Texture checksum mismatch');}
      const blob=new Blob([bytes],{type:'image/webp'});
      if(root.createImageBitmap)return createImageBitmap(blob);
      return new Promise((resolve,reject)=>{const image=new Image(),uri=URL.createObjectURL(blob);image.onload=()=>{URL.revokeObjectURL(uri);resolve(image);};image.onerror=()=>{URL.revokeObjectURL(uri);reject(Error('Image decoding failed'));};image.src=uri;});
    }
    async acquire(url,page){
      let e=this.entries.get(url);
      if(e){e.refs++;e.used=Date.now();return e.promise;}
      const bytes=page.width*page.height*4;if(bytes>this.budget)throw Error('Texture exceeds memory budget');
      this.evict(bytes);if(this.bytes+bytes>this.budget)throw Error('Texture budget is busy');
      e={bytes,refs:1,used:Date.now(),image:null};this.entries.set(url,e);this.bytes+=bytes;
      e.promise=Promise.resolve().then(()=>this.loadImage(url,page)).then(image=>{if(this.entries.get(url)!==e){image.close?.();throw Error('Texture released');}e.image=image;return image;}).catch(error=>{if(this.entries.get(url)===e){this.bytes-=bytes;this.entries.delete(url);}throw error;});return e.promise;
    }
    release(url){const e=this.entries.get(url);if(e)e.refs=Math.max(0,e.refs-1);}
    evict(required=0){for(const [url,e]of [...this.entries].sort((a,b)=>a[1].used-b[1].used)){if(this.bytes+required<=this.budget)break;if(!e.refs){e.image?.close?.();this.entries.delete(url);this.bytes-=e.bytes;}}}
    clear(){for(const e of this.entries.values())e.image?.close?.();this.entries.clear();this.bytes=0;}
  }
  class Player {
    constructor({manifest,base='animations/',quality='HIGH',cache,now=()=>performance.now(),raf=fn=>requestAnimationFrame(fn),caf=id=>cancelAnimationFrame(id)}={}){
      this.manifest=model.validateManifest(manifest);this.base=base;this.quality=quality;this.cache=cache||new TextureCache({budget:model.QUALITIES[quality].memory});this.now=now;this.raf=raf;this.caf=caf;this.instances=new Map();this.pool=[];this.pending=new Map();this.frame=null;this.hidden=false;this.reduced=false;this.serial=0;this.destroyed=false;this.metrics={started:0,completed:0,dropped:0,duplicates:0,errors:0,peak:0,frames:0};
    }
    async play(key,host,assetId,options={}){
      if(this.destroyed||this.hidden||this.reduced||this.quality==='BATTERY_SAVER'||!host)return false;
      const active=this.instances.get(key)||this.pending.get(key);
      if(active&&(options.interruption==='ignore'||options.interruption==='finish'||(active.priority||0)>(options.priority||0))){this.metrics.duplicates++;return false;}
      this.stop(key);
      if(this.instances.size+this.pending.size>=model.QUALITIES[this.quality].instances){this.metrics.dropped++;return false;}
      const asset=this.manifest.assets.find(a=>a.id===assetId&&a.qualityStatus==='approved');if(!asset)return false;
      const variant=model.selectVariant(asset,options.quality||this.quality);const token=++this.serial;
      const job={token,priority:options.priority||0};this.pending.set(key,job);
      const urls=variant.pages.map(p=>this.base+p.file+'?v='+this.manifest.version);let images;
      try{images=await Promise.all(urls.map((url,i)=>this.cache.acquire(url,variant.pages[i])));}
      catch{urls.forEach(url=>this.cache.release(url));if(this.pending.get(key)===job)this.pending.delete(key);this.metrics.errors++;return false;}
      if(this.pending.get(key)!==job||this.hidden||this.reduced||this.destroyed){urls.forEach(url=>this.cache.release(url));return false;}
      this.pending.delete(key);
      const canvas=this.pool.pop()||host.ownerDocument.createElement('canvas');canvas.hidden=false;canvas.style.visibility='hidden';canvas.style.opacity='1';canvas.style.transform='';canvas.width=variant.frameWidth;canvas.height=variant.frameHeight;
      canvas.className='xd-cinematic-sprite';canvas.setAttribute('aria-hidden','true');canvas.dataset.assetId=asset.id;
      Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',mixBlendMode:options.blendMode||asset.blendMode,zIndex:String(options.z??4),transformOrigin:(options.pivot||asset.pivot).map(v=>v*100+'%').join(' ')});
      host.append(canvas);const ctx=canvas.getContext('2d');if(!ctx){canvas.remove();urls.forEach(url=>this.cache.release(url));return false;}
      const instance={asset,variant,images,urls,canvas,ctx,host,options,priority:job.priority,start:this.now()+(options.delayMs||0),last:-1};this.instances.set(key,instance);this.metrics.started++;this.metrics.peak=Math.max(this.metrics.peak,this.instances.size);this.schedule();return true;
    }
    schedule(){if(this.frame===null&&!this.hidden&&!this.destroyed&&this.instances.size)this.frame=this.raf(time=>{this.frame=null;this.tick(time);this.schedule();});}
    tick(time){
      for(const [key,i] of this.instances){
        if(i.host.isConnected===false){this.stop(key);continue;}
        const elapsed=time-i.start;if(elapsed<0){i.canvas.style.visibility='hidden';continue;}
        const duration=i.options.durationMs||i.asset.durationMs;if(!i.options.loop&&elapsed>=duration){this.metrics.completed++;this.stop(key);continue;}
        const fps=model.QUALITIES[this.quality].fps;if(!fps||time-(i.drawnAt||0)<1000/fps-1)continue;i.drawnAt=time;
        const state=i.options.track?model.sample(i.options.track,elapsed):{opacity:1,x:0,y:0,scale:1,rotation:0,visible:1};
        i.canvas.style.visibility=state.visible>.5?'visible':'hidden';i.canvas.style.opacity=String(state.opacity*(i.options.intensity??1));i.canvas.style.transform=`translate(${state.x}px,${state.y}px) scale(${state.scale}) rotate(${state.rotation}deg)`;
        const index=model.frameAt(i.asset,elapsed,i.options.speed||1,!!i.options.loop);if(index===i.last)continue;i.last=index;const f=i.variant.frames[index];i.ctx.clearRect(0,0,i.canvas.width,i.canvas.height);i.ctx.drawImage(i.images[f.page],f.x,f.y,f.w,f.h,0,0,i.canvas.width,i.canvas.height);if(i.asset.kind==='character')i.host.classList?.add('xd-character-active');this.metrics.frames++;
      }
    }
    stop(key){this.pending.delete(key);const i=this.instances.get(key);if(i){i.canvas.remove();i.canvas.width=1;i.canvas.height=1;if(!this.destroyed&&this.pool.length<model.QUALITIES[this.quality].instances)this.pool.push(i.canvas);i.urls.forEach(url=>this.cache.release(url));this.instances.delete(key);if(i.asset.kind==='character'&&![...this.instances.values()].some(a=>a.host===i.host&&a.asset.kind==='character'))i.host.classList?.remove('xd-character-active');}if(!this.instances.size&&this.frame!==null){this.caf(this.frame);this.frame=null;}}
    stopAll(){for(const key of [...this.instances.keys(),...this.pending.keys()])this.stop(key);}
    setPolicy({quality=this.quality,hidden=this.hidden,reduced=this.reduced}={}){if(!model.QUALITIES[quality])quality='HIGH';const changed=quality!==this.quality||hidden!==this.hidden||reduced!==this.reduced;this.quality=quality;this.hidden=hidden;this.reduced=reduced;if(changed){this.stopAll();if(quality==='BATTERY_SAVER'||reduced)this.pool.length=0;this.cache.budget=model.QUALITIES[quality].memory;this.cache.evict();}}
    stats(){return {...this.metrics,active:this.instances.size,pending:this.pending.size,memoryBytes:this.cache.bytes,pooled:this.pool.length,quality:this.quality};}
    destroy(){this.destroyed=true;this.stopAll();this.pool.length=0;this.cache.clear();}
  }
  return Object.freeze({Player,TextureCache});
});
