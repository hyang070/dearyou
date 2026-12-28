'use strict';
// Adaptive 256-colour, single-play GIF89a encoder. All pixels are rendered locally.
class DearGif {
 constructor(w,h,samples,delay=4){
  this.w=w;this.h=h;this.delay=delay;this.parts=[];
  let hist=new Uint32Array(32768),rSum=new Float64Array(32768),gSum=new Float64Array(32768),bSum=new Float64Array(32768);
  for(let data of samples)for(let i=0;i<data.length;i+=16){let r=data[i],g=data[i+1],b=data[i+2],k=(r>>3)*1024+(g>>3)*32+(b>>3);hist[k]++;rSum[k]+=r;gSum[k]+=g;bSum[k]+=b;}
  let points=[];for(let i=0;i<32768;i++)if(hist[i])points.push([rSum[i]/hist[i],gSum[i]/hist[i],bSum[i]/hist[i],hist[i]]);
  function bound(p){let mins=[255,255,255],maxs=[0,0,0],n=0;for(let v of p){for(let j=0;j<3;j++){mins[j]=Math.min(mins[j],v[j]);maxs[j]=Math.max(maxs[j],v[j]);}n+=v[3];}let ranges=maxs.map((v,i)=>v-mins[i]),m=Math.max(...ranges),axis=ranges.indexOf(m);return {p,n,axis,score:p.length>1?m*Math.sqrt(n):0};}
  let boxes=[bound(points)];while(boxes.length<256){let idx=0;for(let i=1;i<boxes.length;i++)if(boxes[i].score>boxes[idx].score)idx=i;let box=boxes[idx];if(box.score<=0)break;let p=box.p.sort((a,b)=>a[box.axis]-b[box.axis]),sum=0,cut=0;for(;cut<p.length-1;cut++){sum+=p[cut][3];if(sum>=box.n/2)break;}cut=Math.min(p.length-1,cut+1);boxes.splice(idx,1,bound(p.slice(0,cut)),bound(p.slice(cut)));}
  this.palette=boxes.map(box=>{let v=[0,0,0];for(let p of box.p)for(let j=0;j<3;j++)v[j]+=p[j]*p[3];return v.map(x=>Math.round(x/box.n));});while(this.palette.length<256)this.palette.push([0,0,0]);this.cache=new Int16Array(32768).fill(-1);
  this.push([...new TextEncoder().encode('GIF89a'),...this.word(w),...this.word(h),0xf7,0,0,...this.palette.flat()]);
 }
 word(n){return [n&255,(n>>8)&255];}
 push(a){this.parts.push(Uint8Array.from(a));}
 index(r,g,b){let k=(r>>3)*1024+(g>>3)*32+(b>>3);if(this.cache[k]>=0)return this.cache[k];let best=0,min=Infinity;let rr=(r&248)+4,gg=(g&248)+4,bb=(b&248)+4;for(let i=0;i<256;i++){let p=this.palette[i],d=(rr-p[0])**2+(gg-p[1])**2+(bb-p[2])**2;if(d<min){best=i;min=d;}}this.cache[k]=best;return best;}
 frame(data,delay=this.delay){
  // GIF LZW grows from 9 to 12 bits before resetting. The old encoder reset
  // at 510 codes, sacrificing compression and generating unnecessarily large files.
  let buf=[],bits=0,count=0,dict=new Map(),next=258,width=9;
  const emit=n=>{
   bits|=n<<count;count+=width;
   while(count>=8){buf.push(bits&255);bits>>>=8;count-=8;}
   // Decoder receives the dictionary entry one code later.
   if(next>=(1<<width)&&width<12)width++;
  };
  emit(256);
  let prefix=this.index(data[0],data[1],data[2]);
  for(let i=4;i<data.length;i+=4){
   const v=this.index(data[i],data[i+1],data[i+2]),key=prefix*256+v,got=dict.get(key);
   if(got!==undefined){prefix=got;continue;}
   emit(prefix);
   if(next<4096)dict.set(key,next++);
   else{emit(256);dict.clear();next=258;width=9;}
   prefix=v;
  }
  emit(prefix);emit(257);if(count)buf.push(bits&255);
  this.push([0x21,0xf9,4,0x04,...this.word(delay),0,0,0x2c,0,0,0,0,...this.word(this.w),...this.word(this.h),0,8]);
  const blocks=new Uint8Array(buf.length+Math.ceil(buf.length/255)+1);let j=0;
  for(let i=0;i<buf.length;i+=255){const n=Math.min(255,buf.length-i);blocks[j++]=n;for(let k=0;k<n;k++)blocks[j++]=buf[i+k];}
  blocks[j]=0;this.parts.push(blocks);
 }
 finish(){this.push([0x3b]);return new Blob(this.parts,{type:'image/gif'});}
}
