// Start-up and upkeep times in the software renderer.
//   node tools/startup.mjs [file] [modes] [--size 240x150] [--q 0|1|2] [--lab sky] [--cap 300] [--moves jump,sun,...]
// modes (comma list, default boot):
//   boot  first picture, first full sample, all light, view done, restarts, and when each program was built / first drawn
//   prog  per program, built one after the other: source and translated size, size with every call inlined, compile+link ms, first draw ms
//   move  after a camera jump, a sun change, a sky preset and a new world: how long until refining runs, and what each upkeep part took
// Milliseconds are only good as A/B in one session (software GL: the CPU does the GPU's work, so shares differ from a real card).
import {launch,open} from './lab.mjs';import fs from 'fs';import os from 'os';import path from 'path';
const A=process.argv.slice(2),opt=(n,d)=>{const i=A.indexOf('--'+n);if(i<0)return d;const v=A[i+1];A.splice(i,2);return v};
const [w,h]=opt('size','240x150').split('x').map(Number),q=+opt('q',1),lab=opt('lab',''),cap=+opt('cap',400),MV=opt('moves','jump,sun,sky,world').split(','),src=opt('src',''),top=+opt('top',14);
const file=A[0]||new URL('../index.html',import.meta.url).pathname,modes=(A[1]||'boot').split(',');
const HOOK='window.__mesa={bench',DONE="(typeof viewDone==='function'?viewDone():refineScale>=1&&accN>=refineTarget())";
const NAMES="{P_BAKE,P_LIVEB,P_LIVE,P_DISP,P_PREB,P_PRE,P_SHAD,P_SCENEB,P_SCENE,P_CMAP0:P_CMAP[0],P_CMAP1:P_CMAP[1],P_CMAP2:P_CMAP[2],P_GIR,P_GIG,P_GIF,P_REPRO,P_RCAS,P_BLOOM,P_PICK,P_POST,P_CNOISE0:P_CNOISE[0],...(typeof P_SPEC!=='undefined'&&P_SPEC?{P_SPEC}:{})}";
const browser=await launch();const f=v=>v==null?'-':(v/1000).toFixed(1);
async function page(edit){let s=fs.readFileSync(file,'utf8');if(!s.includes(HOOK))throw new Error('no hook');s=edit(s);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mesast-')),t=path.join(dir,'index.html');fs.writeFileSync(t,s);
  const p=await browser.newPage({viewport:{width:w,height:h}});p.on('pageerror',e=>console.log('PAGEERR',e.message));p.on('console',m=>{if(/error|warning/.test(m.type())&&!/ReadPixels|ERR_FAILED|GPU stall/.test(m.text()))console.log('  !',m.text().slice(0,300))});
  await p.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());await p.goto('file://'+t,{waitUntil:'commit'});await p.waitForFunction(()=>window.__get,null,{timeout:300000});
  p.done=async()=>{await p.close();fs.rmSync(dir,{recursive:true,force:true})};return p}
/* a watcher that runs after every frame and notes when things first become true, and every time refining starts over */
const WATCH=`window.__get=n=>eval(n);window.__t={ev:{},prog:{},restarts:0,samples:0,frames:0};{const T=__t;let last=0,ls=1;const mark=(k,v)=>{if(v&&T.ev[k]==null)T.ev[k]=performance.now()};
  const w=()=>{requestAnimationFrame(w);T.frames++;const N=${NAMES};for(const k in N){const P=N[k],r=T.prog[k]||(T.prog[k]={});if(P.st===2&&r.built==null)r.built=performance.now();if(P.used&&r.used==null)r.used=performance.now()}
    mark('picture',boot.pic);mark('bake',bakeOK);mark('shadows',shadOK);mark('clouds',cloudReady());mark('cloudmap',cm.ok);mark('bounce',giReady());mark('built',boot.main());
    mark('light',bakeOK&&shadowReady()&&giReady()&&cm.ok&&cloudReady());
    if(accN>0)mark('sample1',refineScale>=1);if(accN<last&&!(ls<1&&refineScale>ls))T.restarts++;if(accN>last)T.samples+=accN-last;last=accN;ls=refineScale;
    mark('done',${DONE}&&T.ev.light!=null&&accN>0)};requestAnimationFrame(w)}\n`;
if(modes.includes('boot')){
  const p=await page(s=>s.replace(HOOK,`S.render.quality=${q};${lab?`openLab('${lab}');`:''}\n`+WATCH+HOOK));
  await p.waitForFunction(()=>__t.ev.done!=null,null,{timeout:cap*1000,polling:200}).catch(()=>console.log('  (stopped after '+cap+' s)'));
  const r=await p.evaluate(()=>({...__t,left:__get('thumbQueue.length'),n:__get('accN'),m:__get('refineTarget()')}));
  console.log(`BOOT ${path.basename(file)} ${w}x${h} q${q}${lab?' lab '+lab:''}  (s from page open)`);
  console.log(['picture','bake','shadows','clouds','cloudmap','bounce','light','built','sample1','done'].map(k=>k+' '+f(r.ev[k])).join('  '));
  console.log(`samples ${r.samples}, restarts ${r.restarts}, frames ${r.frames}, thumbs left ${r.left}, at ${r.n}/${r.m}`);
  console.log(Object.entries(r.prog).sort((a,b)=>(a[1].built??1e9)-(b[1].built??1e9)).map(([k,v])=>`${k} ${f(v.built)}/${f(v.used)}`).join('  '));await p.done()}
/* Size once every call is inlined, as Metal and most GPU compilers do it. The driver's translation is a SPIR-V listing here: functions are
   counted in instructions, and named by matching them, in order, with the functions of the preprocessed source that main() can reach. */
export function preprocess(t){const D={},out=[],st=[];const live=()=>st.every(x=>x.on);t=t.replace(/\/\*[\s\S]*?\*\//g,m=>m.includes('\n')?'\n'.repeat(m.split('\n').length-1):' ').replace(/\/\/.*/g,'');
  const ev=e=>{e=e.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g,(m,a,b)=>(a||b) in D?'1':'0').replace(/[A-Za-z_]\w*/g,n=>n in D&&D[n]!==''?D[n]:'0');return !!eval(e)};
  for(const l of t.split('\n')){const m=l.match(/^\s*#\s*(\w+)\s*(.*)$/);if(!m){if(live())out.push(l);continue}const [,k,r]=m;
    if(k==='ifdef'||k==='ifndef'||k==='if'){const v=live()&&(k==='if'?ev(r):(r.trim() in D)===(k==='ifdef'));st.push({on:v,was:v,p:live()})}
    else if(k==='elif'){const x=st.at(-1);x.on=!x.was&&x.p&&ev(r);x.was||=x.on}else if(k==='else'){const x=st.at(-1);x.on=!x.was&&x.p;x.was=true}
    else if(k==='endif')st.pop();else if(live()&&k==='define'){const q=r.match(/^(\w+)\s*(.*)$/);D[q[1]]=/^\(/.test(r.slice(q[1].length))?'':q[2]}else if(live()&&k==='undef')delete D[r.trim()]}
  return out.join('\n')}
export function inlined(tr,src){const W=new Uint32Array((tr.match(/0x[0-9A-F]{8}/g)||[]).map(Number)),fn=[];let cur=null;
  for(let i=5;i<W.length;){const n=W[i]>>>16,op=W[i]&65535;if(!n)break;if(op===54)fn.push(cur={id:W[i+2],n:0,c:[]});else if(op===56)cur=null;else if(cur){if(op===57)cur.c.push(W[i+3]);cur.n++}i+=n}
  const by=new Map(fn.map(f=>[f.id,f])),memo=new Map(),size=f=>{if(!memo.has(f)){memo.set(f,0);memo.set(f,f.n+f.c.reduce((a,c)=>a+(by.has(c)?size(by.get(c)):0),0))}return memo.get(f)};
  const called=new Set(fn.flatMap(f=>f.c)),main=fn.filter(f=>!called.has(f.id)).sort((a,b)=>size(b)-size(a))[0];if(!main)return {total:0,own:0,top:[]};
  const cnt=new Map(),walk=(f,k)=>{for(const c of f.c){const g=by.get(c);if(!g)continue;cnt.set(g,(cnt.get(g)||0)+k);walk(g,k)}};walk(main,1);
  /* names */
  const P=preprocess(src.replace(/^#version.*\n/,'')),B={},ord=[],re=/(?:^|[;}\n])\s*(?:void|float|int|uint|bool|u?vec[234]|ivec[234]|mat[234]|Mat)\s+(\w+)\s*\([^;{}()]*\)\s*\{/g;let m;
  while((m=re.exec(P))){let d=1,i=re.lastIndex;while(d&&i<P.length){const c=P[i++];if(c==='{')d++;else if(c==='}')d--}B[m[1]]=P.slice(re.lastIndex,i);ord.push(m[1]);re.lastIndex=i-1}
  const see=new Set(),go=n=>{if(see.has(n)||!(n in B))return;see.add(n);for(const c of B[n].matchAll(/\b(\w+)\s*\(/g))go(c[1])};go('main');const names=ord.filter(n=>see.has(n)),used=fn.filter(f=>f===main||cnt.has(f)),_=names.length===used.length-1&&names.push('(globals)'),same=names.length===used.length;
  return {total:size(main),own:used.reduce((a,f)=>a+f.n,0),named:same,top:used.map((f,i)=>[same?names[i]:'%'+f.id,cnt.get(f)||1,f.n,(cnt.get(f)||1)*f.n,size(f)]).sort((a,b)=>b[3]-a[3])}}
if(modes.includes('prog')){
  const p=await page(s=>s.replace(/\nstartBuilds\(\);\n/,'\n').replace('requestAnimationFrame(frame);\nif(oldLook)','if(oldLook)').replace(HOOK,'window.__get=n=>eval(n);'+HOOK));
  console.log(`PROGRAMS ${path.basename(file)}  source kB, instructions, instructions once all calls are inlined, compile+link ms, first draw ms`);let sum=[0,0,0,0,0];
  await p.evaluate(()=>{const f=__get("typeof makeSpec==='function'?makeSpec:null");if(f)f()});const names=await p.evaluate(n=>Object.keys(__get('('+n+')')),NAMES);
  for(const n of names){const r=await p.evaluate(([N,n])=>{const P=__get('('+N+')')[n],gl=__get('gl'),px=new Uint8Array(4);if(P.st<0)return null;gl.finish();const t0=performance.now();
      const src=P.srcs[0];P.dbg=1;__get('build')(P);const s=gl.getExtension('WEBGL_debug_shaders'),tr=s?s.getTranslatedShaderSource(P.fs):'';while(P.st===1)__get('settle')(P);const t1=performance.now();
      let t2=t1,err='';try{const multi=/location\s*=\s*1/.test(src);if(!multi){const T=__get('makeTarget')(1,1);__get('warmUp')(P,T.f);gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,new Float32Array(4));gl.bindFramebuffer(gl.FRAMEBUFFER,null);t2=performance.now()}}catch(e){err=''+e}
      return {src:src.length,text:src,tr,link:t1-t0,draw:t2-t1,st:P.st,err}},[NAMES,n]);if(!r)continue;
    const I=inlined(r.tr,r.text);if(src){fs.writeFileSync(path.join(src,n+'.spv.txt'),r.tr);fs.writeFileSync(path.join(src,n+'.src.glsl'),r.text)}const v=[r.src/1000,I.own,I.total,r.link,r.draw];v.forEach((x,i)=>sum[i]+=x);
    console.log(n.padEnd(10),v.map(x=>x.toFixed(0).padStart(9)).join(''),r.st===2?'':' FAILED',r.err?' '+r.err:'',I.total>5000?'\n     '+I.top.slice(0,top).map(([a,c,n,k])=>`${a} ${c}x${n}=${k}`).join(', '):'')}
  console.log('sum'.padEnd(10),sum.map(x=>x.toFixed(0).padStart(9)).join(''));await p.done()}
if(modes.includes('move')){
  const p=await page(s=>s.replace(HOOK,`S.render.quality=0;\n`+WATCH+`{const px=new Uint8Array(4),W=window.__w={};const wrap=(n,f)=>(...a)=>{const t=performance.now(),b=accN;const r=f(...a);gl.finish();gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);const o=W[n]||(W[n]={ms:0,busy:0,calls:0}),d=performance.now()-t;o.ms+=d;if(d>4){o.busy++}o.calls++;return r};
      updateBake=wrap('bake',updateBake);updateShadow=wrap('shadow',updateShadow);updateCloudNoise=wrap('noise',updateCloudNoise);updateCloudMap=wrap('cloudmap',updateCloudMap);updateGi=wrap('bounce',updateGi);
      const sp=scenePass;scenePass=(T,P,rw,rh,q,...a)=>wrap(q?'refine':'live',sp)(T,P,rw,rh,q,...a)}`+HOOK));
  await p.waitForFunction(()=>__t.ev.light!=null&&__get('accN>=2&&boot.main()'),null,{timeout:cap*1000,polling:100});
  const M={jump:`S.cam.pos=[1500,Math.max(groundY(1500,-900),groundY(1500,-1000))+90,-900];S.cam.yaw=1.1;changed()`,near:`S.cam.pos=[S.cam.pos[0]+60,S.cam.pos[1]+10,S.cam.pos[2]-40];changed()`,sun:`S.sun.az=(S.sun.az+70)%360;S.sun.el=28;changed()`,cover:`S.sky.cloudCover=.55;changed()`,sky:`applySky(SKY_PRESETS[2]);changed()`,world:`applyTerrain(TERRAIN_PRESETS[2]);settleObjects();changed()`};
  console.log(`UPKEEP ${path.basename(file)} ${w}x${h}: ms from the change; parts as ms (frames with work)`);
  for(const m of MV){const r=await p.evaluate(async c=>{for(const k in __w)delete __w[k];const T=__t;T.restarts=T.samples=T.frames=0;T.ev={picture:1};const t0=performance.now();__get('{'+c+'};0');
      let first=null,ready=null,refF=0,wasted=0;const g=__get("()=>({a:accN,rs:refineScale,ready:bakeOK&&shadowReady()&&giReady()&&!cm.job&&cloudReady()})");
      await new Promise(res=>{const s=()=>{const x=g(),t=performance.now();if(first==null&&(x.a>0))first=t;if(ready==null&&x.ready)ready=t;if(x.ready&&x.a>=1&&x.rs>=1&&t-ready>50||t-t0>240000)res();else requestAnimationFrame(s)};requestAnimationFrame(()=>requestAnimationFrame(s))});
      return {first:first-t0,ready:ready-t0,full:performance.now()-t0,frames:T.frames,restarts:T.restarts,W:JSON.parse(JSON.stringify(__w))}},M[m]);
    console.log(m.padEnd(6),`maps ready ${r.ready.toFixed(0)}  first refined ${r.first.toFixed(0)}  first full sample ${r.full.toFixed(0)}  frames ${r.frames}  restarts ${r.restarts}  |`,Object.entries(r.W).filter(([,v])=>v.busy).map(([k,v])=>`${k} ${v.ms.toFixed(0)} (${v.busy})`).join('  '))}
  await p.done()}
await browser.close();
