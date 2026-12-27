// Binary data travels as base64 text in .json, because the host refuses raw .bin files to some viewers.
const one=s=>{if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);const t=atob(s),u=new Uint8Array(t.length);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);return u;};
export async function bytes(url,total,note){
 let r;for(let n=0;;n++){try{r=await fetch(url);if(r.ok)break;throw Error(`${url} ${r.status}`);}catch(e){if(n>1)throw e;await new Promise(k=>setTimeout(k,700*(n+1)));}}
 let text;if(r.body&&note){const rd=r.body.getReader(),d=new TextDecoder(),a=[];let got=0;for(;;){const{done,value}=await rd.read();if(done)break;got+=value.length;a.push(d.decode(value,{stream:true}));note(Math.min(1,got/total),got);}text=a.join('');}else text=await r.text();
 const j=JSON.parse(text);text=null;const out=new Uint8Array(j.bytes);let at=0;for(const s of j.data){const u=one(s);out.set(u,at);at+=u.length;}
 if(at!==j.bytes)throw Error(url+' incomplete');return out.buffer;}
export const script=async urls=>{let last;for(const u of urls){try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>{s.remove();no(Error('blocked '+new URL(u).host));};document.head.append(s);});return;}catch(e){last=e;}}throw last;};
export const TF=['https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js','https://unpkg.com/@tensorflow/tfjs@4.22.0/dist/tf.min.js','https://cdnjs.cloudflare.com/ajax/libs/tensorflow/4.22.0/tf.min.js'];
export async function model(top,weights,total,note){const[j,w]=await Promise.all([fetch(top).then(r=>{if(!r.ok)throw Error(top+' '+r.status);return r.json();}),bytes(weights,total,note)]);
 return tf.loadGraphModel(tf.io.fromMemory({modelTopology:j.modelTopology,weightSpecs:j.weightsManifest.flatMap(m=>m.weights),weightData:w,format:j.format,signature:j.signature,userDefinedMetadata:j.userDefinedMetadata}));}
