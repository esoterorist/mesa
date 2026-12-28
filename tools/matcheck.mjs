// Own materials: do they hold still in flight, keep their colour with distance, and agree moving and still?   node tools/matcheck.mjs <index.html> [name,name...]
// flicker = how much a pixel jumps back and forth between frames while the camera glides (mean of |a - 2b + c| over the object, 0..255), against built-in Stone and Checker
// far     = colour of the object from 12x further away against close by (brightness, %); agree = moving against still (brightness, %)
import {open} from './lab.mjs';
const w=480,h=300,p=await open(process.argv[2],{w,h}),names=process.argv[3]?process.argv[3].split(','):['Stone','Checker',...await p.run('OWN.map(m=>m.n)')];
await p.run("for(const P of [P_LIVEB,P_SCENEB]){const T=TWINS.get(P);need(T);T.used=true}0");
await p.scene(`S.sun.el=48;S.sun.az=215;S.sky.haze=0;S.sky.fogDensity=0;S.sky.cloudCover=0;S.terrain.height=6;S.terrain.size=300;S.water.on=false;S.objects=[];obj('sphere',0,0,20,0,'#857d73');S.objects[0].pos[1]+=60`);
const L=s=>{const a=new Float32Array(w*h);for(let i=0;i<a.length;i++)a[i]=.2126*s.ldr[i*4]+.7152*s.ldr[i*4+1]+.0722*s.ldr[i*4+2];return a},HL=s=>{const a=new Float32Array(w*h);for(let i=0;i<a.length;i++)a[i]=.2126*s.hdr[i*4]+.7152*s.hdr[i*4+1]+.0722*s.hdr[i*4+2];return a};
const disc=(a,r)=>{let s=0,n=0;for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++)if(x*x+y*y<=r*r){s+=a[(h/2+y)*w+w/2+x];n++}return s/n};
const cam=(d,x=0)=>`S.cam.fov=40;S.cam.yaw=0;S.cam.pitch=0;S.cam.pos=[S.objects[0].pos[0]+${x},S.objects[0].pos[1],S.objects[0].pos[2]+${d}];`;let bad=0;
for(const n of names){await p.run(`{const o=S.objects[0],q=OWN.find(m=>m.n==='${n}'),i=MATS.findIndex(m=>m.n==='${n}');applyMat(o,q||{mat:i,c:MATS[i].c});${cam(80)}changed();0}`);
  const a=await p.shot({w,h,spp:16}),b=await p.shot({w,h,live:1}),r0=Math.floor(h/2/Math.tan(20*Math.PI/180)*20/Math.sqrt(80*80-400)*.9),near=disc(HL(a),r0),agree=disc(HL(b),r0)/near-1;
  await p.run(`{${cam(960)}changed();0}`);const f=await p.shot({w,h,spp:24}),r1=Math.floor(h/2/Math.tan(20*Math.PI/180)*20/960*.9),far=disc(HL(f),r1)/near-1;
  const fl=[];for(const d of [160,420]){const F=(await p.motion(10,`${cam(d)}S.cam.pos[0]+=$k*${d*.0006};`,{keep:6,scale:.5})).map(L),r=Math.floor(h/2/Math.tan(20*Math.PI/180)*20/d*.8);let s=0,m=0;for(let k=0;k<4;k++)for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++)if(x*x+y*y<=r*r){const q=(h/2+y)*w+w/2+x;s+=Math.abs(F[k][q]-2*F[k+1][q]+F[k+2][q]);m++}fl.push(s/m)}
  console.log(n.padEnd(15),'agree',(agree*100).toFixed(1).padStart(6),'%   far',(far*100).toFixed(1).padStart(6),'%   flicker',fl.map(v=>v.toFixed(1)).join(' / '))}
if(p.errs.length)console.log(p.errs);await p.done();process.exit(0);
