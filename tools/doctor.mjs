// Mesa doctor: goes looking for problems, narrows each one down to the setting that causes it, and writes a report with pictures.
// qa.mjs asks "do the features work?"; the doctor asks "is anything wrong with the picture, the numbers or the code?"
//
//   node tools/doctor.mjs <index.html> [--sky] [--out DIR] [--only REGEXP] [--fuzz N] [--seed N] [--base old.html] [--accept]
//     --sky       sky and clouds only (starts in seconds; the full app needs ~3 minutes in software GL)
//     --only      run only checks whose name matches (lint, scene, steady, tiles, sweep, motion, fly, pace, light, late, extremes, fuzz, speed)
//     --fuzz N    N random worlds (default 6); --seed makes them repeatable (each finding prints what to rerun)
//     --base      an older build to compare speed with
//     --accept    write today's findings to tools/doctor-known.json: they are listed as "known" from then on
//   node tools/doctor.mjs <index.html> --selftest    plants bugs in a copy and checks that the doctor finds every one
//
// Result: DIR/report.html (pictures), DIR/report.json, a list on the console; exit code 1 if there is any new BUG.
import {open,openSky,sharp,launch} from './lab.mjs';import {CLOUDS} from './cloudlab.mjs';import fs from 'fs';import path from 'path';import {fileURLToPath} from 'url';
const argv=process.argv.slice(2),flag=n=>argv.includes('--'+n),val=(n,d)=>{const i=argv.indexOf('--'+n);return i<0?d:argv[i+1]};
const file=argv[0],SKY=flag('sky'),OUT=val('out','/tmp/mesa-doctor'),HERE=path.dirname(fileURLToPath(import.meta.url)),KNOWN=path.join(HERE,'doctor-known.json');
if(!file||file.startsWith('--')){console.log(fs.readFileSync(fileURLToPath(import.meta.url),'utf8').split('\n').filter(l=>l.startsWith('//')).slice(0,14).map(l=>l.slice(3)).join('\n'));process.exit(2)}

/* ---------- findings ---------- */
class Doctor{
  constructor(o){Object.assign(this,{sky:SKY,out:OUT,only:val('only',''),fuzz:+val('fuzz',6),seed:+val('seed',1),quiet:false,...o});this.f=[];this.notes=[];this.rx=new RegExp(this.only);fs.mkdirSync(this.out,{recursive:true})}
  want(n){return !this.only||this.rx.test(n)}
  log(...a){if(!this.quiet)console.log(...a)}
  /* sev: BUG = wrong for sure, LOOK = suspicious, worth an eye */
  add(sev,check,where,msg,o={}){const id=check+'|'+where;if(this.f.some(x=>x.id===id))return;const x={id,sev,check,where,msg,...o};this.f.push(x);this.log(`  ${sev.padEnd(4)} ${check} · ${where}: ${msg}`)}
}

/* ---------- 1. reading the source (no browser) ---------- */
function lint(D,src){
  const lines=src.split('\n'),s0=src.indexOf('const FS_SCENE=`'),s1=src.indexOf('`;',s0),L0=src.slice(0,s0).split('\n').length,glsl=src.slice(s0,s1),glLines=glsl.split('\n');
  /* code behind a line comment: the comment holds a statement (ends in ; or }) that looks like GLSL/JS, after some code */
  lines.forEach((l,i)=>{const m=l.match(/^(.*?)(?<![:"'\/\w])\/\/(?!\/)(.*)$/);if(!m||!m[1].trim())return;const c=m[2];if(/^\s*https?:/.test(c))return;
    if(/(?:^|[;{}])\s*(?:float|vec[234]|int|bool|return|for\s*\(|if\s*\(|const|let|gl\.)[^;]*[=(][^;]*;/.test(c)||/;\s*\w+(?:\.\w+)?\s*[*+\-/]?=[^=;]+;/.test(c)||/[^\s]\}\s*$/.test(c)&&/[=;]/.test(c))
      D.add('BUG','lint',`line ${i+1}`,'code after a // comment is never run: '+c.trim().slice(0,110))});
  const code=glsl.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/\/\/[^\n]*/g,' ');
  /* uniforms: declared but never set, or set but not declared */
  const decl=new Set();for(const m of code.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+([^;]+);/g))for(const n of m[1].split(','))decl.add(n.trim().replace(/\[.*/,''));
  const js=src.slice(0,s0)+src.slice(s1),all=src;const set=new Set([...js.matchAll(/U\(\s*[^,()]+(?:\([^)]*\))?(?:\[[^\]]*\])?\s*,\s*'(\w+)'\s*\)/g)].map(m=>m[1]));
  for(const u of decl)if(!set.has(u))D.add('BUG','lint','uniform '+u,'declared in the scene shader but never set from JavaScript (it stays 0)');
  const allDecl=new Set([...all.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+([^;`]+);/g)].flatMap(m=>m[1].split(',').map(n=>n.trim().replace(/\[.*/,''))));
  for(const u of set)if(!allDecl.has(u))D.add('BUG','lint','uniform '+u,'set from JavaScript but no shader declares it');
  for(const u of decl)if((code.match(new RegExp('\\b'+u+'\\b','g'))||[]).length<2)D.add('LOOK','lint','unused '+u,'uniform is declared but nothing reads it');
  glLines.forEach((l,i)=>{const c=l.replace(/\/\*.*?\*\//g,'').replace(/\/\/.*/,'');
    if(/for\s*\(\s*int\s+\w+\s*=\s*0\s*;/.test(c))D.add('LOOK','lint',`loop line ${L0+i}`,'loop starts at 0, not ZERO (some drivers unroll it and take ages to compile)')});
  /* functions nobody calls */
  for(const m of code.matchAll(/\n\s*(?:float|vec[234]|int|bool|void|ivec\d|mat\d)\s+(\w+)\s*\([^)]*\)\s*\{/g))if(!/^(main|cloudDensity)$/.test(m[1])&&(code.match(new RegExp('\\b'+m[1]+'\\b','g'))||[]).length<2)D.add('LOOK','lint','dead '+m[1],'shader function that nothing calls');
  /* presets and the dice must stay inside the sliders' ranges */
  const range={};for(const m of src.matchAll(/slider\('([^']+)',\s*\(\)=>S\.(\w+)\.(\w+)[^,]*,\s*v=>S\.\2\.\3=v,\s*(-?[\d.]+),\s*(-?[\d.]+)/g))range[m[2]+'.'+m[3]]=[+m[4],+m[5],m[1]];
  D.range=range;
  const p0=src.indexOf('SKY_PRESETS=['),pt=src.slice(p0,src.indexOf('\n];',p0));
  for(const l of pt.split('\n')){const n=l.match(/\{n:'([^']+)'/);if(!n)continue;const sky=(l.match(/sky:\{(.*?)\}/)||[])[1]||'';
    for(const m of sky.matchAll(/(\w+):(-?[\d.]+)(?=[,}]|$)/g)){const r=range['sky.'+m[1]];if(r&&(+m[2]<r[0]||+m[2]>r[1]))D.add('BUG','lint',`preset ${n[1]}`,`${m[1]} = ${m[2]} is outside its slider (${r[0]} to ${r[1]})`)}}
}

/* ---------- picture measurements ---------- */
const lum=(b,i)=>.2126*b[i]+.7152*b[i+1]+.0722*b[i+2];
function L8(s){const n=s.w*s.h,a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=lum(s.ldr,i*4);return a}
function LH(s){const n=s.w*s.h,a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=lum(s.hdr,i*4);return a}
const meanOf=a=>{let m=0;for(const v of a)m+=v;return m/a.length};
function rms(a,b){let e=0;for(let i=0;i<a.length;i++){const d=a[i]-b[i];e+=d*d}return Math.sqrt(e/a.length)}
/* biggest difference of a block's mean, and where */
function worstBlock(a,b,w,h,n=24){let W={d:0,x:0,y:0};for(let y=0;y+n<=h;y+=n)for(let x=0;x+n<=w;x+=n){let s=0;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const q=(y+j)*w+x+i;s+=a[q]-b[q]}s/=n*n;if(Math.abs(s)>Math.abs(W.d))W={d:s,x,y}}return W}
/* lone pixels far above (or below) everything around them */
function specks(a,w,h,up){let n=0,at=null,worst=0;for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){const v=a[y*w+x];let e=up?0:1e9;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)if(i||j){const u=a[(y+j)*w+x+i];e=up?Math.max(e,u):Math.min(e,u)}
  const r=up?v/(e+.05):e/(v+.02);if(r>(up?2.2:3)&&(up?v>.3:e>.08)){n++;if(r>worst){worst=r;at=[x,y]}}}return {n,at,worst}}
/* straight lines right across the picture (tile seams, scissor strips): the mean step across a row/column against its neighbours */
function seams(a,w,h){const out=[];for(const v of [0,1]){const N=v?w:h,M=v?h:w,g=new Float32Array(N-1),c=new Float32Array(N-1);for(let k=0;k<N-1;k++){let s=0,p=0;for(let m=0;m<M;m++){const d=v?a[m*w+k+1]-a[m*w+k]:a[(k+1)*w+m]-a[k*w+m];s+=d;p+=d>.4?1:d<-.4?-1:0}g[k]=s/M;c[k]=Math.abs(p)/M}
  for(let k=3;k<N-4;k++){const nb=(Math.abs(g[k-2]-0)+Math.abs(g[k-1])+Math.abs(g[k+1])+Math.abs(g[k+2]))/4;if(Math.abs(g[k])>1.5+4*nb&&c[k]>.8)out.push({v,k,step:g[k]})}}return out}
/* stair steps in something that should be smooth: how much of the gradient sits in few, abrupt pixels, live against still */
function stairs(a,w,h){let s1=0,s2=0,s4=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const q=y*w+x,d=a[q-w]-2*a[q]+a[q+w],e=a[q-1]-2*a[q]+a[q+1],z=Math.abs(d)-Math.abs(e);s1+=Math.abs(e)+.05;s2+=Math.max(0,z);s4++}return s2/s1}
/* ragged or streaky edges: blocks where the moving picture has far more pixel-to-pixel jitter than the finished one */
function ragged(a,b,w,h,n=12){let bad=0,tot=0,W={r:0,x:0,y:0};const J=(q,k)=>Math.abs(2*q[k]-q[k-1]-q[k+1])+Math.abs(2*q[k]-q[k-w]-q[k+w]);
  for(let y=1;y+n<h;y+=n)for(let x=1;x+n<w;x+=n){let s=0,t=0;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=(y+j)*w+x+i;s+=J(a,k);t+=J(b,k)}s/=n*n;t/=n*n;if(s>4||t>4)tot++;if(t>s*1.6+6){bad++;const r=t-s;if(r>W.r)W={r,x:x+n/2,y:y+n/2}}}return {...W,bad,tot}}
const crop=async(s,x,y,n=96)=>{x=Math.max(0,Math.min(s.w-n,Math.round(x-n/2)));const yy=Math.max(0,Math.min(s.h-n,Math.round(s.h-y-n/2)));return sharp(await s.png()).extract({left:x,top:yy,width:Math.min(n,s.w),height:Math.min(n,s.h)}).resize(288,288,{kernel:'nearest'}).png().toBuffer()};

/* ---------- checks on a world: returns the symptoms, so the same code serves fixed scenes, random worlds and the narrowing-down ---------- */
async function symptoms(p,o={}){
  const w=o.w||240,h=o.h||150,out=[],add=(k,sev,msg,pic,at)=>out.push({k,sev,msg,pic,at});p.errs.length=0;await p.evaluate(()=>{__guard.bad.clear()});const cam=await p.run('({p:S.cam.pitch,f:S.cam.fov*D2R})');
  const st=await p.shot({w,h,spp:o.spp||16}),lv=await p.shot({w,h,live:true}),a=L8(st),b=L8(lv),A=LH(st);
  for(const [n,s] of [['still',st],['moving',lv]]){let bad=0,at=null;const d=s.hdr;for(let i=0;i<d.length;i+=4){const v=d[i]+d[i+1]+d[i+2];if(!(v>0&&v<200)){bad++;at=at||[i/4%w,Math.floor(i/4/w)]}}
    if(bad>w*h*.0005)add('broken pixels '+n,'BUG',`${bad} pixels (${(100*bad/w/h).toFixed(2)} %) are black, negative or not a number`,s,at)}
  const m0=meanOf(LH(lv)),m1=meanOf(A),d=(m0/m1-1)*100;if(Math.abs(d)>3)add('moving vs still brightness',Math.abs(d)>8?'BUG':'LOOK',`the moving picture is ${d.toFixed(1)} % ${d>0?'brighter':'darker'} than the still one`,lv);
  const wb=worstBlock(b,a,w,h);if(Math.abs(wb.d)>16)add('moving vs still shape',Math.abs(wb.d)>40?'BUG':'LOOK',`a patch differs by ${wb.d.toFixed(0)}/255 between moving and still`,lv,[wb.x+12,wb.y+12]);
  const up=specks(A,w,h,true),dn=specks(A,w,h,false);if(up.n>4)add('fireflies','LOOK',`${up.n} lone bright pixels, the worst ${up.worst.toFixed(1)}x its surroundings`,st,up.at);if(dn.n>4)add('dark specks','LOOK',`${dn.n} lone dark pixels`,st,dn.at);
  const rg=ragged(a,b,w,h);if(rg.bad>=3&&rg.bad>rg.tot*.06)add('ragged edges while moving','LOOK',`${rg.bad} of ${rg.tot} detailed patches are much rougher in the moving picture`,lv,[rg.x,rg.y]);
  const r=stairs(b,w,h)/Math.max(stairs(a,w,h),.02);if(r>1.6&&stairs(b,w,h)>.25)add('slices while moving','LOOK',`horizontal stair steps in the moving picture (${r.toFixed(1)}x the still one)`,lv);
  for(const [n,s,L] of [['still',st,a],['moving',lv,b]]){const hz=(1-Math.tan(cam.p)/Math.tan(cam.f/2))*h/2,q=seams(L,w,h).filter(z=>z.v||!p.sky||Math.abs(z.k-hz)>h*.06);   /* without land the horizon itself is a line */
    if(q.length)add('line across the picture '+n,'BUG',`${q[0].v?'column':'row'} ${q[0].k}: a step of ${q[0].step.toFixed(1)}/255 all the way across`,s,q[0].v?[q[0].k,h/2]:[w/2,q[0].k])}
  const g=await p.run('gl.getError()');if(g)add('GL error','BUG','WebGL error '+g);
  if(p.errs.length)add('console','BUG',[...new Set(p.errs)].slice(0,2).join(' | ').slice(0,300));
  const nan=await p.evaluate(()=>[...__guard.bad]);if(nan.length)add('bad uniform','BUG','not a number sent to the shader: '+nan.slice(0,6).join(', '));
  out.still=st;out.live=lv;return out}
const GUARD=()=>{const P=WebGL2RenderingContext.prototype,G=window.__guard={bad:new Set()},nm=new WeakMap(),g=P.getUniformLocation;P.getUniformLocation=function(p,n){const l=g.call(this,p,n);if(l)nm.set(l,n);return l};
  for(const k of ['1f','2f','3f','4f','1i','2i','3i','4i','1fv','2fv','3fv','4fv','4iv','Matrix3fv']){const f=P['uniform'+k];P['uniform'+k]=function(l,...a){if(l)for(const v of a){if(typeof v==='boolean')continue;if(v&&v.length!==undefined){for(const u of v)if(!Number.isFinite(+u)||u===undefined){G.bad.add(nm.get(l));break}}else if(v===undefined||!Number.isFinite(+v))G.bad.add(nm.get(l))}return f.call(this,l,...a)}}};
const saveState=p=>p.run('JSON.stringify(S)');
/* which part of a world makes the symptom? put one thing at a time back to its default and keep whatever doesn't matter at default */
async function narrow(p,state,key,o){const S0=JSON.parse(state),D=JSON.parse(await p.run('JSON.stringify(defaultState())')),cur=JSON.parse(state),left=[];
  const has=async s=>{await p.run(`{Object.assign(S,JSON.parse(${JSON.stringify(JSON.stringify(s))}));S.sel=-1;changed();0}`);await p.maps();return (await symptoms(p,o)).some(x=>x.k===key)};
  const steps=[];for(const g of ['water','terrain','objects','sun','sky']){if(Array.isArray(S0[g])){if(S0[g].length)steps.push([g])}else if(S0[g]){const ks=Object.keys(S0[g]).filter(k=>JSON.stringify(S0[g][k])!==JSON.stringify(D[g]?.[k])&&D[g]&&k in D[g]);if(g==='water'||g==='terrain')steps.push([g]);else ks.forEach(k=>steps.push([g,k]))}}
  for(const [g,k] of steps){const t=JSON.parse(JSON.stringify(cur));if(k)t[g][k]=D[g][k];else t[g]=D[g]??[];if(await has(t))Object.assign(cur,t);else left.push(k?`${g}.${k} = ${typeof S0[g][k]==='number'?+S0[g][k].toFixed(3):JSON.stringify(S0[g][k])}`:g)}
  return left}

/* ---------- the examination ---------- */
export async function examine(file,o={}){
  const D=new Doctor(o),src=o.src||fs.readFileSync(file,'utf8'),T0=Date.now();
  if(D.want('lint')){D.log('lint: reading the source');lint(D,src)}else{const q={add(){}};lint(q,src);D.range=q.range}
  if(Object.keys(D.range).length<12)D.add('BUG','lint','slider list','the doctor can no longer read the sliders from the source: update its pattern');
  if(!/scene|steady|tiles|sweep|motion|fly|pace|light|late|extremes|fuzz|speed/.test(D.only||'scene'))return finish(D,T0);
  const tmp=path.join(D.out,'_build.html');fs.writeFileSync(tmp,src.replace('<head>','<head><script>('+GUARD+')()</'+'script>'));
  let p;try{p=await (D.sky?openSky:open)(tmp,{browser:o.browser})}catch(e){D.add('BUG','start','start-up',e.message.slice(0,700));return finish(D,T0)}
  const note=async(check,where,r,extra={})=>{for(const s of r){const pics=[];if(s.pic){pics.push(await s.pic.png());if(s.at)pics.push(await crop(s.pic,...s.at,64))}D.add(s.sev,check,`${where}: ${s.k}`,s.msg,{pics,...extra})}};
  const W=240,H=150,SC=D.sky?CLOUDS:{...CLOUDS,default:'',lowsun:'S.sun.el=5;S.sun.az=250',water:"S.sky.fogDensity=.1;S.sun.el=20;cam(-1190,9,735,.67,-.06)",objects:"obj('cube',-26,120,9,4,'#d0342c');obj('sphere',0,118,9,3,'#ffc25a');obj('sphere',-4,146,5,1,'#ece8e2');S.sun.el=28;S.sun.az=250;cam(0,22,205,0,-.16)"};
  const names=o.scenes||Object.keys(SC);
  if(D.want('scene')){D.log('scene: '+names.length+' fixed scenes, still and moving');for(const n of names){await p.scene(SC[n]);await note('scene',n,await symptoms(p,{w:W,h:H}))}}
  if(D.want('steady')){D.log('steady: same picture twice, moving pictures without noise, noise left in stills');for(const n of names.filter(n=>['cumulus','golden','inside','default'].includes(n))){await p.scene(SC[n]);
    const l1=await p.shot({w:W,h:H,live:true,seed:1000}),l2=await p.shot({w:W,h:H,live:true,seed:7777}),d=rms(L8(l1),L8(l2));if(d>.05)D.add('BUG','steady',n+': noise while moving',`two moving frames of the same view differ (rms ${d.toFixed(2)}/255): it will crawl`,{pics:[await l1.png(),await l2.png()]});
    const s1=await p.shot({w:W,h:H,spp:16,seed:1000}),s2=await p.shot({w:W,h:H,spp:16,seed:1000}),s3=await p.shot({w:W,h:H,spp:96,seed:50000});/* against the finished picture: a second run of 16 can repeat the same fixed pattern and hide its grain */if(rms(L8(s1),L8(s2))>0)D.add('BUG','steady',n+': not repeatable','the same still picture came out different the second time');
    const q=rms(L8(s1),L8(s3));D.notes.push(`${n}: grain after 16 samples ${q.toFixed(2)}/255`);if(q>2.5)D.add('LOOK','steady',n+': grain',`after 16 samples the still picture has rms ${q.toFixed(1)}/255 of noise left`,{pics:[await s1.png()]})}}
  if(D.want('tiles')){D.log('tiles: a big render cut in pieces must match the whole');for(const n of names.filter(n=>['cumulus','inside','default'].includes(n))){await p.scene(SC[n]);
    for(const live of [true,false]){/* (reflections without the previous frame: it can't belong to both) */const A=await p.shot({w:W,h:H,spp:2,live,nohist:true}),B=await p.shot({w:W/2,h:H/2,spp:2,live,nohist:true,tile:[60,40,W,H]});let e=0,at=null;for(let y=0;y<H/2;y++)for(let x=0;x<W/2;x++){const tm=v=>255*Math.pow(v/(1+v),.4545),d=Math.abs(tm(A.hdr[((y+40)*W+x+60)*4+1])-tm(B.hdr[(y*W/2+x)*4+1]));   /* linear picture: the display's vignette belongs to the whole picture */if(d>e){e=d;at=[x+60,y+40]}}
      if(e>(live?2:3))D.add('BUG','tiles',n+(live?' (moving)':' (still)'),`a tile differs from the same part of the whole picture by up to ${e.toFixed(0)}/255: big renders will show seams`,{pics:[await crop(A,...at,64)]})}}}
  if(D.want('sweep')){D.log('sweep: drag every sky slider and look for jumps');const N=12;for(const [k,[lo,hi,label]] of Object.entries(D.range||{}).filter(([k])=>/^(sky|sun)\./.test(k)&&!/stars/.test(k))){
    await p.scene(SC.cumulus);const pic=[];for(let i=0;i<=N;i++){const v=lo+(hi-lo)*i/N;await p.run(`{S.${k}=${v};changed();0}`);await p.maps();pic.push([v,await p.shot({w:120,h:75,live:true})])}
    const g=pic.map(q=>L8(q[1])),d=g.slice(1).map((a,i)=>rms(a,g[i]));
    /* zoom into the two biggest steps: a smooth change shrinks with the interval, a real jump keeps its size */
    for(const i of d.map((v,i)=>[v,i]).sort((a,b)=>b[0]-a[0]).slice(0,2).filter(q=>q[0]>6).map(q=>q[1])){let A=[pic[i][0],pic[i][1],g[i]],B=[pic[i+1][0],pic[i+1][1],g[i+1]];
      for(let z=0;z<7;z++){const v=(A[0]+B[0])/2;await p.run(`{S.${k}=${v};changed();0}`);await p.maps();const s=await p.shot({w:120,h:75,live:true}),M=[v,s,L8(s)];if(rms(A[2],M[2])>rms(M[2],B[2]))B=M;else A=M}
      const e=rms(A[2],B[2]);if(e>d[i]*.3&&e>4){D.add(e>12?'BUG':'LOOK','sweep',label,`the picture jumps by ${e.toFixed(0)}/255 at ${B[0].toFixed(3)}`,{pics:[await A[1].png(),await B[1].png()]});break}}
    if(Math.max(...d)<.02&&!/^sky\.(fog|shafts)/.test(k))D.add('LOOK','sweep',label,'this slider changes nothing in a normal cloudy scene')}}
  if(D.want('motion')){D.log('motion: fly slowly and look for pops, crawling and swimming');for(const n of names.filter(n=>['cumulus','inside','above','golden'].includes(n))){await p.scene(SC[n]);const F=[];const M=10;
    for(let i=0;i<M;i++){await p.run(`{S.cam.pos[0]+=1.5;S.cam.pos[2]-=2;S.cam.yaw+=.0008;repack();0}`);await p.maps();F.push(await p.shot({w:W,h:H,live:true}))}
    const g=F.map(L8),d=g.slice(1).map((a,i)=>rms(a,g[i])),md=[...d].sort((a,b)=>a-b)[d.length>>1];let k=d.findIndex(v=>v>md*3+1.5);
    if(k>=0)D.add('BUG','motion',n+': pop',`between two frames the picture jumps ${(d[k]/Math.max(md,.01)).toFixed(1)}x as much as usual`,{pics:[await F[k].png(),await F[k+1].png()]});
    /* flicker: a pixel that goes up and down again, against how much it moves in one direction */
    let fl=0,at=[0,0],wm=0;for(let q=0;q<W*H;q++){let z=0;for(let i=1;i<M-1;i++){const u=g[i][q]-g[i-1][q],v=g[i+1][q]-g[i][q];if(u*v<0)z+=Math.min(Math.abs(u),Math.abs(v))}fl+=z/(M-2);if(z>wm){wm=z;at=[q%W,Math.floor(q/W)]}}fl/=W*H;
    D.notes.push(`${n}: flicker while flying ${fl.toFixed(3)}/255`);if(fl>.6)D.add('LOOK','motion',n+': flicker',`pixels jitter back and forth by ${fl.toFixed(2)}/255 on average while flying`,{pics:[await F[4].png(),await crop(F[4],...at,64)]})}}
  /* full app only: what is really on screen while flying (checkerboard + history), against a still from the same spot */
  if(D.want('motion')&&!D.sky){for(const n of names.filter(n=>['default','cumulus','tops','water'].includes(n))){await p.scene(SC[n]);const f=(await p.motion(16,'S.cam.pos[0]+=.6;S.cam.yaw+=.002',{scale:.5}))[0];await p.maps();const s=await p.shot({w:f.w,h:f.h,spp:12}),a=L8(s),b=L8(f),w=f.w,h=f.h;
    const cm=await p.run('({p:S.cam.pitch,f:S.cam.fov*D2R})'),hz=(1-Math.tan(cm.p)/Math.tan(cm.f/2))*h/2,wb=worstBlock(b,a,w,h),q=seams(b,w,h).filter(z=>z.v||Math.abs(z.k-hz)>h*.03),m=meanOf(b)-meanOf(a);D.notes.push(`${n}: on screen while flying: mean off by ${m.toFixed(1)}/255, worst patch ${wb.d.toFixed(0)}`);
    if(q.length)D.add('BUG','motion',n+': line on screen',`a line right across the moving picture at ${q[0].v?'column':'row'} ${q[0].k}`,{pics:[await f.png()]});
    if(Math.abs(wb.d)>30||Math.abs(m)>5)D.add('LOOK','motion',n+': on screen',`the moving picture differs from the still one (mean ${m.toFixed(1)}, worst patch ${wb.d.toFixed(0)}/255)`,{pics:[await f.png(),await s.png(),await crop(f,wb.x+12,wb.y+12)]})}}
  if(D.want('pace'))await paceCheck(D,p);
  if(D.want('fly')&&!D.sky)await flyCheck(D,p);
  if(D.want('light'))await lightCheck(D,p,src);
  if(D.want('late'))await lateCheck(D,p);
  if(D.want('extremes')){D.log('extremes: every slider at both ends');for(const [k,[lo,hi,label]] of Object.entries(D.range||{}).filter(([k])=>!D.sky||/^(sky|sun)\./.test(k)))for(const v of [lo,hi]){await p.scene(SC.cumulus);await p.run(`{S.${k}=${v};changed();0}`);await p.maps();
    const r=(await symptoms(p,{w:120,h:75,spp:16})).filter(x=>x.sev==='BUG');await note('extremes',`${label} = ${v}`,r)}
    /* scenes from older versions have fewer settings: each one missing in turn must not break anything */
    for(const k of Object.keys(JSON.parse(await p.run('JSON.stringify(defaultState().sky)')))){await p.scene(SC.cumulus);const ok=await p.run(`(()=>{const s=JSON.parse(JSON.stringify(S));delete s.sky['${k}'];try{localStorage.setItem('mesa.scene',JSON.stringify(s));const r=loadSaved();localStorage.removeItem('mesa.scene');changed();return r!==false}catch(e){return 'threw '+e.message}})()`);
      if(typeof ok==='string')D.add('BUG','extremes','old scene without '+k,ok);await p.maps();await p.evaluate(()=>__guard.bad.clear());await p.shot({w:60,h:40,live:true});const nan=await p.evaluate(()=>[...__guard.bad]);if(nan.length)D.add('BUG','extremes','old scene without '+k,'sends not-a-number to '+nan.join(', '))}}
  if(D.want('fuzz')&&D.fuzz>0){D.log(`fuzz: ${D.fuzz} random worlds from seed ${D.seed}`);let s=D.seed*7919;const R=()=>{s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff};
    for(let i=0;i<D.fuzz;i++){await p.scene('');const set=Object.entries(D.range||{}).filter(([k])=>/^(sky|sun)\./.test(k)||!D.sky&&/^(terrain|water)\./.test(k)).map(([k,[lo,hi]])=>`S.${k}=${(lo+(hi-lo)*R()).toFixed(4)}`);
      const code=`cam(${(R()*4000-2000).toFixed(0)},${R()<.3?-Math.round(300+R()*3500):Math.round(20+R()*300)},${(R()*4000-2000).toFixed(0)},${(R()*6.28).toFixed(2)},${(R()*.9-.25).toFixed(2)},${(25+R()*50).toFixed(0)});S.sky.cloudVol=${R()<.8};${set.join(';')}`;
      await p.scene(code);const st=await saveState(p),r=await symptoms(p,{w:160,h:100});
      for(const x of r.slice(0,3)){const why=await narrow(p,st,x.k,{w:160,h:100});await note('fuzz',`world ${D.seed}.${i}`,[x],{cause:why,code})}}}
  if(D.want('speed')&&o.base!==null&&val('base')){D.log('speed: against the older build');const times=async(q)=>{const t={};for(const n of ['cumulus','storm','above']){await q.scene(SC[n]);for(const live of [true,false]){const a=[];for(let i=0;i<7;i++)a.push((await q.shot({w:320,h:200,spp:2,live})).ms/2);t[n+(live?' moving':' still')]=Math.min(...a)}}return t};
    const t1=await times(p),q=await (D.sky?openSky:open)(val('base'),{}),t0=await times(q),t2=await times(p);await q.done();for(const k in t1){const r=Math.min(t1[k],t2[k])/t0[k];D.notes.push(`speed ${k}: ${(r*100).toFixed(0)} % of the old build's time (${Math.min(t1[k],t2[k]).toFixed(0)} vs ${t0[k].toFixed(0)} ms, software GL)`);if(r>1.5)D.add('LOOK','speed',k,`takes ${r.toFixed(2)}x as long as the old build`)}}
  await p.done();fs.rmSync(tmp,{force:true});return finish(D,T0)}

/* v19: the frame pacing, fed with made-up frame times: slowness that a lower resolution doesn't cure must not cost resolution for good */
async function paceCheck(D,p){D.log('pace: does the moving picture keep its resolution on a busy machine?');
  if(await p.run("typeof paceStep==='undefined'")){D.add('LOOK','pace','controller','this build has no paceStep to test');return}
  for(const timer of [true,false]){const r=await p.run(`(()=>{const keep=JSON.stringify(pace);paceMode(!${timer});paceMode(${timer});let t=1e6,sum=0,n=0;
      /* the work needs 6 ms at full budget; the machine adds its own delays: 33 ms frames whatever we do, for a minute */
      if(!${timer})pace.k=.3;const k0=pace.k;for(let i=0;i<1800;i++){t+=33.3;paceStep(33.3,t);sum+=pace.k;n++}const busy=sum/n/k0;
      /* now a scene that really is too slow: the cost follows k */
      pace.k=k0;pace.probe=null;pace.until=0;let ms=0;for(let i=0;i<400;i++){ms=16.7*Math.ceil(26*pace.k/k0/16.7);t+=ms;paceStep(ms,t)}const cured=ms;
      Object.assign(pace,JSON.parse(keep));return {busy,cured}})()`);
    D.notes.push(`pace (${timer?'GPU timer':'no timer'}): keeps ${(100*r.busy).toFixed(0)} % of its budget on a busy machine; a scene that is too slow settles at ${r.cured.toFixed(0)} ms`);
    if(r.busy<.7)D.add('BUG','pace','busy machine '+(timer?'with':'without')+' timer',`the moving picture gives up ${(100-100*r.busy).toFixed(0)} % of its budget though that gains nothing`);
    if(r.cured>20)D.add('BUG','pace','slow scene '+(timer?'with':'without')+' timer',`stays at ${r.cured.toFixed(0)} ms a frame though a lower resolution would help`)}}

/* v19: press the real keys and see where the flight goes: runaway climbs, crawling, bumps, a camera that never stops, land that
   smears (cache layers left behind) or vanishes in the haze */
async function flyCheck(D,p){D.log('fly: hold the keys and see where it goes');
  const fly=(keysOn,secs,after=0)=>p.run(`(()=>{keys.clear();for(const k of ${JSON.stringify(keysOn)})keys.add(k);const out=[],dt=1/30;let t=performance.now()+1e5,lag=0;const go=()=>{t+=33;updateFly(dt);updateBake(t);
      for(let k=0;k<BL;k++)lag=Math.max(lag,Math.max(Math.abs(S.cam.pos[0]-bakeL[k*4]),Math.abs(S.cam.pos[2]-bakeL[k*4+1]))/bakeL[k*4+2]);out.push([...S.cam.pos,S.cam.pos[1]-groundY(S.cam.pos[0],S.cam.pos[2])])};
      for(let i=0;i<${secs}*30;i++)go();keys.clear();let stop=0;for(;stop<${after}*30&&flying();stop++)go();return {out,lag,stop:stop/30}})()`);
  const stripes=(r,n)=>{if(r.lag>.168)D.add('BUG','fly',n+': land cache',`a layer of the land cache lags ${(r.lag*100).toFixed(0)} % of its size behind the camera (16.7 % allowed): the land smears into stripes`)};
  await p.scene('');let r=await fly(['KeyW','KeyE','ShiftLeft'],6);stripes(r,'climb');const y=r.out.map(q=>q[1]),y2=y[59],top=Math.max(...y);
  D.notes.push(`fly: Shift+W+E climbs to ${y2.toFixed(0)} m in 2 s, ${top.toFixed(0)} m in 6 s`);if(y2>1200||top>4200)D.add('BUG','fly','climb',`runs away: ${y2.toFixed(0)} m up after 2 s, ${top.toFixed(0)} m after 6 s`);
  /* is there still land to be seen from up there? the same view with and without haze, no clouds */
  await p.run('{S.cam.pitch=-.35;S.sky.cloudCover=0;changed();0}');await p.maps();const con=s=>{const a=L8(s).subarray(0,s.w*s.h>>1),m=meanOf(a);let v=0;for(const q of a)v+=(q-m)**2;return Math.sqrt(v/a.length)};
  const seen=await p.shot({w:240,h:150,live:true}),hz=await p.run('S.sky.haze');await p.run('{S.sky.haze=0;S.sky.fogDensity=0;changed();0}');await p.maps();const clear=await p.shot({w:240,h:150,live:true}),q=con(seen)/con(clear);
  D.notes.push(`fly: ${(q*100).toFixed(0)} % of the land's contrast is left from ${top.toFixed(0)} m up`);if(q<.22)D.add('BUG','fly','land from above',`the land vanishes in the haze (${(q*100).toFixed(0)} % of its contrast left): only clouds remain in view`,{pics:[await seen.png(),await clear.png()]});
  await p.scene('');r=await fly(['KeyW'],5,4);stripes(r,'low');const o=r.out,N=150;let jerk=0;for(let i=2;i<N;i++)jerk=Math.max(jerk,Math.abs(o[i][1]-2*o[i-1][1]+o[i-2][1])*900);const low=Math.min(...o.slice(20,N).map(q=>q[3])),v=[];for(let i=30;i<N;i++)v.push(Math.hypot(o[i][0]-o[i-1][0],o[i][2]-o[i-1][2])*30);
  D.notes.push(`fly: W over the land: slowest ${Math.min(...v).toFixed(0)} m/s, lowest ${low.toFixed(1)} m, hardest bump ${(jerk/9.8).toFixed(0)} g, stops in ${r.stop.toFixed(1)} s`);
  if(Math.min(...v)<20)D.add('BUG','fly','crawl',`slows down to ${Math.min(...v).toFixed(0)} m/s near the ground`);if(low<4)D.add('LOOK','fly','scrapes the ground',`${low.toFixed(1)} m above it`);if(jerk>9.8*60)D.add('LOOK','fly','bumps',`${(jerk/9.8).toFixed(0)} g`);if(r.stop>=2)D.add('BUG','fly','stop',`still moving ${r.stop.toFixed(1)} s after the keys are let go`);
  await p.scene('cam(0,-1500,0,0,-.3)');r=await fly(['KeyW','ShiftLeft'],4);stripes(r,'fast');await p.run('{keys.clear();typeof stopFly===\'function\'&&stopFly();0}')}

/* does the shadow on the ground belong to the cloud above it? March the clouds as drawn along the sun ray and compare with the baked map */
async function lightCheck(D,p,src){
  D.log('light: cloud shadows against the clouds themselves');const fn=/float cloudDens\(vec3 p,int o\)/.test(src)?'cloudDens(q,5)':/float cloudDensity\(vec3 p\)/.test(src)?'cloudDensity(q)':null;if(!fn){D.notes.push('light: no density function found, check skipped');return}
  const body=`#version 300 es\n#define REFINE\n#define LITE\n#define LIGHTTEST\n`,ok=await p.run(`(()=>{const s=${JSON.stringify(body)}+FS_SCENE.replace(/#if defined\\((SKYTEST|PICK)\\)\\nvoid main/,(m,a)=>'#if defined(LIGHTTEST)\\nvoid main(){ZERO=min(uFrame,0);gIgnore=-1;vec2 u=gl_FragCoord.xy/uRes-0.5;vec3 g=vec3(uCamPos.x+u.x*16000.,uCloudHeight-600.,uCamPos.z+u.y*16000.);float s0=600./max(uSunDir.y,0.08),s1=(600.+uCloudThick)/max(uSunDir.y,0.08),tau=0.;const int N=64;for(int i=ZERO;i<N;i++){vec3 q=g+uSunDir*mix(s0,s1,(float(i)+0.5)/float(N));tau+=${fn};}tau*=(s1-s0)/float(N)*cloudSl();fragColor=vec4(exp(-tau),cloudT(g,0.),tau,1.);}\\n#elif defined('+a+')\\nvoid main');
    window.__lt=prog('light test',[s],{});return need(__lt)})()`).catch(e=>e.message);
  if(ok!==true){D.notes.push('light: test program did not build: '+ok+' '+p.errs.join(' ').slice(0,300));p.errs.length=0;return}
  for(const [n,code] of Object.entries({cumulus:CLOUDS.cumulus,storm:CLOUDS.storm,wisps:CLOUDS.wisps,high:CLOUDS.cumulus+';S.sun.el=80',thick:CLOUDS.cumulus+';S.sky.cloudThick=1500;S.sky.cloudCover=.6'})){await p.scene(code);
    const a=new Float32Array(Buffer.from(await p.run(`(()=>{const w=96,T=makeTarget(w,w);gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.viewport(0,0,w,w);gl.useProgram(__lt.prog);setUniforms(__lt,{res:[w,w]});gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,dummyTex);gl.drawArrays(gl.TRIANGLES,0,3);const a=new Float32Array(w*w*4);gl.readPixels(0,0,w,w,gl.RGBA,gl.FLOAT,a);freeTarget(T);gl.bindFramebuffer(gl.FRAMEBUFFER,null);let s='';const u=new Uint8Array(a.buffer);for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)})()`),'base64').buffer.slice(0));
    const N=96*96,x=[],y=[];for(let i=0;i<N;i++){x.push(a[i*4]);y.push(a[i*4+1])}const mx=meanOf(x),my=meanOf(y);let xy=0,xx=0,yy=0;for(let i=0;i<N;i++){xy+=(x[i]-mx)*(y[i]-my);xx+=(x[i]-mx)**2;yy+=(y[i]-my)**2}const c=xy/Math.sqrt(xx*yy+1e-9);
    D.notes.push(`light ${n}: map/cloud match ${c.toFixed(2)}, sunlight through ${(my*100).toFixed(0)} % (clouds say ${(mx*100).toFixed(0)} %)`);
    if(xx/N>.004&&c<.75)D.add(c<.5?'BUG':'LOOK','light',n,`shadows on the ground don't match the clouds above (correlation ${c.toFixed(2)})`);if(Math.abs(mx-my)>.18)D.add('LOOK','light',n+': amount',`the ground gets ${(my*100).toFixed(0)} % of the sun, the clouds let ${(mx*100).toFixed(0)} % through`)}}

/* things that arrive late (noise volumes, coverage window): whatever was made before must be made again, or it stays wrong for good.
   Take the noise away, let the shadow map be made without it, give it back, and compare the map with one made from scratch */
async function lateCheck(D,p){if(await p.run("typeof cn==='undefined'||!('done' in cn)")){D.notes.push('late: no noise volumes in this build');return}
  D.log('late: does everything catch up when a map arrives late?');await p.scene(CLOUDS.cumulus);
  const e=await p.run(`(()=>{const rd=()=>{const f=gl.createFramebuffer(),n=256,a=new Uint8Array(n*n*4);gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,cmTex,0);gl.readPixels(384,384,n,n,gl.RGBA,gl.UNSIGNED_BYTE,a);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(f);return a};
    const up=()=>{for(let i=0;i<20;i++)updateCloudMap()};cn.done=false;cm.key='';up();const x=rd();cn.done=true;up();const a=rd();cm.key='';up();const b=rd();let d=0,z=0;for(let i=0;i<a.length;i+=4){if(Math.abs(a[i]-b[i])>12)d++;if(Math.abs(x[i]-b[i])>12)z++}return {stale:d/(a.length/4),can:z/(a.length/4)}})()`);
  D.notes.push(`late: ${(e.can*100).toFixed(1)} % of the shadow map depends on the noise, ${(e.stale*100).toFixed(1)} % stays stale`);
  if(e.stale>.002)D.add('BUG','late','cloud shadows',`${(e.stale*100).toFixed(1)} % of the cloud shadow map stays as it was before the noise arrived`)}

async function finish(D,T0){
  const known=fs.existsSync(KNOWN)?JSON.parse(fs.readFileSync(KNOWN,'utf8')):{};for(const f of D.f)if(known[f.id]!==undefined)f.known=known[f.id]||'accepted';
  D.f.sort((a,b)=>(!!a.known-!!b.known)||(a.sev<b.sev?-1:a.sev>b.sev?1:0));const nu=D.f.filter(f=>!f.known),bugs=nu.filter(f=>f.sev==='BUG').length;
  const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  fs.writeFileSync(path.join(D.out,'report.json'),JSON.stringify({file:D.file||file,seconds:Math.round((Date.now()-T0)/1000),notes:D.notes,findings:D.f.map(({pics,...f})=>f)},null,1));
  fs.writeFileSync(path.join(D.out,'report.html'),`<!DOCTYPE html><meta charset=utf-8><title>Mesa doctor</title><style>body{font:15px/1.45 system-ui;margin:24px auto;max-width:1000px;padding:0 16px;color:#222}img{height:150px;margin:6px 6px 0 0;image-rendering:pixelated}.f{border-top:1px solid #ddd;padding:12px 0}.BUG{color:#b3261e}.LOOK{color:#8a5a00}.known{opacity:.55}code{font-size:12px;background:#f3f3f3;padding:2px 4px;word-break:break-all}</style><h1>Mesa doctor</h1><p>${bugs} bugs, ${nu.length-bugs} to look at, ${D.f.length-nu.length} known · ${new Date().toISOString().slice(0,16)}</p>`+D.f.map(f=>`<div class="f ${f.known?'known':''}"><b class=${f.sev}>${f.sev}</b> <b>${esc(f.check)}</b> · ${esc(f.where)}<br>${esc(f.msg)}${f.cause?`<br>Needs: ${esc(f.cause.join(', ')||'nothing special: happens with default settings')}`:''}${f.known?`<br>Known: ${esc(f.known)}`:''}${f.code?`<br><code>${esc(f.code)}</code>`:''}<br>${(f.pics||[]).map(b=>`<img src="data:image/png;base64,${b.toString('base64')}">`).join('')}</div>`).join('')+`<h2>Measurements</h2><ul>${D.notes.map(n=>`<li>${esc(n)}`).join('')}</ul>`);
  if(flag('accept')&&!D.quiet){for(const f of nu)known[f.id]=f.msg;fs.writeFileSync(KNOWN,JSON.stringify(known,null,1))}
  D.notes.forEach(n=>D.log('  ·',n));for(const f of nu)if(f.cause)D.log(`  needs: ${f.where} <- ${f.cause.join(', ')||'default settings'}`);
  D.log(`\n${bugs} bugs, ${nu.length-bugs} to look at, ${D.f.length-nu.length} known. ${Math.round((Date.now()-T0)/1000)} s. Report: ${D.out}/report.html`);return {findings:D.f,bugs,notes:D.notes}}

/* ---------- is the doctor any good? plant bugs, see if they are found ---------- */
const PLANTS=[
  ['code swallowed by a comment','lint',s=>s.replace('float al=1.-T;','float al=1.-T; // opacity float tq=1.;tq*=2.;'),/lint/],
  ['uniform never set','lint',s=>s.replace("gl.uniform1f(U(p,'uCloudSoft'),K.cloudSoft);",''),/uCloudSoft/],
  ['noise in moving frames','steady',s=>s.replace('(hq?dm*j:0.)','30.*rnd()'),/noise while moving/],
  ['grain in stills','steady',s=>s.replace(/(vec4 clouds\(vec3 ro,vec3 rd,float tEnd\)\{)/,'$1if(HQ&&rnd()<0.5)return vec4(0.);'),/grain/],
  ['ragged moving edges','scene',s=>s.replace(/(vec4 clouds\(vec3 ro,vec3 rd,float tEnd\)\{)/,'$1if(!HQ)rd=normalize(rd+vec3(0.02*sin(gl_FragCoord.y*2.9),0.,0.));'),/ragged/],
  ['moving rays leap through the cloud tops','scene',s=>s.replace('(s+0.75*pow(hf,8.))','s'),/tops: moving vs still/],
  ['NaN in the clouds','scene',s=>s.replace(/(vec4 clouds\(vec3 ro,vec3 rd,float tEnd\)\{)/,'$1if(rd.y>0.2&&rd.y<0.24)return vec4(sqrt(-rd.y));'),/broken pixels/],
  ['moving frames too bright','scene',s=>s.replace(/(vec4 clouds\(vec3 ro,vec3 rd,float tEnd\)\{)/,'$1if(!HQ)return vec4(uSunCol,0.5);'),/moving vs still/],
  ['tile offset forgotten','tiles',s=>s.replace(/(vec4 clouds\(vec3 ro,vec3 rd,float tEnd\)\{)/,'$1if(gl_FragCoord.x<30.)return vec4(0.);'),/tiles/],
  ['a busy machine costs resolution for good','pace',s=>s.replace('else{P.k=p.k;P.probe=null;','else{P.probe=null;'),/pace.*busy/],
  ['shadow map out of step with the clouds','light',s=>s.replace(/(float cloudT\(vec3 p,float lod\)\{)/,'$1p.xz+=1500.;'),/light/],
  ['shadows made before the noise arrived','late',s=>s.replace("K.cloudVol?cn.done+'|'+","K.cloudVol?"),/late/],
  ['jump in a slider','sweep',s=>s.replace(/(vec4 clouds\(vec3 ro,vec3 rd,float tEnd\)\{)/,'$1if(uCloudCover>0.62)return vec4(0.);'),/sweep.*Cover/],
  ['clouds pop while flying','motion',s=>s.replace(/(vec4 clouds\(vec3 ro,vec3 rd,float tEnd\)\{)/,'$1if(ro.x>6.&&ro.x<8.5)return vec4(0.);'),/motion/],
];
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(flag('selftest')){const b=await launch(),src=fs.readFileSync(file,'utf8');let miss=0;const only=val('only','');
    for(const [n,chk,ed,rx] of PLANTS){if(only&&!new RegExp(only).test(chk))continue;const s=ed(src);if(s===src){console.log('SKIP ',n,'(the code it edits has changed: update PLANTS)');miss++;continue}
      const r=await examine(file,{src:s,sky:true,only:chk,quiet:true,browser:b,out:'/tmp/mesa-doctor-self',base:null,scenes:['cumulus','golden','tops']}),hit=r.findings.find(f=>rx.test(f.id));console.log(hit?'found':'MISSED',n,hit?'-> '+hit.id:'('+r.findings.map(f=>f.id).join('; ')+') '+r.notes.join('; '));if(!hit)miss++}
    await b.close();console.log(miss?miss+' missed':'the doctor found every planted bug');process.exit(miss?1:0)}
  const r=await examine(file);process.exit(r.bugs?1:0)}
