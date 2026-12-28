// Measures the ten solid patterns of the Materials lab: 23 quantiles (at QT) of each one's strength and the mean of its colour coordinate, over 262144 random places.
// Prints the table MQ for index.html (threshold for a given cover, average to fade to in the distance). Run it after changing pattern().  --write puts it in
// Also checks every pattern's slope against finite differences.          node tools/matcal.mjs <index.html> [--write]
import {open} from './lab.mjs';import fs from 'fs';
//        node tools/matcal.mjs --cells     how often the search of only 8 cubes finds the wrong wall, by how far the points may lie off centre
if(process.argv.includes('--cells')){const fr=x=>x-Math.floor(x),h33=p=>{let a=fr(p[0]*.1031),b=fr(p[1]*.1030),c=fr(p[2]*.0973);const d=a*(b+33.33)+b*(a+33.33)+c*(c+33.33);a+=d;b+=d;c+=d;return [fr((a+b)*c)*2-1,fr(2*a*b)*2-1,fr((b+a)*a)*2-1]};
  const ev=(x,J,n8)=>{const i=x.map(Math.floor),f=x.map((v,k)=>v-i[k]);let r1=[9,9,9],r2=[9,9,9],d1=99,d2=99;for(let j=0;j<(n8?8:125);j++){const o=n8?[j&1,(j>>1)&1,j>>2].map((v,k)=>v*(f[k]>.5?1:-1)):[j%5-2,(j/5|0)%5-2,(j/25|0)-2],h=h33(o.map((v,k)=>i[k]+v+17)),r=o.map((v,k)=>v+.5+J*h[k]-f[k]),d=r[0]*r[0]+r[1]*r[1]+r[2]*r[2];if(d<d1){d2=d1;r2=r1;d1=d;r1=r}else if(d<d2){d2=d;r2=r}}
    let e=0,s=0;for(let k=0;k<3;k++){const q=r2[k]-r1[k];e+=q*q;s+=.5*(r1[k]+r2[k])*q}return 1-Math.exp(-3.12*s/Math.sqrt(e))};
  for(const J of [.2,.25,.3,.35,.4,.45]){let c=0;const N=60000;for(let n=0;n<N;n++){const x=[0,0,0].map(()=>(Math.random()-.5)*80);if((ev(x,J,0)<.2)!==(ev(x,J,1)<.2))c++}console.log('off centre by up to',J,': wrong at a wall in',(c*100/N).toFixed(3),'%')}process.exit(0)}
const file=process.argv[2],p=await open(file,{w:64,h:64,edit:s=>s.replace('#elif defined(MATBALL)',`#elif defined(MATCAL)
void main(){vec2 f=floor(gl_FragCoord.xy);vec3 h=fract(vec3(f.x*0.7548776662+f.y*0.5698402910,f.x*0.8191725134+f.y*0.6710436067,f.x*0.5497004779+f.y*0.3247179572));
  vec3 x=(h-0.5)*90.;float U,V;vec3 N=normalize(hash33(f.xyy+0.5)+1e-3);vec4 q=pattern(uSel,x,1e-5,uSample==0?N:vec3(0,1,0),U);
  if(uSample==0){fragColor=vec4(q.x,U,0,0);return;}
  const float e=1.5e-3;vec3 d;N=vec3(0,1,0);for(int i=0;i<3;i++){vec3 o=vec3(i==0?e:0.,i==1?e:0.,i==2?e:0.);d[i]=(pattern(uSel,x+o,1e-5,N,V).x-pattern(uSel,x-o,1e-5,N,V).x)/(2.*e);}
  fragColor=vec4(length(d-q.yzw),length(d),0,0);}
#elif defined(MATBALL)`)});
const r=await p.run(`(()=>{const P=prog('cal',[sceneSrc('LIVE LITE CUSTOM MATCAL')],{own:true});if(!need(P))return 'no';const n=512,T=makeTarget(n,n,F32N,gl.NEAREST),out=[];
 for(let k=0;k<PATS.length;k++){const go=s=>{gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.viewport(0,0,n,n);gl.useProgram(P.prog);setUniforms(P,{res:[n,n]});gl.uniform1i(U(P,'uSel'),k);gl.uniform1i(U(P,'uSample'),s);gl.drawArrays(gl.TRIANGLES,0,3);const a=new Float32Array(n*n*4);gl.readPixels(0,0,n,n,gl.RGBA,gl.FLOAT,a);return a};
  const a=go(0),v=[];let u=0;for(let i=0;i<a.length;i+=4){v.push(a[i]);u+=a[i+1]}v.sort((x,y)=>x-y);const q=[];for(const t of QT)q.push(+v[Math.min(v.length-1,Math.round(clamp(t,.0005,.9995)*(v.length-1)))].toFixed(3));q.push(+Math.max(0,u/(n*n)).toFixed(3));
  const g=go(1),er=[];let m=0;for(let i=0;i<g.length;i+=4){er.push(g[i]);m+=g[i+1]}er.sort((x,y)=>x-y);out.push({q,slope:m/(n*n),err90:er[Math.floor(er.length*.9)]})}return out})()`);
if(typeof r==='string')throw new Error(r+p.errs);if(r.some(o=>!(o.slope>0)))throw new Error('empty measurement, nothing written');
r.forEach((o,k)=>console.log(k,JSON.stringify(o.q),'mean slope',o.slope.toFixed(2),'slope error (90 % below)',o.err90.toFixed(3)));
if(process.argv.includes('--write')){const s=fs.readFileSync(file,'utf8'),t=s.replace(/\/\*MQ\*\/[\s\S]*?\/\*MQ\*\//,'/*MQ*/'+JSON.stringify(r.map(o=>o.q))+'/*MQ*/');fs.writeFileSync(file,t);console.log('written')}
console.log(p.errs);await p.done();process.exit(0);
