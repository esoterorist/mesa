// Loads a build of Mesa into the current page (without touching the visitor's saved scene) and adds __lab helpers.
// Use from a page on the same site: (0,eval)(await (await fetch(RAW+'/tools/gpulab.js')).text()); await __labLoad(RAW+'/index.html')
window.__labLoad=async url=>{const h=await (await fetch(url)).text();
  Storage.prototype.setItem=()=>{};Storage.prototype.getItem=()=>null;Storage.prototype.removeItem=()=>{};
  document.open();document.write(h.replace('window.__mesa={','window.__get=n=>eval(n);window.__mesa={'));document.close();return h.length};
