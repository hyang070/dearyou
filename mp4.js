'use strict';
// Small single-track MP4 muxer for WebCodecs AVC output (no audio, constant FPS,
// no reordered frames). No network dependencies or video re-compression.
const DearMP4=(()=>{
 const bytes=(...v)=>Uint8Array.from(v);
 const u16=n=>bytes(n>>>8,n);
 const u32=n=>bytes(n>>>24,n>>>16,n>>>8,n);
 const str=s=>new TextEncoder().encode(s);
 const zero=n=>new Uint8Array(n);
 function cat(...parts){const a=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let offset=0;for(const p of parts){a.set(p,offset);offset+=p.length;}return a;}
 function box(type,...parts){return cat(u32(parts.reduce((s,p)=>s+p.length,8)),str(type),...parts);}
 function full(type,flags,...parts){return box(type,u32(flags),...parts);}
 const matrix=cat(u32(0x10000),zero(12),u32(0x10000),zero(12),u32(0x40000000));
 function mux(width,height,fps,samples,avcC){
  if(!samples.length||!avcC?.length||!samples[0].key)throw Error('MP4 인코딩 정보가 부족합니다.');
  const scale=fps*1000,duration=samples.length*1000;
  const ftyp=box('ftyp',str('isom'),u32(512),str('isomiso2avc1mp41'));
  const name=zero(32);name[0]=3;name.set(str('AVC'),1);
  const avc1=box('avc1',zero(6),u16(1),zero(16),u16(width),u16(height),u32(0x480000),u32(0x480000),zero(4),u16(1),name,u16(24),u16(65535),box('avcC',avcC));
  const stsd=full('stsd',0,u32(1),avc1);
  const stts=full('stts',0,u32(1),u32(samples.length),u32(1000));
  const keys=samples.flatMap((s,i)=>s.key?[u32(i+1)]:[]);
  const stss=full('stss',0,u32(keys.length),...keys);
  const stsc=full('stsc',0,u32(1),u32(1),u32(samples.length),u32(1));
  const stsz=full('stsz',0,u32(0),u32(samples.length),...samples.map(s=>u32(s.data.length)));
  const mvhd=full('mvhd',0,zero(8),u32(scale),u32(duration),u32(0x10000),u16(0x100),zero(10),matrix,zero(24),u32(2));
  const tkhd=full('tkhd',7,zero(8),u32(1),zero(4),u32(duration),zero(8),zero(8),matrix,u32(width*65536),u32(height*65536));
  const mdhd=full('mdhd',0,zero(8),u32(scale),u32(duration),u16(0x55c4),u16(0));
  const hdlr=full('hdlr',0,zero(4),str('vide'),zero(12),str('VideoHandler\0'));
  const vmhd=full('vmhd',1,zero(8));
  const dinf=box('dinf',full('dref',0,u32(1),full('url ',1)));
  function moov(offset){
   const stco=full('stco',0,u32(1),u32(offset));
   const stbl=box('stbl',stsd,stts,stss,stsc,stsz,stco);
   return box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,stbl))));
  }
  const meta=moov(ftyp.length+moov(0).length+8),size=samples.reduce((n,s)=>n+s.data.length,8);
  return new Blob([ftyp,meta,u32(size),str('mdat'),...samples.map(s=>s.data)],{type:'video/mp4'});
 }
 async function encode(canvas,fps,seconds,bitrate,draw,report){
  if(!globalThis.VideoEncoder||!globalThis.VideoFrame)throw Error('WebCodecs unavailable');
  const level=canvas.width>=1800?'32':'2a';
  let config=null;
  const base={width:canvas.width,height:canvas.height,bitrate,framerate:fps,bitrateMode:'variable',latencyMode:'realtime',avc:{format:'avc'}};
  for(const codec of ['avc1.6400'+level,'avc1.4d00'+level,'avc1.4200'+level]){
   try{const c={...base,codec};if((await VideoEncoder.isConfigSupported(c)).supported){config=c;break;}}catch(e){}
  }
  if(!config)throw Error('AVC WebCodecs encoder unavailable');
  const samples=[];let desc=null,problem=null;
  const encoder=new VideoEncoder({output(chunk,meta){
   if(meta?.decoderConfig?.description){
    const a=new Uint8Array(meta.decoderConfig.description);
    if(desc&& (a.length!==desc.length||a.some((b,i)=>b!==desc[i])))problem=Error('MP4 codec configuration changed');
    desc=a.slice();
   }
   const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);samples.push({data,key:chunk.type==='key',timestamp:chunk.timestamp});
  },error(e){problem=e;}});
  const total=Math.round(fps*seconds);
  try{
   encoder.configure(config);
   for(let i=0;i<total;i++){
    if(problem)throw problem;
    while(encoder.encodeQueueSize>4){await new Promise(r=>setTimeout(r,4));if(problem)throw problem;}
    draw(i/fps);
    const timestamp=Math.round(i*1e6/fps),duration=Math.round((i+1)*1e6/fps)-timestamp;
    const frame=new VideoFrame(canvas,{timestamp,duration,alpha:'discard'});
    try{encoder.encode(frame,{keyFrame:i%(fps*2)===0});}finally{frame.close();}
    if(i%3===0||i===total-1){report(Math.round((i+1)/total*100));await new Promise(r=>setTimeout(r,0));}
   }
   await encoder.flush();
   if(problem)throw problem;
   if(samples.length!==total||samples.some((s,i)=>s.timestamp!==Math.round(i*1e6/fps)))throw Error('MP4 frame count or order incorrect');
   return mux(canvas.width,canvas.height,fps,samples,desc);
  }finally{if(encoder.state!=='closed')encoder.close();}
 }
 return {encode,mux};
})();
