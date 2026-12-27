import * as THREE from 'three';
import {FACTS} from './facts.js';
import {BONES,skin,solve} from './rig.js';
import {bytes} from './bytes.js';
import {loadTracker,detect} from './track.js';
const $=i=>document.getElementById(i);
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;

/* Layers, outermost first. peel = n means everything outside layer n is gone. */
const LAYERS=[
 {n:'Skin',sub:'Vessels and organs beneath',c:'#e9b596',mode:'glass'},
 {n:'Muscles',sub:'Skin removed',c:'#c4574c',mode:'solid'},
 {n:'Vessels',sub:'Arteries red, veins blue',c:'#e23b2c',mode:'solid'},
 {n:'Organs',sub:'Chest and belly organs',c:'#d99a72',mode:'solid'},
 {n:'Nerves',sub:'Brain and spinal cord',c:'#f2c14e',mode:'solid'},
 {n:'Bones',sub:'The full skeleton',c:'#f3ead6',mode:'solid'}];
const NERVOUS=new Set(['brain','brainstem','cerebellum','pituitary','spinal_cord','cranial_nerves']);
const layerOf=o=>NERVOUS.has(o.k)?4:{skin:0,muscles:1,vessels:2,organs:3,nerves:4,skeleton:5}[o.s];

/* ---------- renderer ---------- */
const R=new THREE.WebGLRenderer({canvas:$('gl'),alpha:true,antialias:true,powerPreference:'high-performance'});
R.setPixelRatio(Math.min(devicePixelRatio||1,2));R.setClearColor(0,0);
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(40,1,.05,30);
const root=new THREE.Group(),tiltG=new THREE.Group(),turn=new THREE.Group(),body=new THREE.Group();
scene.add(root);root.add(tiltG);tiltG.add(turn);turn.add(body);
const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1.3,1),new THREE.ShaderMaterial({transparent:true,depthWrite:false,
 vertexShader:'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'varying vec2 u;void main(){float d=clamp(1.-length(u),0.,1.);gl_FragColor=vec4(0.,0.,0.,d*d*.6);}'}));
shadow.rotation.x=-Math.PI/2;body.add(shadow);

const flat=new THREE.OrthographicCamera(0,1,0,-1,-9000,9000);   // person mode draws in screen pixels
const G={uRig:{value:0},uB:{value:Array.from({length:BONES},()=>new THREE.Matrix4())},uPick:{value:0},uT:{value:0},uFlow:{value:1},uHeart:{value:new THREE.Vector3(0,1.27,0)}};
const VS=`varying vec3 vN,vV,vP;uniform vec3 uMin;uniform float uS,uRig;uniform mat4 uB[${BONES}];attribute vec4 bone;
void main(){vP=position*uS+uMin;
 if(uRig>.5){mat4 b=uB[int(bone.x+.5)]*(1.-bone.z/255.)+uB[int(bone.y+.5)]*(bone.z/255.);
  vN=normalize(mat3(b)*normal);vV=vec3(0.,0.,1.);gl_Position=projectionMatrix*vec4((b*vec4(vP,1.)).xyz,1.);return;}
 vec4 m=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=-m.xyz;gl_Position=projectionMatrix*m;}`;
const FS=`precision highp float;varying vec3 vN,vV,vP;
uniform vec3 uC,uHeart;uniform float uT,uFlow,uTop,uSplit,uGlass,uKind,uSel,uDim,uPick,uId;
float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 if(vP.y>uTop)discard;
 if(uSplit>-5.){if(uGlass>.5?vP.y>uSplit:vP.y<=uSplit)discard;}
 if(uPick>.5){gl_FragColor=vec4(uId/255.,1.,0.,1.);return;}
 vec3 N=normalize(vN),V=normalize(vV);if(dot(N,V)<0.)N=-N;
 float nv=clamp(dot(N,V),0.,1.),rim=1.-nv;vec3 c=uC;float a=1.;
 if(uGlass<.5){
  if(uKind==1.){float f=ns(vP*vec3(420.,26.,420.));c*=.74+.46*f;c=mix(c,vec3(.93,.78,.7),smoothstep(.72,1.,f)*.25);}
  else if(uKind==3.)c*=.86+.26*ns(vP*140.);
  else if(uKind==5.)c*=.9+.14*ns(vP*110.);
  vec3 L=normalize(vec3(-.35,.75,.65));float d=max(dot(N,L),0.),b=max(dot(N,normalize(vec3(.7,-.1,.4))),0.);
  float sp=pow(max(dot(N,normalize(L+V)),0.),38.);
  c=c*(.34+.78*d+.18*b)*(.62+.38*nv)+sp*(uKind==5.?.12:.26);
  if(uKind==2.&&uFlow>0.){float w=pow(.5+.5*sin(distance(vP,uHeart)*9.-uT*6.6),7.);c+=uC*w*.75*uFlow;}
 }else{float r=pow(rim,2.2);a=uKind==0.?.05+.62*r:.035+.3*r;c=mix(c,vec3(1.,.95,.9),r*.55);}
 float e=1.-smoothstep(0.,.012,uTop-vP.y);if(uTop<1.8&&e>0.){c=mix(c,vec3(1.,.86,.62),e);a=max(a,e*.75);}
 c+=uSel*vec3(.34,.26,.08)*(.55+rim);a*=uDim;
 gl_FragColor=vec4(c,a);}`;

/* ---------- state ---------- */
let place3='people',people=[],seen=0;                             // 'people' maps onto a person, 'room' stands the body in the room
let H=1.72,parts=[],byKey={},peel=0,peelTo=null,sex='male',sel=null,solo=false,flow=!calm,dirty=true;
let mode='studio',motion=false,quat=null,stream=null;           // studio | photo | camera
const view={yaw:0,tilt:0,x:0,y:0,dist:3},cache={};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/* ---------- loading ---------- */
async function fetchBody(s){return cache[s]??=await bytes(`body-${s}.json`,{male:10195363,female:11063807}[s],(p,got)=>{
  $('load').firstChild.style.width=p*100+'%';$('wText').textContent=`Loading the body, ${(got/1e6).toFixed(1)} MB`;});}
async function loadBody(s){
 $('wait').hidden=false;$('ctl').hidden=true;$('load').firstChild.style.width=0;
 let buf;try{buf=await fetchBody(s);}catch(e){$('wText').textContent='The body did not load. Check your connection and reload the page.';return;}
 select(null);for(const p of parts){body.remove(p.solid,p.glass);p.solid.geometry.dispose();p.solid.material.dispose();p.glass.material.dispose();}
 const n=new DataView(buf).getUint32(0,true),h=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))),base=4+n;
 parts=[];byKey={};H=0;
 for(const o of h.list){
  const g=new THREE.BufferGeometry(),at=base+o.o,L=layerOf(o),p3=new Uint16Array(buf,at,o.v*3),n3=new Int8Array(buf,at+o.v*6+o.i*2,o.v*3),pos=new Uint16Array(o.v*4),nor=new Int8Array(o.v*4);
  for(let i=0,a=0,b=0;i<o.v;i++,a+=3,b+=4){pos[b]=p3[a];pos[b+1]=p3[a+1];pos[b+2]=p3[a+2];nor[b]=n3[a];nor[b+1]=n3[a+1];nor[b+2]=n3[a+2];}
  g.setAttribute('position',new THREE.BufferAttribute(pos,4));
  g.setAttribute('normal',new THREE.BufferAttribute(nor,4,true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf,at+o.v*6,o.i),1));
  const q=v=>new THREE.Vector3(...v.map((x,i)=>(x-h.min[i])/h.S));
  g.boundingBox=new THREE.Box3(q(o.lo),q(o.hi));g.boundingSphere=g.boundingBox.getBoundingSphere(new THREE.Sphere());
  const mk=gl=>{const m=new THREE.Mesh(g,new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:FS,transparent:!!gl,depthWrite:!gl,side:gl?THREE.FrontSide:THREE.DoubleSide,
    uniforms:{...G,uMin:{value:new THREE.Vector3(...h.min)},uS:{value:h.S},uC:{value:new THREE.Color().setStyle(o.c,THREE.LinearSRGBColorSpace)},uTop:{value:9},uSplit:{value:-9},uGlass:{value:gl},uKind:{value:L},uSel:{value:0},uDim:{value:1},uId:{value:parts.length+1}}}));
   m.scale.setScalar(h.S);m.position.set(...h.min);m.renderOrder=gl?10-L:0;m.frustumCulled=!G.uRig.value;body.add(m);return m;};
  const base2=o.k.replace(/_[lr]$/,'');g.setAttribute('bone',new THREE.BufferAttribute(skin({k:o.k,base:base2},g.attributes.position.array,o.v,h.S,h.min,s),4));
  const p={...o,L,base:base2,solid:mk(0),glass:mk(1)};p.solid.userData.p=p;parts.push(p);byKey[o.k]=p;H=Math.max(H,o.hi[1]);
 }
 const ht=byKey.heart;if(ht)G.uHeart.value.set(...ht.lo.map((v,i)=>(v+ht.hi[i])/2));
 body.position.y=-H/2;$('wait').hidden=true;$('ctl').hidden=false;
 sex=s;apply();fit();list();segs();
}

/* ---------- what is visible ---------- */
/* On a real person the body surface is left out: their own skin and clothes stay as they are. */
const SURFACE=/^(skin|breast|reproductive|vagina)$/,rigged=()=>G.uRig.value>.5;
const cutFor=L=>{const t=clamp(peel-L,0,1);return t<=0?9:t>=1?-9:H*1.01*(1-t);};
function apply(){
 for(const p of parts){
  if(rigged()&&SURFACE.test(p.base)){p.solid.visible=p.glass.visible=false;continue;}
  const L=LAYERS[p.L],top=cutFor(p.L),alone=solo&&sel,me=p===sel;
  let solid=false,glass=false,split=-9;
  if(alone){solid=me&&p.L>0;glass=(me&&!p.L)||(!me&&p.L===0);}
  else if(top>-5&&L.mode!=='off'){
   if(L.mode==='glass')glass=true;
   else if(p.L===1&&LAYERS[0].mode!=='off'){const s=cutFor(0);     // muscle under skin stays glassy until the skin is off
    if(s>5)glass=true;else if(s<-5)solid=true;else{solid=glass=true;split=s;}}
   else if(p.L>2&&LAYERS[2].mode!=='off'&&peel>1&&peel<3){const s=cutFor(2);   // ghost what sits behind the vessels until they come off
    if(s>5)glass=true;else{solid=glass=true;split=s;}}
   else solid=true;
  }
  p.solid.visible=solid;p.glass.visible=glass;
  for(const m of[p.solid,p.glass]){const u=m.material.uniforms;u.uTop.value=alone?9:top;u.uSplit.value=split;u.uSel.value=me&&!alone?1:0;u.uDim.value=1;}
 }
 dirty=true;
}
const ends=LAYERS.map((l,i)=>`${l.c} ${i*20-(i?10:0)}% ${Math.min(100,i*20+10)}%`).join(',');
$('peelR').style.setProperty('--trk',`linear-gradient(90deg,${ends})`);
$('stops').innerHTML=LAYERS.map((l,i)=>`<button data-i="${i}">${l.n}</button>`).join('');
function setPeel(v){
 peel=clamp(v,0,5);$('peelR').value=peel;const i=Math.min(5,Math.round(peel)),whole=Math.abs(peel-i)<.02;
 const l=LAYERS[whole?i:Math.floor(peel)];$('lName').textContent=whole?l.n:l.n;
 $('lSub').textContent=whole?l.sub:`Coming off, ${LAYERS[Math.floor(peel)+1].n.toLowerCase()} below`;
 $('peelR').setAttribute('aria-valuetext',$('lName').textContent);
 [...$('stops').children].forEach((b,k)=>b.setAttribute('aria-pressed',whole&&k===i));
 $('prev').disabled=peel<=0;$('next').disabled=peel>=5;apply();
}
function goPeel(v){if(solo){solo=false;$('cSolo').setAttribute('aria-pressed',false);$('cSolo').textContent='Show alone';}calm?setPeel(v):(peelTo=clamp(v,0,5));}
$('peelR').oninput=e=>{peelTo=null;if(solo)goPeel(+e.target.value);peelTo=null;setPeel(+e.target.value);};
$('stops').onclick=e=>{const b=e.target.closest('button');if(b)goPeel(+b.dataset.i);};
$('next').onclick=()=>goPeel(Math.floor((peelTo??peel)+.001)+1);
$('prev').onclick=()=>goPeel(Math.ceil((peelTo??peel)-.001)-1);

/* ---------- selection ---------- */
function select(p,alone=false){
 sel=p;solo=!!p&&alone;$('card').hidden=!p;
 if(p){$('note').hidden=true;$('cName').textContent=p.n;$('sys').textContent=p.g;$('cFact').textContent=FACTS[p.base]||'';
  $('cSolo').textContent=solo?'Show in body':'Show alone';$('cSolo').setAttribute('aria-pressed',solo);}
 apply();
}
$('cX').onclick=()=>select(null);$('cSolo').onclick=()=>select(sel,!solo);
/* Tap to name: draw part numbers into a small square under the finger and take the nearest. */
const PK=15,pt=new THREE.WebGLRenderTarget(PK,PK),px=new Uint8Array(PK*PK*4);
function tap(x,y){
 if(!parts.length)return;if(flipped())x=innerWidth-x;
 const c=rigged()?flat:cam,v=c.view?{...c.view}:null,pad=v?.enabled?v.offsetY:0,lit=parts.map(p=>[p.solid.visible,p.glass.visible]);
 const pass=glass=>{parts.forEach((p,i)=>{p.solid.visible=!glass&&lit[i][0];p.glass.visible=glass&&lit[i][1];});shadow.visible=false;
  R.setRenderTarget(pt);R.clear();draw();R.readRenderTargetPixels(pt,0,0,PK,PK,px);R.setRenderTarget(null);
  let best=null,bd=1e9;for(let i=0;i<PK*PK;i++){if(!px[i*4+1])continue;const d=(i%PK-7)**2+((i/PK|0)-7)**2;if(d<bd){bd=d;best=parts[px[i*4]-1];}}return best;};
 pose();G.uPick.value=1;c.setViewOffset(innerWidth,innerHeight,x-PK/2,y-PK/2+pad,PK,PK);c.updateProjectionMatrix();
 const hit=pass(false)||pass(true);
 G.uPick.value=0;if(c===flat)c.clearViewOffset();else lens();c.updateProjectionMatrix();
 parts.forEach((p,i)=>{[p.solid.visible,p.glass.visible]=lit[i];});select(hit,!!hit&&solo&&hit===sel);
}
/* One pass per person when mapped onto people, one plain pass otherwise. */
function draw(){
 if(!rigged()){R.render(scene,cam);return;}
 const live=people.filter(p=>p.cur);if(!live.length){if(!G.uPick.value)R.clear();return;}
 const keep=R.autoClear;R.autoClear=false;R.clear();
 live.sort((a,b)=>a.size-b.size).slice(-3).forEach((p,i)=>{if(i)R.clearDepth();p.B.forEach((m,j)=>G.uB.value[j].copy(m));R.render(scene,flat);});
 R.autoClear=keep;
}
const hitsBox=$('hits');
function list(){const q=$('q').value.trim().toLowerCase(),words=q.split(/\s+/);
 const r=parts.filter(p=>words.every(w=>(p.n+' '+p.g+' '+LAYERS[p.L].n).toLowerCase().includes(w))).sort((a,b)=>a.n.localeCompare(b.n));
 hitsBox.replaceChildren(...r.map(p=>{const b=document.createElement('button'),s=document.createElement('span');b.append(p.n);s.textContent=LAYERS[p.L].n;b.append(s);b.onclick=()=>{close();select(p,true);};return b;}));
 if(!r.length)hitsBox.textContent='No part matches. Try a simpler word, such as "arm" or "vein".';}
$('q').oninput=list;

/* ---------- options ---------- */
function seg(el,opts,cur,fn){el.replaceChildren(...opts.map(([v,t])=>{const b=document.createElement('button');b.textContent=t;b.setAttribute('aria-pressed',v===cur);b.onclick=()=>fn(v);return b;}));}
function segs(){
 seg($('sex'),[['male','Male'],['female','Female']],sex,v=>{if(v!==sex){close();loadBody(v);}});
 seg($('flow'),[[true,'On'],[false,'Off']],flow,v=>{flow=v;G.uFlow.value=v?1:0;dirty=true;segs();});
 $('lays').replaceChildren(...LAYERS.map((l,i)=>{const d=document.createElement('div'),s=document.createElement('div');d.className='lay';s.className='seg';d.append(l.n,s);
  seg(s,i?[['solid','Solid'],['glass','Clear'],['off','Hidden']]:[['glass','Clear'],['off','Hidden']],l.mode,v=>{l.mode=v;apply();segs();});return d;}));
 $('oClear').hidden=mode!=='photo';
}
const close=()=>{$('sFind').hidden=$('sOpt').hidden=true;};
$('bFind').onclick=()=>{close();$('sFind').hidden=false;$('q').value='';list();};
$('bOpt').onclick=()=>{close();segs();$('sOpt').hidden=false;};
document.querySelectorAll('[data-x]').forEach(b=>b.onclick=close);
addEventListener('keydown',e=>{if(e.key==='Escape'){close();select(null);}});

/* ---------- camera, photo and motion ---------- */
function say(t,photo=true){select(null);$('nText').textContent=t;$('nPhoto').hidden=!photo;$('note').hidden=false;}
$('nX').onclick=()=>{$('note').hidden=true;};
$('nPhoto').onclick=$('oPhoto').onclick=()=>$('file').click();
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;stopCam();if($('pic').src)URL.revokeObjectURL($('pic').src);
 $('pic').src=URL.createObjectURL(f);$('pic').hidden=false;$('note').hidden=true;close();setMode('photo');photoPeople();};
$('oClear').onclick=()=>{$('pic').hidden=true;setMode('studio');close();};
/* ---------- following real people ---------- */
let trackOn=false;
function setRig(on){G.uRig.value=on?1:0;for(const p of parts)p.solid.frustumCulled=p.glass.frustumCulled=!on;$('gl').style.opacity=on?strength:1;$('side').hidden=on;if(!on)people=[];layPhoto();apply();}
let strength=.9;$('str').oninput=e=>{strength=+e.target.value;if(rigged())$('gl').style.opacity=strength;};
const hint=t=>{$('hint').textContent=t||'';$('hint').hidden=!t;};
/* source pixels to screen pixels, matching object-fit (camera fills the screen, a photo is shown whole) */
let facing='environment';
const flipped=()=>mode==='camera'&&facing==='user';
const mirror=()=>{const t=flipped()?'scaleX(-1)':'';$('vid').style.transform=t;$('gl').style.transform=t;};
const toScreen=(w,h)=>{
 if(mode!=='photo'){const k=Math.max(innerWidth/w,innerHeight/h);return{k,x:(innerWidth-w*k)/2,y:(innerHeight-h*k)/2};}
 const top=$('top').offsetHeight,room=innerHeight-top-$('peel').offsetHeight-20,k=Math.min(innerWidth/w,room/h);
 return{k,x:(innerWidth-w*k)/2,y:top+(room-h*k)/2};};
/* A photo sits between the bars, and the overlay is trimmed to its edges. */
function layPhoto(){const im=$('pic'),c=$('gl').style;if(mode!=='photo'||!im.naturalWidth){c.clipPath='';return;}
 const w=im.naturalWidth,h=im.naturalHeight,m=toScreen(w,h);Object.assign(im.style,{left:m.x+'px',top:m.y+'px',width:w*m.k+'px',height:h*m.k+'px'});
 c.clipPath=rigged()?`inset(${m.y}px ${innerWidth-m.x-w*m.k}px ${innerHeight-m.y-h*m.k}px ${m.x}px)`:'';}
function take(found,w,h,snap){
 const m=toScreen(w,h),old=people;people=[];
 for(const f of found){const k=f.pts.map(p=>({x:p.x*m.k+m.x,y:p.y*m.k+m.y,s:p.s})),mx=(k[5].x+k[6].x)/2,my=(k[5].y+k[6].y)/2;
  const size=Math.hypot((k[11].x+k[12].x)/2-mx,(k[11].y+k[12].y)/2-my)+Math.hypot(k[5].x-k[6].x,k[5].y-k[6].y);
  let b=null,bd=size*.9;for(const o of old){if(people.includes(o))continue;const d=Math.hypot(o.mx-mx,o.my-my);if(d<bd){bd=d;b=o;}}
  b??={memo:{},B:Array.from({length:BONES},()=>new THREE.Matrix4())};Object.assign(b,{to:k,mx,my,size,at:performance.now()});if(snap||!b.cur||!b.cur.every(c=>isFinite(c.x+c.y))||!isFinite(b.memo.th??0)){b.memo={};b.cur=k.map(p=>({...p}));}people.push(b);}
 for(const o of old)if(!people.includes(o)&&performance.now()-o.at<350)people.push(o);           // ride out a dropped frame
 seen=people.length;dirty=true;}
function follow(dt){for(const p of people){if(!p.cur)continue;
  p.cur.forEach((c,i)=>{const t=p.to[i],d=Math.hypot(t.x-c.x,t.y-c.y),g=1-Math.exp(-dt*(13+45*Math.min(1,d/(p.size*.12))));c.x+=(t.x-c.x)*g;c.y+=(t.y-c.y)*g;c.s+=(t.s-c.s)*Math.min(1,dt*10);});
  solve(p.cur,sex,H,p.B,p.memo,dt);}}
async function startTracking(){
 if(trackOn)return;trackOn=true;let miss=0;
 try{await loadTracker(hint);}catch(e){trackOn=false;hint('');if(mode==='camera'&&place3==='people'){setPlace('room');say('Body tracking did not load, so the body stands in the room instead. Tap On people to try again. ('+(e?.message||e)+')',false);console.error(e);}return;}
 hint('Point the camera at a person');
 while(mode==='camera'&&place3==='people'){
  const v=$('vid');if(v.readyState<2||document.hidden){await new Promise(r=>setTimeout(r,120));continue;}
  try{const f=await detect(v,v.videoWidth,v.videoHeight,256);if(mode!=='camera'||place3!=='people')break;take(f,v.videoWidth,v.videoHeight);miss=f.length?0:miss+1;hint(miss>8?'No one in view. Step back until their head and hips show.':'');if(f.length)hint('');}
  catch(e){console.error(e);hint('');setPlace('room');say('Body tracking failed on this phone, so the body stands in the room instead.',false);break;}
  await new Promise(r=>requestAnimationFrame(r));}
 trackOn=false;}
async function askMotion(){          // iOS grants motion only from inside a tap, so this runs first thing in the tap on In the room
 let ok='granted';try{if(typeof DeviceOrientationEvent!=='undefined'&&DeviceOrientationEvent.requestPermission)ok=await DeviceOrientationEvent.requestPermission();}catch{ok='denied';}
 if(mode!=='camera'||place3!=='room')return;
 if(ok==='granted'){addEventListener('deviceorientation',onOri);setTimeout(()=>{if(mode==='camera'&&!motion&&place3==='room')say('Motion sensing is off, so the body follows the screen. Drag and pinch to place it.',false);},2500);}
 else say('Motion access was declined, so the body follows the screen. Drag and pinch to place it.',false);}
function setPlace(p){place3=p;for(const b of $('where').children)b.setAttribute('aria-pressed',b.dataset.p===p);hint('');
 if(mode==='camera'){setRig(p==='people');if(p==='people')startTracking();}setMode(mode);}
$('where').onclick=e=>{const b=e.target.closest('button');if(b){setPlace(b.dataset.p);if(b.dataset.p==='room'&&!motion)askMotion();}};
async function photoPeople(){
 const im=$('pic');setRig(false);
 try{await im.decode();layPhoto();await loadTracker(hint);const f=await detect(im,im.naturalWidth,im.naturalHeight,448);hint('');if(mode!=='photo')return;
  if(f.length){setRig(true);take(f,im.naturalWidth,im.naturalHeight,true);}else say('No person was found in this photo, so the body stands in front of it. A photo that shows the head and hips works best.');}
 catch(e){console.error(e);hint('');say('Body tracking did not load, so the body stands in front of the photo.');}}
function setMode(m){mode=m;mirror();layPhoto();document.querySelector('h1').style.visibility=m==='camera'?'hidden':'';$('bCam').hidden=m!=='camera';$('bCam').textContent=facing==='user'?'Back camera':'Front camera';$('where').hidden=m!=='camera'||facing==='user';if(m==='studio'&&rigged())setRig(false);if(m!=='camera'&&m!=='photo')hint('');$('bAR').textContent=m==='camera'?'Stop camera':'Start camera';$('bAR').className=m==='camera'?'':'go';$('bPlace').hidden=!(m==='camera'&&motion&&place3==='room');fit();}
function onOri(e){
 if(e.alpha==null&&e.beta==null)return;
 const r=Math.PI/180,o=(screen.orientation?.angle??window.orientation??0)*r;
 const q=new THREE.Quaternion().setFromEuler(new THREE.Euler((e.beta||0)*r,(e.alpha||0)*r,-(e.gamma||0)*r,'YXZ'));
 q.multiply(new THREE.Quaternion(-Math.SQRT1_2,0,0,Math.SQRT1_2)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),-o));
 const first=!quat;quat=q;dirty=true;
 if(first&&mode==='camera'){motion=true;setMode('camera');place();}
}
function stopCam(){stream?.getTracks().forEach(t=>t.stop());stream=null;$('vid').srcObject=null;$('vid').hidden=true;removeEventListener('deviceorientation',onOri);motion=false;quat=null;cam.quaternion.identity();}
async function openCam(){
 let s;
 try{if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(Error(),{name:'Missing'});
  s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing},width:{ideal:1280},height:{ideal:720}}});}
 catch(e){setMode('studio');say(e.name==='NotFoundError'?'No camera was found on this device.':e.name==='NotReadableError'?'Another app is using the camera. Close it, then start again.':
  'The camera is blocked. Allow it for this site in your browser settings, or open the link in Safari or Chrome instead of inside another app. You can also use a photo.');return;}
 stream=s;const v=$('vid');v.srcObject=s;v.hidden=false;$('pic').hidden=true;v.play().catch(()=>{});
 s.getVideoTracks()[0].onended=()=>{if(stream!==s)return;stopCam();setMode('studio');say('The camera stopped. Tap Start camera to use it again.',false);};
 people=[];setMode('camera');setPlace(facing==='user'?'people':place3);}
$('bAR').onclick=()=>{if(mode==='camera'){stopCam();setMode('studio');return;}$('note').hidden=true;openCam();};
$('bCam').onclick=()=>{$('note').hidden=true;facing=facing==='user'?'environment':'user';people=[];stopCam();$('bCam').disabled=true;openCam().finally(()=>{$('bCam').disabled=false;});};
/* Stand the body along the line of sight and leave it there while the phone turns. */
const anchor=new THREE.Vector3(0,0,-1);
function place(){if(quat){anchor.set(0,.12,-1).applyQuaternion(quat);anchor.y=clamp(anchor.y,-.75,.6);anchor.normalize();view.x=view.y=0;view.yaw=0;view.dist=2.4;dirty=true;}}
$('bPlace').onclick=place;

/* ---------- view ---------- */
function resize(){R.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;flat.right=innerWidth;flat.bottom=-innerHeight;flat.updateProjectionMatrix();lens();dirty=true;}
function lens(){
 const live=mode==='camera'&&motion;
 const long=62*Math.PI/180;                                       // typical phone main camera, long side of the frame
 cam.fov=mode==='studio'?32:cam.aspect<1?62:2*Math.atan(Math.tan(long/2)/cam.aspect)*180/Math.PI;
 const pad=live?0:($('peel').offsetHeight+12-56)/2;
 cam.setViewOffset(innerWidth,innerHeight,0,pad,innerWidth,innerHeight);cam.updateProjectionMatrix();
}
function fit(){lens();view.x=view.y=view.tilt=view.yaw=0;
 const free=innerHeight-$('peel').offsetHeight-80,t=Math.tan(cam.fov*Math.PI/360);
 view.dist=Math.max(H*1.04/(2*t)*innerHeight/Math.max(free,120),.8/(2*t*cam.aspect));if(motion)place();dirty=true;}
$('bReset').onclick=()=>{select(null);fit();};
$('bFlip').onclick=()=>{const to=view.yaw+Math.PI;if(calm){view.yaw=to;dirty=true;}else spin=to;};
let spin=null;
function pose(){
 if(motion&&quat){
  cam.quaternion.copy(quat);
  const right=new THREE.Vector3().crossVectors(anchor,new THREE.Vector3(0,1,0)).normalize();
  root.position.copy(anchor).multiplyScalar(view.dist).addScaledVector(right,view.x);root.position.y+=view.y;
  root.rotation.y=Math.atan2(-anchor.x,-anchor.z);tiltG.rotation.x=0;
 }else{cam.quaternion.identity();root.position.set(view.x,view.y,-view.dist);root.rotation.y=0;tiltG.rotation.x=view.tilt;}
 turn.rotation.y=view.yaw;shadow.position.y=.002;shadow.visible=!rigged()&&!G.uPick.value&&(mode!=='studio'||view.tilt>-.05);
}
const pts=new Map();let moved=0,last=null,downAt=0;
const mid=()=>{const a=[...pts.values()];return a.length<2?{x:a[0].x,y:a[0].y,d:0}:{x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2,d:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)};};
const gl=$('gl');
gl.onpointerdown=e=>{try{gl.setPointerCapture(e.pointerId);}catch{}pts.set(e.pointerId,{x:e.clientX,y:e.clientY});last=mid();if(pts.size===1){moved=0;downAt=performance.now();}else moved=99;spin=null;};
gl.onpointermove=e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});const m=mid(),dx=m.x-last.x,dy=m.y-last.y;moved+=Math.hypot(dx,dy);if(rigged()){last=m;return;}
 const per=2*view.dist*Math.tan(cam.fov*Math.PI/360)/innerHeight;
 if(pts.size===1&&!e.shiftKey){if(moved>6){view.yaw+=dx*.009;if(motion)view.y-=dy*per;else view.tilt=clamp(view.tilt+dy*.006,-1.2,1.2);}}
 else{view.x+=dx*per;view.y-=dy*per;if(last.d&&m.d)view.dist=clamp(view.dist*last.d/m.d,.25,9);}
 last=m;dirty=true;};
const up=e=>{if(!pts.delete(e.pointerId))return;if(pts.size)last=mid();else if(e.type==='pointerup'&&moved<8&&performance.now()-downAt<500)tap(e.clientX,e.clientY);};
gl.onpointerup=up;gl.onpointercancel=up;
gl.addEventListener('wheel',e=>{e.preventDefault();view.dist=clamp(view.dist*Math.exp(e.deltaY*.0012),.25,9);dirty=true;},{passive:false});

let t0=0,slow=16,lastDraw=0,eased=0;
function frame(t){requestAnimationFrame(frame);step(t);}
function step(t){
 const dt=clamp((t-t0)/1000,0,.05);t0=t;
 if(peelTo!==null){const d=peelTo-peel,s=dt*1.1;if(Math.abs(d)<=s){const v=peelTo;peelTo=null;setPeel(v);}else setPeel(peel+Math.sign(d)*s);}
 if(spin!==null){const d=spin-view.yaw;if(Math.abs(d)<.01){view.yaw=spin;spin=null;}else view.yaw+=d*Math.min(1,dt*7);dirty=true;}
 if(flow&&parts.length&&!document.hidden){G.uT.value+=dt;dirty=true;}
 if(rigged()&&people.length){follow(dt||.016);if(mode==='camera'||people.some(p=>Math.abs(p.memo.th-(p.last??9))>.002))dirty=true;for(const p of people)p.last=p.memo.th;}
 if(!dirty)return;dirty=false;pose();draw();
 if(rigged()&&mode==='camera'){slow=slow*.95+Math.min(200,t-lastDraw)*.05;lastDraw=t;if(slow>48&&R.getPixelRatio()>.9&&t-eased>2500){eased=t;R.setPixelRatio(Math.max(.9,R.getPixelRatio()*.75));resize();}}
}
G.uFlow.value=flow?1:0;addEventListener('resize',()=>{resize();if(!motion)fit();if(mode==='photo'&&rigged())photoPeople();});
resize();setPeel(0);segs();loadBody('male').then(()=>{loadTracker().catch(()=>{});if(!window.__hold)requestAnimationFrame(frame);window.__app={setPeel,view,step,select,byKey:()=>byKey,tap,renderer:R,people:()=>people,rigged};});
document.fonts?.ready.then(()=>{if(!motion)fit();});
