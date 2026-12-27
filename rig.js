// Turns tracked 2D keypoints into bone matrices, and gives each vertex its bones.
import * as THREE from 'three';
const V=(x,y,z=0)=>new THREE.Vector3(x,y,z);
/* Joint centers of the resting model in meters, person's left side (+x). */
const REST={male:{sh:V(.166,1.395,-.02),el:V(.21,1.124,-.032),wr:V(.2525,.891,.014),hp:V(.0957,.894,-.024),kn:V(.0753,.45,-.025),an:V(.087,.066,-.037)},
 female:{sh:V(.1563,1.288,-.035),el:V(.19,1.052,-.031),wr:V(.2195,.84,-.0155),hp:V(.096,.83,-.038),kn:V(.1178,.4544,-.007),an:V(.129,.069,-.025)}};
export const BONES=15; // 0 pelvis 1 chest 2 head | left arm 3 4 5 | right arm 6 7 8 | left leg 9 10 11 | right leg 12 13 14
const flip=(v,s)=>V(v.x*s,v.y,v.z),ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const HEAD=/^(skull|mandible|teeth|brain|brainstem|cerebellum|eye|tongue|pituitary|salivary_glands|cranial_nerves)$/;
const ARM=/^(arteries_arm|veins_arm|upper_arm_muscles|forearm_muscles|hand_muscles)$/,LEG=/^(arteries_leg|veins_leg|gluteal|iliopsoas|adductors|hamstrings|quadriceps|calf|shin_muscles|foot_muscles|patella)$/;
const CAP=/^(deltoid|rotator_cuff|chest_muscles|shoulder_muscles|trapezius|back_muscles)$/;
const RIGID={humerus:0,forearm:1,hand:2,femur:6,lower_leg:7,foot:8,clavicle:-2,scapula:-2,sternum:-2,ribs:-2,pelvis:-3};

export function skin(part,pos,n,S,min,sex){
 const J=REST[sex],base=part.base,sd=/_r$/.test(part.k)?-1:1,A=sd>0?3:6,L=sd>0?9:12,out=new Uint8Array(n*4);
 const j=Object.fromEntries(Object.entries(J).map(([k,v])=>[k,flip(v,sd)])),dir=(a,b)=>b.clone().sub(a).normalize();
 const ua=dir(j.sh,j.el),fa=dir(j.el,j.wr),th=dir(j.hp,j.kn),sn=dir(j.kn,j.an),p=V(0,0),q=V(0,0);
 const at=(o,d)=>q.copy(p).sub(o).dot(d),neck=J.sh.y;
 let fixed=null;if(HEAD.test(base))fixed=2;else if(base in RIGID){const r=RIGID[base];fixed=r===-2?1:r===-3?0:sd>0?3+r:r<3?6+r:6+r;if(r>=6)fixed=L+r-6;}
 for(let i=0;i<n;i++){
  p.set(pos[i*4]*S+min[0],pos[i*4+1]*S+min[1],pos[i*4+2]*S+min[2]);let a=1,b=1,w=0;
  if(fixed!==null)a=b=fixed;
  else if(ARM.test(base)){let d=at(j.wr,fa);if(d>-.03){a=A+1;b=A+2;w=ss(-.03,.03,d);}else if((d=at(j.el,fa))>-.04){a=A;b=A+1;w=ss(-.04,.04,d);}else{a=1;b=A;w=ss(-.03,.06,at(j.sh,ua));}}
  else if(LEG.test(base)){let d=at(j.an,sn);if(d>-.035){a=L+1;b=L+2;w=ss(-.035,.03,d);}else if((d=at(j.kn,sn))>-.05){a=L;b=L+1;w=ss(-.05,.05,d);}else{a=0;b=L;w=ss(-.05,.09,at(j.hp,th));}}
  else{if(p.y>neck+.03){a=1;b=2;w=ss(neck+.035,neck+.13,p.y);}else{a=0;b=1;w=ss(J.hp.y+.06,neck-.08,p.y);
    if(CAP.test(base)){const c=ss(-.01,.08,at(j.sh,ua))*ss(j.sh.x*sd-.05,j.sh.x*sd+.02,p.x*sd);if(c>0){a=1;b=A;w=c;}}}}
  out[i*4]=a;out[i*4+1]=b;out[i*4+2]=Math.round(w*255);}
 return out;}

/* COCO keypoints: 0 nose 1-2 eyes 3-4 ears 5-6 shoulders 7-8 elbows 9-10 wrists 11-12 hips 13-14 knees 15-16 ankles (odd = left).
   k: [{x,y,s}] in screen pixels, y down. Writes 15 matrices into B. memo keeps the turn angle steady between frames. */
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function solve(k,sex,H,B,memo,dt=1){
 const J=REST[sex],pt=i=>V(k[i].x,-k[i].y),ok=(i,t=.16)=>k[i].s>t;
 const sl=pt(5),sr=pt(6),sm=sl.clone().add(sr).multiplyScalar(.5),SW=J.sh.x*2.08,SP=J.sh.y-J.hp.y;
 const across=sl.clone().sub(sr),hips=ok(11)&&ok(12);let hm,up;
 if(hips){hm=pt(11).add(pt(12)).multiplyScalar(.5);up=sm.clone().sub(hm).normalize();}
 else{up=V(-across.y,across.x).normalize();if(up.y<0)up.negate();hm=sm.clone().addScaledVector(up,-across.length()/SW*SP);}
 const spine=Math.max(1,sm.distanceTo(hm)),r=V(up.y,-up.x),f=V(0,0,1),a=spine/SP;
 const s=Math.max(a,Math.min(across.length()/SW,a*1.35)),ky=clamp(a,s*.7,s*1.1);
 /* turn: how narrow the shoulders look, with the side taken from the nose */
 let c=across.dot(r)/(SW*s);c=Math.abs(c)>.84?Math.sign(c):c/.84;
 const nose=pt(0).sub(sm).dot(r);if(ok(0,.3)&&Math.abs(nose)>.03*s)memo.side=Math.sign(nose);
 let th=Math.acos(clamp(c,-1,1))*(memo.side||1);if(memo.th===undefined)memo.th=th;
 let dth=th-memo.th;dth=Math.atan2(Math.sin(dth),Math.cos(dth));memo.th+=dth*Math.min(1,dt*9);th=memo.th;
 const front=Math.cos(th)>=0?1:-1;
 const frame=(u,rr,t,roll)=>{const X=rr.clone().multiplyScalar(Math.cos(t)).addScaledVector(f,-Math.sin(t)),Z=rr.clone().multiplyScalar(Math.sin(t)).addScaledVector(f,Math.cos(t)),Q=new THREE.Quaternion().setFromAxisAngle(f,roll);
  return new THREE.Matrix4().makeBasis(X.applyQuaternion(Q),u.clone().applyQuaternion(Q),Z.applyQuaternion(Q));};
 const lean=v=>clamp(Math.atan2(v.dot(up)*front,Math.max(1,v.dot(r)*front)),-.6,.6)*Math.abs(Math.cos(th));
 /* M maps rest point a to A, turned by R, scaled kl along rest direction d and s across it */
 const put=(i,R,a0,A0,d,kl,sc)=>{const e=kl-sc,m=new THREE.Matrix4().set(sc+e*d.x*d.x,e*d.x*d.y,e*d.x*d.z,0,e*d.y*d.x,sc+e*d.y*d.y,e*d.y*d.z,0,e*d.z*d.x,e*d.z*d.y,sc+e*d.z*d.z,0,0,0,0,1);
  B[i].makeTranslation(A0.x,A0.y,A0.z).multiply(R).multiply(m).multiply(new THREE.Matrix4().makeTranslation(-a0.x,-a0.y,-a0.z));};
 const Y=V(0,1),Rc=frame(up,r,th,lean(across)),Rp=frame(up,r,th,hips?lean(pt(11).sub(pt(12))):0);
 put(0,Rp,V(0,J.hp.y,-.02),hm,Y,ky,s);put(1,Rc,V(0,J.sh.y,-.02),sm,Y,ky,s);
 /* head */
 const rest=V(0,sex==='male'?H-.137:H-.115,-.027);
 if(ok(0)||(ok(3)&&ok(4))){
  const el=pt(3),er=pt(4),ev=el.clone().sub(er),far=ev.length()>.07*s;
  const roll=far?clamp(Math.atan2(ev.dot(up)*front,ev.dot(r)*front),-.9,.9):0,Q=new THREE.Quaternion().setFromAxisAngle(f,roll),r2=r.clone().applyQuaternion(Q),u2=up.clone().applyQuaternion(Q);
  const em=el.clone().add(er).multiplyScalar(.5),no=pt(0).sub(em);
  let yaw=Math.asin(clamp(no.dot(r2)/(.12*s),-1,1));if(front<0)yaw=Math.PI-yaw;
  const pitch=front>0?clamp(Math.asin(clamp((-no.dot(u2)-.02*s)/(.13*s),-1,1)),-.5,.6):0;
  const sh=far?clamp(ev.length()/(.15*Math.max(.5,Math.abs(Math.cos(yaw)))),.85*s,1.3*s):s;
  put(2,frame(u2,r2,yaw,0).multiply(new THREE.Matrix4().makeRotationX(pitch)),rest,em,Y,sh,sh);
 }else put(2,Rc,rest,rest.clone().applyMatrix4(B[1]),Y,s,s);
 /* limbs: root, middle, end; the unseen depth comes from how short each piece looks */
 const limb=(ids,names,i0,par,Rpar,sd,sign)=>{
  const [a0,b0,c0]=names.map(n=>flip(J[n],sd)),A0=ok(ids[0])?pt(ids[0]):a0.clone().applyMatrix4(B[par]);A0.z=a0.clone().applyMatrix4(B[par]).z;
  let R=Rpar,P=A0;
  [[a0,b0,ids[1],i0,sign[0]],[b0,c0,ids[2],i0+1,sign[1]]].forEach(([u,v,id,b,sg],n)=>{
   const d=v.clone().sub(u),L=d.length()*s;d.normalize();const E=d.clone().transformDirection(R);let T;
   if(ok(id)&&(n===0||ok(ids[1]))){T=pt(id);const l=Math.hypot(T.x-P.x,T.y-P.y);T.z=P.z+(l<L*.8?Math.sqrt(L*L*.64-l*l)*sg*front:0);
    if(i0<9&&n===1){const o=T.clone().sub(hm);if(o.dot(up)>-.05*s&&o.dot(up)<spine&&Math.abs(o.dot(r))<.17*s)T.z=front>0?Math.max(T.z,.17*s):Math.min(T.z,-.17*s);}}
   else T=P.clone().addScaledVector(E,L);
   const D=T.clone().sub(P),len=Math.max(1,D.length());D.normalize();
   R=new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(E,D)).multiply(R);
   put(b,R,u,P,d,clamp(len/(L/s),s*.3,s*1.6),s);P=T;});
  const foot=i0>=9;put(i0+2,foot?Rp:R,c0,P,Y,s,s);};
 limb([5,7,9],['sh','el','wr'],3,1,Rc,1,[1,1]);limb([6,8,10],['sh','el','wr'],6,1,Rc,-1,[1,1]);
 limb([11,13,15],['hp','kn','an'],9,0,Rp,1,[1,-1]);limb([12,14,16],['hp','kn','an'],12,0,Rp,-1,[1,-1]);
 return s;}
