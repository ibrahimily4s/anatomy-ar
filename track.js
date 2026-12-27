// Finds people with MoveNet MultiPose (Apache 2.0, Google) through TensorFlow.js. Frames never leave the phone.
import {script,TF,model} from './bytes.js';
let net=null,loading=null;const cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
/* Can start quietly in the background; whoever asks later sees the progress from there on. */
let say=null;export function loadTracker(note){if(note)say=note;return loading??=(async()=>{
 say?.('Loading body tracking');if(!self.tf)await script(TF);
 await tf.ready();if(tf.getBackend()==='cpu')throw Error('no graphics support');
 net=await model('movenet-multipose.json','movenet-weights.json',12.6e6,p=>say?.(`Loading body tracking, ${Math.round(p*100)}%`));
 say?.('Warming up');const z=tf.zeros([1,256,256,3],'int32'),o=net.execute(z);await o.data();o.dispose();z.dispose();
 return net;})().catch(e=>{loading=null;throw e;});}
/* Returns up to six people, each 17 points in source pixels. */
export async function detect(src,w,h,long=256){
 const k=long/Math.max(w,h),W=long,HH=long,ox=(long-w*k)/2,oy=(long-h*k)/2; // square with even borders: other shapes shift the points
 if(cv.width!==W||cv.height!==HH){cv.width=W;cv.height=HH;}
 cx.fillRect(0,0,W,HH);cx.drawImage(src,ox,oy,w*k,h*k);
 const out=tf.tidy(()=>net.execute(tf.expandDims(tf.cast(tf.browser.fromPixels(cv),'int32'),0)));
 const d=await out.data();out.dispose();const ppl=[];
 for(let i=0;i<6;i++){const o=i*56,score=d[o+55];if(score<.16)continue;const pts=[];
  for(let j=0;j<17;j++)pts.push({y:(d[o+j*3]*HH-oy)/k,x:(d[o+j*3+1]*W-ox)/k,s:d[o+j*3+2]});
  if(pts[5].s>.1&&pts[6].s>.1&&pts[0].s+pts[5].s+pts[6].s>.6)ppl.push({score,pts});}
 return ppl;}
