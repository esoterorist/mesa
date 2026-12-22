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
  const wait=async()=>{const t=performance.now();await new Promise(r=>setTimeout(r,900));while(!(__mesa.info().bakeOK&&__mesa.info().shadowMap)&&performance.now()-t<15000)await new Promise(r=>setTimeout(r,150));await new Promise(r=>setTimeout(r,600))};
  for(const k of names){Object.assign(S(),JSON.parse(base));sc[k]();__mesa.repack();__mesa.markDirty();await wait();const a=__mesa.bench(n),b=__mesa.bench(n);out[k]=[Math.min(a.live,b.live),Math.min(a.liveMed,b.liveMed),Math.min(a.refine,b.refine),Math.min(a.refineMed,b.refineMed)]}
  return JSON.stringify(out)};

window.__labBoot=async()=>{const r={};const T=()=>Math.round(performance.now()-__T0);while(!window.__mesa)await new Promise(r=>setTimeout(r,20));r.script=T();r.link=__PT.slice();
  while(!__mesa.info().bakeOK&&T()<60000)await new Promise(r=>setTimeout(r,20));r.bake=T();while(!__mesa.info().shadowMap&&T()<60000)await new Promise(r=>setTimeout(r,20));r.shadow=T();return JSON.stringify(r)};
