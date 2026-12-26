// Seven Star crate skin. Coordinates are the box texture's own 1024 space.
// ?map=glow draws the light-up mask instead: red = how hot, green = ball number * 32.
const GLOW = new URLSearchParams(location.search).get('map') === 'glow';
const C = { board:'#ef7a14', inner:'#f6a02c', innerTone:'#ea8a18', ink:'#15161c', tape:'#1b3fae', tapeInk:'#fff', bolt:'#ffd92e', blue:'#1b3fae' };
const FONT = `'Futura','Avenir Next',sans-serif`;
let seed = 77017; const R = () => (seed = (seed*1664525+1013904223)%4294967296)/4294967296;
const parts = []; const add = s => parts.push(s);
let uid = 0;

const starPts = (x,y,r,rot=0) => { let p=''; for(let i=0;i<10;i++){ const a=-Math.PI/2+rot+i*Math.PI/5,q=i%2?r*.42:r; p+=`${(x+Math.cos(a)*q).toFixed(2)},${(y+Math.sin(a)*q).toFixed(2)} `; } return p; };
// Where n stars sit inside a ball of radius 1, and how big they are.
const LAYOUT = {
  1:[[[0,0]],.4], 2:[[[-.27,-.16],[.27,.16]],.29], 3:[[[0,-.3],[-.3,.22],[.3,.22]],.27],
  4:[[[-.26,-.27],[.27,-.23],[-.27,.25],[.26,.29]],.25], 5:[[[0,-.4],[.4,-.09],[.25,.36],[-.25,.36],[-.4,-.09]],.22],
  6:[[[0,-.42],[.4,-.12],[.26,.36],[-.26,.36],[-.4,-.12],[0,.02]],.2],
  7:[[[0,0],[0,-.46],[.4,-.23],[.4,.23],[0,.46],[-.4,.23],[-.4,-.23]],.19],
};
function ball(x,y,r,n,rot=0){
  const [pos,s]=LAYOUT[n], b=r+Math.max(2.2,r*.1), id='g'+(uid++);
  const stars=f=>pos.map(([a,c])=>`<polygon points="${starPts(a*r,c*r,s*r)}" ${f}/>`).join('');
  if(GLOW) return `<g transform="translate(${x} ${y}) rotate(${rot})"><circle r="${b}" fill="#000"/><circle r="${r}" fill="rgb(130,${n*32},0)"/>${stars(`fill="rgb(255,${n*32},0)"`)}</g>`;
  return `<g transform="translate(${x} ${y})">
    <circle cx=".6" cy="1.8" r="${b+.8}" fill="#5a2200" opacity=".38"/><circle r="${b}" fill="#fff"/>
    <radialGradient id="${id}" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#ffe98a"/><stop offset=".3" stop-color="#ffbe2e"/><stop offset=".68" stop-color="#f78a0c"/><stop offset="1" stop-color="#c24a00"/></radialGradient>
    <circle r="${r}" fill="url(#${id})"/>
    <path d="M${-r*.8} ${r*.36}A${r*.88} ${r*.88} 0 0 0 ${r*.8} ${r*.36}A${r*1.05} ${r*1.05} 0 0 1 ${-r*.8} ${r*.36}Z" fill="#ffd36a" opacity=".5"/>
    <g transform="rotate(${rot})">${stars('fill="#d3130f" stroke="#8d0906" stroke-width="'+(r*.02)+'"')}</g>
    <ellipse cx="${-r*.42}" cy="${-r*.56}" rx="${r*.3}" ry="${r*.15}" transform="rotate(-38 ${-r*.42} ${-r*.56})" fill="#fff" opacity=".88"/>
    <circle cx="${-r*.74}" cy="${-r*.2}" r="${r*.055}" fill="#fff" opacity=".8"/></g>`;
}
function bolt(x,y,s,rot,fill){
  const d='M3-11 L-6.5 1.6 L-1 1.6 L-4 11 L7-2.6 L1-2.6 Z', st=GLOW?'#000':'#fff';
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s/22})"><path d="${d}" fill="${st}" stroke="${st}" stroke-width="5" stroke-linejoin="round"/>${GLOW?'':`<path d="${d}" fill="${fill}" stroke="${C.ink}" stroke-width="1.1" stroke-linejoin="round"/>`}</g>`;
}

// ---- board, outside and in
add(`<rect width="1024" height="1024" fill="${GLOW?'#000':C.board}"/><clipPath id="band"><rect y="440" width="1024" height="158"/></clipPath>`);
if(!GLOW) for(const [x0,y0,x1,y1] of [[10,824,962,978],[546,272,942,428],[543,600,946,826]]){
  add(`<rect x="${x0}" y="${y0}" width="${x1-x0}" height="${y1-y0}" fill="${C.inner}"/>`);
  for(let j=0,y=y0+14;y<y1-6;y+=24,j++) for(let x=x0+16+(j%2)*18;x<x1-8;x+=36) add(`<polygon points="${starPts(x,y,6.5)}" fill="${C.innerTone}"/>`);
}

// ---- the sticker pile: hero balls by hand, then smaller ones tucked in around them
const placed=[]; const out=[];
const put=(x,y,r,n,rot,wrap)=>{ placed.push([x,y,r]); for(const dx of wrap?[0,x<80?1024:0,x>944?-1024:0].filter((v,i,s)=>s.indexOf(v)===i):[0]) out.push([r,ball(x+dx,y,r,n,rot)]); };
const keep=[];
function scatter([x0,y0,x1,y1],sizes,wrap,squeeze){
  for(const [r,tries] of sizes) for(let i=0;i<tries;i++){
    const x=x0+R()*(x1-x0), y=y0+R()*(y1-y0);
    if(keep.some(k=>x>k[0]-r*.45&&x<k[2]+r*.45&&y>k[1]-r*.45&&y<k[3]+r*.45)) continue;
    if(placed.some(p=>[-1024,0,1024].some(dx=>Math.hypot(x+dx-p[0],y-p[1])<(r+p[2])*squeeze))) continue;
    put(x,y,r,n7(),(R()-.5)*44,wrap);
  }
}
let bag=[]; const n7=()=>{ if(!bag.length) bag=[1,2,3,4,5,6,7].sort(()=>R()-.5); return bag.pop(); };
const flush=clip=>{ out.sort((a,b)=>a[0]-b[0]); add(`<g ${clip?'clip-path="url(#band)"':''}>${out.map(o=>o[1]).join('')}</g>`); out.length=0; };

keep.push([252,490,466,542],[770,490,986,542],[224,594,371,628],[222,254,344,332]);
// walls
put(46,514,41,4,-8,true); put(158,520,31,7,10,true); put(562,512,40,1,6,true); put(668,520,33,5,-12,true);
put(212,470,25,3,-14,true); put(494,562,27,6,12,true); put(488,470,24,2,8,true); put(228,566,24,5,-6,true);
put(738,566,26,2,14,true); put(746,468,24,6,-10,true); put(1004,470,25,7,8,true); put(1008,560,27,3,-12,true);
scatter([0,446,1024,586],[[21,500],[16,900],[12,1500],[8.5,1500]],true,.93); flush(true);
// lid
put(486,268,33,4,-10); put(400,286,29,7,8); put(196,286,20,2,-8); put(362,394,38,1,0); put(268,392,32,3,-10); put(454,396,33,6,10);
put(206,414,22,5,0); put(512,372,20,2,12);
scatter([190,226,524,442],[[22,500],[16,900],[11,1500],[8,1200]],false,.93); flush();
// underside
scatter([198,590,520,800],[[34,300],[24,600],[16,900],[11,900]],false,.93); flush();

// ---- a few bolts between them
for(const [x,y,s,r,f] of [[330,466,30,18,C.bolt],[424,564,30,-16,C.bolt],[846,466,30,-14,C.bolt],[930,566,30,16,C.bolt],[128,470,24,12,C.bolt],[636,566,24,-14,C.bolt],[318,430,30,24,C.bolt],[438,248,28,-18,C.bolt]]) add(bolt(x,y,s,r,f));

// ---- CHOSEN, where it always was, and the only name on the box
const lock=(x,y,w,f)=>`<svg x="${x}" y="${y}" width="${w}" height="${w*474/2005}" viewBox="0 0 2005 474"><g style="color:${GLOW?'#000':f}">${window.CHOSEN}</g></svg>`;
const plate=(x,y,w)=>{ const h=w*474/2005; return `<rect x="${x-4}" y="${y-4}" width="${w+8}" height="${h+8}" rx="${h/2+4}" fill="${GLOW?'#000':'#fff'}"/>`+lock(x,y,w,C.ink); };
add(plate(250.5,489.5,216)); add(plate(769,489.5,216)); add(plate(222,593,149));

// ---- shipping label, redrawn
const txt=(x,y,s,size,o={})=>`<text x="${x}" y="${y}" font-family="${FONT}" font-weight="${o.w||700}" font-size="${size}" fill="${o.f||C.ink}" text-anchor="${o.a||'start'}">${s}</text>`;
{ const x=222,y=254,w=122,h=76;
  if(GLOW) add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#000"/>`); else {
  let s=`<rect x="${x}" y="${y+1.5}" width="${w}" height="${h}" rx="3" fill="#5a2200" opacity=".35"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#fff"/>`+lock(x+6,y+6,56,C.ink)
   +txt(x+6,y+31,'CONTENTS',4,{w:500})+txt(x+6,y+39,'1 MYSTERY ITEM',7.4)+txt(x+6,y+49,'POWER LEVEL',4,{w:500})+txt(x+6,y+57,'UNKNOWN',7.4);
  let bx=x+6; while(bx<x+72){ const bw=.6+R()*1.6; s+=`<rect x="${bx}" y="${y+61}" width="${bw}" height="11" fill="${C.ink}"/>`; bx+=bw+.6+R()*1.1; }
  add(s+ball(x+97,y+42,18,7,0)); } }

// ---- tape
const tape=(x,y,len,rot=0)=>{ if(GLOW) return `<rect width="${len}" height="24" transform="translate(${x} ${y}) rotate(${rot})" fill="#000"/>`;
  let s=`<rect width="${len}" height="24" fill="${C.tape}"/><path d="M0 .8H${len}M0 23.2H${len}" stroke="#fff" stroke-width=".8" opacity=".3"/>`;
  const n=Math.max(1,Math.round(len/104)),st=len/n;
  for(let i=0;i<n;i++){ const c=st*(i+.5); s+=lock(c-46,4.6,62,C.tapeInk)+`<polygon points="${starPts(c+34,12.4,7.5)}" fill="${C.bolt}"/>`; }
  return `<g transform="translate(${x} ${y}) rotate(${rot})">${s}</g>`; };
add(tape(204,331,313)); add(tape(199,669,319)); add(tape(95,583,138,-90)); add(tape(606,583,138,-90));

const svg=document.getElementById('art'); if(GLOW) svg.setAttribute('shape-rendering','crispEdges');
svg.innerHTML=parts.join('');

// ---- cardboard creases and flute, lifted off the old print (every logo patched out)
const img=document.getElementById('base');
if(!GLOW) img.decode().then(()=>{
  const c=document.createElement('canvas'); c.width=c.height=1024; const x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(img,0,0);
  const d=x.getImageData(0,0,1024,1024), p=d.data, g=new Float32Array(1024*1024);
  for(let i=0;i<g.length;i++){ const r=p[i*4],gg=p[i*4+1],b=p[i*4+2]; const grey=Math.max(r,gg,b)-Math.min(r,gg,b)<10&&r<80&&r>50; g[i]=grey?-1:.3*r+.59*gg+.11*b; }
  const src=Float32Array.from(g), REF=128;
  const patches=[[3,460,90,566],[92,445,122,583],[162,453,203,496],[163,518,204,572],[244,483,472,546],[508,450,567,532],[602,448,633,582],[684,452,725,494],[685,510,726,578],[763,483,991,546],[214,247,347,331],[458,234,508,294],[296,360,424,444],[203,327,519,359],[216,588,377,634],[196,665,522,697]];
  for(const [x0,y0,x1,y1] of patches){ const w=x1-x0,h=y1-y0,sx=50,sy=838,SH=108;
    const at=(X,Y)=>src[(sy+(Math.floor(Y/SH)%2?SH-1-Y%SH:Y%SH))*1024+sx+X];
    let m=0; for(let Y=0;Y<h;Y++)for(let X=0;X<w;X++)m+=at(X,Y); m/=w*h;
    const ring=[]; for(let X=x0-5;X<x1+5;X++)for(const Y of [y0-4,y0-3,y1+3,y1+4]) ring.push(src[Y*1024+X]); for(let Y=y0;Y<y1;Y++)for(const X of [x0-4,x0-3,x1+3,x1+4]) if(X>=0) ring.push(src[Y*1024+X]);
    const ok=ring.filter(v=>v>110).sort((a,b)=>a-b), lvl=ok[ok.length>>1]||REF;
    for(let Y=0;Y<h;Y++)for(let X=0;X<w;X++) g[(y0+Y)*1024+x0+X]=lvl+(at(X,Y)-m); }
  for(let i=0;i<g.length;i++){ const v=g[i]<0?1:Math.min(1,Math.max(.3,1-(REF+6-g[i])/REF)); p[i*4]=p[i*4+1]=p[i*4+2]=v*255; p[i*4+3]=255; }
  x.putImageData(d,0,0);
  const o=document.getElementById('board'),ox=o.getContext('2d'); ox.imageSmoothingQuality='high'; ox.drawImage(c,0,0,4096,4096);
});
