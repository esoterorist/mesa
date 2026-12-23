// Fixed cloud pictures, for looking at and for A/B. Usage:
//   node tools/cloudlab.mjs <index.html> <outdir> [scene,scene|all] [spp=12] [still|live|both] [WxH=480x300] [sky]
//   'sky' at the end = fast mode: sky and clouds only, no land (seconds instead of minutes to start)
// Writes <scene>.png (refined) and <scene>-live.png (one moving frame at full size) and sheet.png; prints cost per picture and any errors.
import {open,openSky,sharp} from './lab.mjs';import fs from 'fs';
export const CLOUDS={
 cumulus:"S.sky.cloudVol=true;S.sky.cloudCover=.4;S.sky.cloudThick=700;S.sky.cloudDark=.2;S.sky.horizon='#bcd3ec';S.sky.zenith='#2a62c4';S.sun.el=48;S.sun.az=100;S.sun.color='#fff6ea';cam(0,60,260,0,.22,60)",
 close:"S.sky.cloudVol=true;S.sky.cloudCover=.4;S.sky.cloudThick=800;S.sky.cloudDark=.2;S.sky.horizon='#bcd3ec';S.sky.zenith='#2a62c4';S.sun.el=35;S.sun.az=110;S.sun.color='#fff6ea';cam(0,60,260,.5,.42,28)",
 backlit:"S.sky.cloudVol=true;S.sky.cloudCover=.45;S.sky.cloudThick=600;S.sun.el=24;S.sun.az=0;cam(0,60,260,0,.3,60)",
 golden:"applySky(SKY_PRESETS[1]);S.sky.cloudVol=true;cam(0,60,260,0,.16,60)",
 storm:"applySky(SKY_PRESETS[4]);S.sky.cloudVol=true;cam(0,60,260,0,.14,65)",
 overcast:"S.sky.cloudVol=true;S.sky.cloudCover=.9;S.sky.cloudSoft=.6;S.sky.cloudThick=500;S.sun.el=40;cam(0,60,260,0,.2,60)",
 wisps:"S.sky.cloudVol=true;S.sky.cloudCover=.15;S.sky.cloudSoft=.8;S.sky.cloudThick=350;S.sun.el=40;cam(0,60,260,0,.3,60)",
 above:"S.sky.cloudVol=true;S.sky.cloudCover=.55;S.sky.cloudThick=600;S.sun.el=30;S.sun.az=100;cam(0,-2300,2000,0,-.25,60)",
 tops:"S.sky.cloudVol=true;S.sky.cloudCover=.6;S.sky.cloudThick=700;S.sun.el=15;S.sun.az=80;cam(0,-1750,260,0,-.12,60)",
 inside:"S.sky.cloudVol=true;S.sky.cloudCover=.5;S.sky.cloudThick=700;S.sun.el=40;S.sun.az=100;cam(0,-1250,600,0,.02,60)",
 horizon:"S.sky.cloudVol=true;S.sky.cloudCover=.45;S.sky.cloudThick=600;S.sky.fogDensity=.1;S.sun.el=30;S.sun.az=60;cam(0,160,900,2.4,.05,38)",
 night:"S.sky.cloudVol=true;S.sky.cloudCover=.45;S.sky.cloudThick=600;S.sky.zenith='#03060f';S.sky.horizon='#13203a';S.sky.stars=1;S.sun.el=-20;S.sun.az=30;cam(0,60,260,0,.3,60)",
 shadows:"S.sky.cloudVol=true;S.sky.cloudCover=.55;S.sky.fogDensity=.1;S.sun.el=42;cam(0,420,700,0,-.42)",
};
if(process.argv[1]?.endsWith('cloudlab.mjs')){
  const [,,file,out='/tmp/clouds',which='all',spp='12',mode='both',wh='480x300',sky='']=process.argv;fs.mkdirSync(out,{recursive:true});const [w,h]=wh.split('x').map(Number);
  const names=which==='all'?Object.keys(CLOUDS):which.split(','),p=await (sky==='sky'?openSky:open)(file,{w,h}),cells=[];
  for(const n of names){p.errs.length=0;const r={scene:n};
    try{await p.scene(CLOUDS[n]);
      for(const m of mode==='both'?['still','live']:[mode]){const s=await p.shot({w,h,spp:+spp,live:m==='live'}),f=`${out}/${n}${m==='live'?'-live':''}.png`,b=await s.png();fs.writeFileSync(f,b);cells.push(b);
        let e=0,bad=0;for(let i=0;i<s.hdr.length;i+=4){const v=s.hdr[i]+s.hdr[i+1]+s.hdr[i+2];if(!(v>=0&&v<1e6))bad++;else e+=v/3}r[m]={ms:Math.round(m==='live'?s.ms/2:s.ms/+spp),mean:+(e/(w*h)).toFixed(4),bad}}
    }catch(e){r.fail=e.message.slice(0,400)}
    if(p.errs.length)r.errs=[...new Set(p.errs)].slice(0,4);console.log(JSON.stringify(r))}
  const C=mode==='both'?2:3,tw=w,th=h;if(cells.length)await sharp({create:{width:C*tw,height:Math.ceil(cells.length/C)*th,channels:3,background:'#000'}}).composite(cells.map((input,i)=>({input,left:i%C*tw,top:Math.floor(i/C)*th}))).png().toFile(out+'/sheet.png');
  await p.done()}
