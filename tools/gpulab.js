// Loads a build of Mesa into the current page (without touching the visitor's saved scene) and adds __lab helpers.
// Use from a page on the same site: (0,eval)(await (await fetch(RAW+'/tools/gpulab.js')).text()); await __labLoad(RAW+'/index.html')
window.__labLoad=async url=>{const h=await (await fetch(url)).text();
  Storage.prototype.setItem=()=>{};Storage.prototype.getItem=()=>null;Storage.prototype.removeItem=()=>{};
  document.open();document.write(h.replace('window.__mesa={','window.__get=n=>eval(n);window.__mesa={').replace('<head>','<head><script>window.__T0=performance.now();window.__PT=[];(()=>{const P=WebGL2RenderingContext.prototype,l=P.getProgramParameter;P.getProgramParameter=function(p,k){const t=performance.now(),r=l.call(this,p,k);__PT.push(Math.round(performance.now()-t));return r}})()</'+'script>'));document.close();return h.length};
// __labBench(): sets up fixed scenes on the loaded build and times them (ms at 512x320, min of n rounds)
window.__labBench=async(names=['default','objects','water','clouds'],n=10)=>{const S=__mesa.S,T=(x,z)=>__mesa.terrainH(x,z),out={gpu:__mesa.info().gpu};
  const base=JSON.stringify({...S()}),W=()=>S().water.on?S().water.level:-1e9;
  const ob=(type,x,z,s,mat,color)=>{S().objects.push({uid:Math.floor(9e5+Math.random()*1e5),type,pos:[x,Math.max(T(x,z),W())+s*.92,z],size:[s,s,s],rot:20,mat,color,mode:0,blend:8})};
  const cam=(x,y,z,yaw,pitch)=>{const c=S().cam;c.pos=[x,Math.max(T(x,z),S().water.level)+y,z];c.yaw=yaw;c.pitch=pitch};
  const sc={default(){},objects(){ob('cube',-26,120,9,4,'#d0342c');ob('sphere',0,118,9,3,'#ffc25a');ob('cylinder',24,120,8,0,'#a39a8c');ob('sphere',-4,146,5,1,'#ece8e2');ob('tree',48,112,12,9,'#4f7d32');S().sun.el=28;S().sun.az=250;cam(0,22,205,0,-.16)},
    water(){S().sky.fogDensity=.1;S().sun.el=20;ob('sphere',-1130,620,14,2,'#f2f3f5');ob('cube',-1085,625,11,4,'#d0342c');ob('tree',-1165,600,14,9,'#4f7d32');cam(-1190,9,735,.67,-.06)},
    clouds(){S().sun.el=42;S().sky.cloudVol=true;S().sky.cloudCover=.55;S().sky.fogDensity=.1;cam(0,420,700,0,-.42)}};
  const wait=async()=>{const t=performance.now();await new Promise(r=>setTimeout(r,900));while(!(i=>i.bakeOK&&i.shadowMap&&i.gi!==false&&i.built!==false)(__mesa.info())&&performance.now()-t<15000)await new Promise(r=>setTimeout(r,150));await new Promise(r=>setTimeout(r,600))};
  for(const k of names){Object.assign(S(),JSON.parse(base));sc[k]();__mesa.repack();__mesa.markDirty();await wait();const a=__mesa.bench(n),b=__mesa.bench(n);out[k]=[Math.min(a.live,b.live),Math.min(a.liveMed,b.liveMed),Math.min(a.refine,b.refine),Math.min(a.refineMed,b.refineMed)]}
  return JSON.stringify(out)};

window.__labBoot=async()=>{const r={};const T=()=>Math.round(performance.now()-__T0);while(!window.__mesa)await new Promise(r=>setTimeout(r,20));r.script=T();r.link=__PT.slice();
  const L=[];let last=performance.now(),run=true;(function tick(){const t=performance.now();if(t-last>100)L.push(Math.round(t-last)+'@'+Math.round(t-__T0));last=t;if(run)setTimeout(tick,0)})();   // stalls of the page
  while(__mesa.info().picture===false&&T()<60000)await new Promise(r=>setTimeout(r,20));r.picture=T();
  while(!__mesa.info().bakeOK&&T()<60000)await new Promise(r=>setTimeout(r,20));r.bake=T();while(!__mesa.info().shadowMap&&T()<60000)await new Promise(r=>setTimeout(r,20));r.shadow=T();while((__mesa.info().gi===false||__mesa.info().built===false)&&T()<60000)await new Promise(r=>setTimeout(r,20));r.allLight=T();r.link=__PT.slice();run=false;r.stalls=L;return JSON.stringify(r)};

// what re-centring one layer costs while flying (ms: height layer, its shadow layer), and one step of each other upkeep pass
window.__labUpkeep=()=>__get(`(()=>{const px=new Float32Array(4),fin=()=>{gl.bindFramebuffer(gl.FRAMEBUFFER,acc[0].f);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,px)},t=f=>{fin();let m=1e9;for(let i=0;i<5;i++){const a=performance.now();f();fin();m=Math.min(m,performance.now()-a)}return +m.toFixed(2)},o={};
  for(const k of [0,3,7]){const c=[bakeL[k*4],bakeL[k*4+1]];const keys=shadL[k].key;shadL[k].key='';o['bake'+k]=t(()=>bakeLevel(k,c[0],c[1]));shadL[k].key=keys;o['shadow'+k]=t(()=>shadowLevel(k,shadL[k].slot))}
  for(let k=0;k<4;k++)giNewL.set([...giCentre(k),0],k*4);o.giSunlit=t(()=>giSunlit(0));o.giGather=t(()=>giGather(0,0));gi.key='';markDirty();return JSON.stringify(o)})()`);

// v18 cloud timing. Runs on its own and leaves its result in window.__cloudT, so a slow or dropped connection can't lose it:
// start with __labClouds(), read window.__cloudT later. [live, still] ms at 512x320, min of 2 x 8 rounds.
window.__labClouds=(names)=>{const R=window.__cloudT={busy:true};(async()=>{const S=__mesa.S;R.gpu=__mesa.info().gpu;const base=JSON.stringify(S()),nap=t=>new Promise(r=>setTimeout(r,t));
  const wait=async()=>{const t=performance.now();await nap(1500);while(!(i=>i.bakeOK&&i.shadowMap&&i.gi!==false&&i.built!==false)(__mesa.info())&&performance.now()-t<60000)await nap(200);await nap(1500)};
  const sky=o=>Object.assign(S().sky,{cloudVol:true},o),sc={flat(){S().sky.cloudVol=false},opening(){},cumulus(){sky({cloudCover:.4,cloudThick:700});S().sun.el=48;S().cam.pitch=.22},
    storm(){sky({cloudCover:.82,cloudSize:1.4,cloudHeight:700,cloudSoft:.4,cloudDark:.75,cloudThick:900});S().sun.el=22;S().cam.pitch=.14},
    above(){sky({cloudCover:.55,cloudThick:600});S().sun.el=30;S().cam.pos=[0,2300,2000];S().cam.pitch=-.25},inside(){sky({cloudCover:.5,cloudThick:700});S().sun.el=40;S().cam.pos=[0,1250,600];S().cam.pitch=.02}};
  for(const k of names||Object.keys(sc)){Object.assign(S(),JSON.parse(base));sc[k]();__mesa.repack();__mesa.markDirty();await wait();const a=__mesa.bench(8);await nap(300);const b=__mesa.bench(8);R[k]=[Math.min(a.live,b.live),Math.min(a.refine,b.refine)]}
  R.busy=false})().catch(e=>{R.busy=false;R.error=e.message});return 'started'};

// v22 own materials against built-in Stone. Runs on its own, leaves its result in window.__matT (start with __labMats(), read it later: the first draws build pipelines and take a while).
// One ball over 41 % of a 512x320 picture. Variants take turns frame by frame, so a warm or busy machine can't favour one. [ms, difference to Stone] for
// live = one moving picture alone, frame = everything the app does for a moving frame at the window's size (prepass, picture, motion reuse, display; scale 0.5), refine = one sample
window.__labMats=(list,n=24)=>{const R=window.__matT={busy:true,step:''};(async()=>{const G=s=>__get(s),nap=t=>new Promise(r=>setTimeout(r,t));
  G(`(()=>{S.sun.el=30;S.objects=[];repack();const g=terrainH(0,120);S.objects.push({uid:77,type:'sphere',pos:[0,g+22,120],size:[24,24,24],rot:20,mat:0,color:'#857d73',mode:0,blend:8});S.cam.pos=[0,g+24,181];S.cam.yaw=0;S.cam.pitch=-.03;changed();return 0})()`);
  G(`window.__matSet=n=>{const o=S.objects[0],m=n.startsWith('{')?eval('('+n+')'):OWN.find(m=>m.n===n)||(k=>k<0?null:{mat:k,c:MATS[k].c})(MATS.findIndex(m=>m.n===n));delete o.cm;Object.assign(o,{mat:m.cm?standIn(m.cm):m.mat||0,color:m.c||'#857d73',tex:1,gloss:0});if(m.cm)o.cm=JSON.parse(JSON.stringify(m.cm));repack()};
    window.__matOne=(q,T,i)=>{const px=new Float32Array(4),t=performance.now();
      if(q===2){const rw=W,rh=H,aw=Math.ceil(rw/2),ah=Math.ceil(rh/2);if(!liveA||liveA.w<aw||liveA.h<ah){freeTarget(liveA);liveA=makeTarget(Math.ceil(W/2)+1,Math.ceil(H/2)+1,ACC_FMT,gl.NEAREST)}const ph=PHASES[i%4],hist={cam:JSON.parse(JSON.stringify(S.cam)),w:rw,h:rh};
        const pre=prePass(rw,rh,PC*2);scenePass(liveA,acc[1-cur],aw,ah,0,1,{hist,hideSel:true,pre,preCell:PC*2,res:[rw,rh],sub:[2,ph[0],ph[1]]});liveHist=hist;reproPass(acc[cur],acc[1-cur],rw,rh,aw,ah,ph);displayPass(acc[cur],null,W,H,1,1);cur=1-cur;gl.bindFramebuffer(gl.FRAMEBUFFER,acc[1-cur].f)}
      else scenePass(T[0],T[1],512,320,q,1,{hideSel:true,hist:q?null:{cam:JSON.parse(JSON.stringify(S.cam)),w:512,h:320},sample:i,conv:0});
      gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,px);return performance.now()-t};0`);
  R.step='building';G('for(const P of [P_LIVEB,P_SCENEB,P_REPRO]){need(P);P.used=true;const T=TWINS.get(P);if(T){need(T);T.used=true}}0');await nap(4000);
  const T=G('[makeTarget(512,320),makeTarget(512,320)]'),out={};list=['Stone',...list,'Stone '];
  for(const [name,q] of [['live',0],['frame',2],['refine',1]]){R.step=name;const D=list.map(()=>[]);for(let i=0;i<n+2;i++){if(i%2===1||i===0)for(let w=0;w<3;w++){__matSet('Stone');__matOne(q,T,w)}   /* the graphics chip clocks down in every pause: wake it first */
    for(let k=0;k<list.length;k++){__matSet(list[k].trim());const t=__matOne(q,T,i);if(i>1)D[k].push(t)}if(i%2===0)await nap(20);R.step=name+' '+i}
    const med=D.map(a=>a.sort((x,y)=>x-y)[Math.floor(a.length*.4)]);list.forEach((l,k)=>{(out[l]||(out[l]={}))[name]=[+med[k].toFixed(1),((med[k]/med[0]-1)*100).toFixed(1)+' %']})}
  R.out=out;R.busy=false;G('for(const t of [0]);markDirty();0')})().catch(e=>{R.busy=false;R.error=e.message+e.stack});return 'started'};
