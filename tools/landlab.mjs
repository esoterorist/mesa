// Terrain/material bench: one page, many shader variants. Variants are the scene shader of a file plus text edits, drawn with a real prepass, so
// cost and pictures compare in one session. Usage: import {run} and call it with a plan ({ {base, scenes, variants, w, h, spp, go})
import {open,sharp} from './lab.mjs';import fs from 'fs';import {execSync} from 'child_process';
// CPU time (ms) of our own browser's GPU process: with software GL a cost that other jobs on the machine hardly disturb
const cpu=()=>{const P=execSync('ps -eo pid,ppid,args').toString().split('\n').map(l=>l.trim().split(/\s+/)),kids=new Set([String(process.pid)]);for(let n=0;n<8;n++)for(const q of P)if(kids.has(q[1]))kids.add(q[0]);
  let t=0;for(const q of P)if(kids.has(q[0])&&q.includes('--type=gpu-process')){const f=fs.readFileSync('/proc/'+q[0]+'/stat','utf8').split(') ')[1].split(' ');t+=(+f[11]+ +f[12])*10}return t};
export const SC={
 default:'0',
 lowsun:"S.sun.el=5;S.sun.az=250",
 objects:"obj('cube',-26,120,9,4,'#d0342c');obj('sphere',0,118,9,3,'#ffc25a');obj('cylinder',24,120,8,0,'#a39a8c');obj('sphere',-4,146,5,1,'#ece8e2');obj('tree',48,112,12,9,'#4f7d32');S.sun.el=28;S.sun.az=250;cam(0,22,205,0,-.16)",
 water:"S.sky.fogDensity=.1;S.sun.el=20;obj('sphere',-1130,620,14,2,'#f2f3f5');obj('cube',-1085,625,11,4,'#d0342c');obj('tree',-1165,600,14,9,'#4f7d32');cam(-1190,9,735,.67,-.06)",
 night:"S.sun.el=-14;obj('sphere',0,118,9,3,'#ffc25a');cam(0,20,190,0,-.12)",
 close:"S.sun.el=30;S.sun.az=250;cam(0,5,190,0,-.35)",
 glass:"obj('sphere',-20,120,9,10,'#3f8f6a');obj('cube',2,122,9,11,'#bfe4f0');obj('sphere',24,120,9,7,'#e8f4f0');obj('sphere',2,146,5,12,'#e8d8b0');obj('torus',-14,150,6,10,'#3f8f6a');S.sun.el=25;S.sun.az=200;cam(0,14,195,0,-.12)",
 shore:"S.sun.el=35;S.sun.az=250;cam(-1190,6,735,2.2,-.35)",
};
const fsOf=f=>{const s=fs.readFileSync(f,'utf8'),a=s.indexOf('const FS_SCENE=`')+16,b=s.indexOf('#endif`;',a)+6;return Function('return `'+s.slice(a,b)+'`')()};
const pct=(a,q)=>a[Math.min(a.length-1,Math.floor(a.length*q))];
export const cmp=(a,b)=>{let s=0,n=0,ma=0,mb=0;const d=[];for(let i=0;i<a.ldr.length;i++){if(i%4===3)continue;const e=a.ldr[i]-b.ldr[i];s+=e*e;n++;d.push(Math.abs(e))}
  for(let i=0;i<a.hdr.length;i+=4)for(let c=0;c<3;c++){ma+=Math.min(a.hdr[i+c],8);mb+=Math.min(b.hdr[i+c],8)}d.sort((x,y)=>x-y);return {rmse:+Math.sqrt(s/n).toFixed(2),p99:pct(d,.99),max:d[d.length-1],mean:+((ma/mb-1)*100).toFixed(2)}};
export async function run(P){
  const w=P.w||320,h=P.h||200,p=await open(P.base||'index.html',{w,h});
  await p.evaluate(()=>{window.__V={};__get(`window.__mk=(k,fsrc,cells)=>{const src=d=>'#version 300 es\\n'+d.split(' ').map(k=>'#define '+k+'\\n').join('')+fsrc;const t=performance.now();
    const R=prog('var '+k,[src('REFINE BAKED')],{}),E=prog('pre '+k,[src('PREPASS LITE BAKED')],{});need(R);need(E);__V[k]={R,E,cells};return Math.round(performance.now()-t)+' ms st '+R.st+E.st}`);
   __get(`window.__shot=(k,{w,h,spp,seed=1000,rounds=1,noread,noPre})=>{const V=__V[k],L=__shotT;if(!L.A||L.A.w!==w||L.A.h!==h){L.A=makeTarget(w,h);L.B=makeTarget(w,h);L.D=makeTarget(w,h,[gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE],gl.NEAREST)}
     const px=new Float32Array(4),fin=T=>{gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,px)};
     const draw=(P,T,u,W,H)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.viewport(0,0,W,H);gl.useProgram(P.prog);setUniforms(P,u);gl.activeTexture(gl.TEXTURE0);gl.drawArrays(gl.TRIANGLES,0,3)};
     let tp=1e9,ts=1e9,T=L.A,Q=L.B,pre=null;
     for(let r=0;r<rounds;r++){frameNo=seed;fin(L.A);let t=performance.now();
       let prev=null;for(const c of V.cells){const W=Math.ceil(w/c),H=Math.ceil(h/c),key=k+c;let X=L.P[c];if(!X||X.w!==W||X.h!==H)X=L.P[c]=makeTarget(W,H,[gl.R32F,gl.RED,gl.FLOAT],gl.NEAREST);
         draw(V.E,X,{res:[w,h],quality:0,frame:1,preCell:c,pre:!!prev,preTex:prev,preCell0:V.cells[0]},W,H);if(prev)0;prev=X;pre=X}
       if(pre)fin2(pre);tp=Math.min(tp,performance.now()-t);
       for(let i=0;i<spp;i++){t=performance.now();[T,Q]=[Q,T];gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.viewport(0,0,w,h);gl.useProgram(V.R.prog);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,Q.t);gl.uniform1i(U(V.R,'uPrev'),0);
         setUniforms(V.R,{res:[w,h],quality:1,blend:1/(i+1),frame:frameNo++,hideSel:true,conv:0,sample:i,pre:!noPre&&!!pre,preTex:pre,preCell:V.cells[V.cells.length-1]});gl.drawArrays(gl.TRIANGLES,0,3);fin(T);ts=Math.min(ts,performance.now()-t)}}
     if(noread)return {tp,ts};
     const hdr=new Float32Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,hdr);dispDenoise=0;displayPass(T,L.D.f,w,h,1,1);const ldr=new Uint8Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,L.D.f);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,ldr);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
     const b=a=>{const u=new Uint8Array(a.buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};return {tp,ts,hdr:b(hdr),ldr:b(ldr),w,h}};
     window.__shotT={P:{}};window.fin2=T=>{gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.readPixels(0,0,1,1,gl.RED,gl.FLOAT,new Float32Array(1))};0`)});
  const src={};for(const [k,v] of Object.entries(P.variants)){const f=v.file||P.base||'index.html';let s=src[f]||(src[f]=fsOf(f));for(const [a,b] of v.edits||[]){if(!(a instanceof RegExp?a.test(s):s.includes(a)))throw new Error(k+': edit misses '+String(a).slice(0,80));s=s.replace(a,()=>b)}
    if(P.verbose!==false)console.log('build',k,await p.evaluate(([k,s,c])=>__mk(k,s,c),[k,s,v.cells||[4]]),p.errs.splice(0).join(' ').slice(0,900));else await p.evaluate(([k,s,c])=>__mk(k,s,c),[k,s,v.cells||[4]])}
  const shot=async(k,o)=>{const c0=o.noread?cpu():0,r=await p.evaluate(([k,o])=>__shot(k,o),[k,{w,h,spp:8,...o}]);if(o.noread)r.cpu=(cpu()-c0)/((o.spp||8)*(o.rounds||1));if(r.hdr){const f=Buffer.from(r.hdr,'base64');r.hdr=new Float32Array(f.buffer.slice(f.byteOffset,f.byteOffset+f.length));r.ldr=Buffer.from(r.ldr,'base64');r.png=n=>sharp(r.ldr,{raw:{width:w,height:h,channels:4}}).flip().removeAlpha().png().toFile(n)}return r};
  await P.go({p,shot,cmp,SC,w,h,keys:Object.keys(P.variants)});if(p.errs.length)console.log('ERR',p.errs.join('\n').slice(0,1500));await p.done()}
