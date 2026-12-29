'use strict';
const $=id=>document.getElementById(id), canvas=$('canvas'), W=900,H=720;
const envelopeParts=['envelopeTitle','envelopeSub'],letterParts=['greeting','message','signature','date'];
const isEnvelopePart=part=>envelopeParts.includes(part);
const defaults={theme:'white',paperStyle:'basic',photo:true,float:true,background:'#ffffff',bgMode:'solid',transparentBG:false,bgZoom:100,bgX:0,bgY:0,bgRotation:0,bgFlipX:false,bgFlipY:false,gradientStart:'#e4d9c8',gradientEnd:'#8c9caa',gradientAngle:135,backgroundBlur:0,envelopeTitle:'',envelopeSub:'',envelopeColor:'#514138',envelopeSize:22,greeting:'Dear you,',message:'편지를 쓰고자 펜을 들었습니다.\n\n이곳에서 먹은 도넛은 그다지 맛이 없네요.',signature:'P.S 얌전히 지내고 계세요.',date:'',font:'serif',styles:{greeting:{font:'serif',weight:'italic',color:'#514138',size:22,lineHeight:5,align:'left',x:0,y:31},message:{font:'serif',weight:'normal',color:'#514138',size:10,lineHeight:-2,align:'left',x:0,y:65},signature:{font:'serif',weight:'italic',color:'#514138',size:10,lineHeight:3,align:'right',x:0,y:128},date:{font:'serif',weight:'normal',color:'#514138',size:11,lineHeight:2,align:'right',x:0,y:15},envelopeTitle:{font:'serif',weight:'italic',color:'#514138',size:22,lineHeight:4,align:'center',x:0,y:247},envelopeSub:{font:'serif',weight:'normal',color:'#514138',size:11,lineHeight:2,align:'center',x:0,y:275}},caption:'',zoom:100,photoX:0,photoY:0,photoRotation:0,brightness:100,contrast:100,gray:false,photoLift:0,angle:-5,amplitude:3.5,period:5,speed:1,shadow:28,blur:6,stickers:[]};
let S=structuredClone(defaults), images={}, photoImage=null, backgroundImage=null, selected=-1, activeTextPart='envelopeTitle', activeLetterPart='greeting', activeEnvelopePart='envelopeTitle', play=false, started=0, time=0, raf, busy=false, ready=false;
let stampImage=null;const stampTint=new Map();
const lineArt={},lineTint=new Map();
const names=['envelope_back','envelope_front','envelope_flap','letter','polaroid'];
const themes=['white','kraft','black','blue','pink','mint'];
let embeddedParts={};
try{embeddedParts=JSON.parse($('letterAssets')?.textContent||'{}');}catch(e){console.warn('Embedded paper asset data unavailable');}
async function loadPaperPart(theme,name){
 const data=embeddedParts[theme]?.[name];
 if(data){
  try{return await load('data:image/png;base64,'+data);}catch(e){}
  try{
   const bytes=Uint8Array.from(atob(data),ch=>ch.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
   try{return await load(url);}finally{URL.revokeObjectURL(url);}
  }catch(e){}
 }
 try{return await load('assets/'+theme+'/'+name+'.png?v=6');}
 catch(e){throw Error(theme+'/'+name+'.png 이미지 로딩 실패');}
}

// Embedded originals also work when the static host cannot resolve individual asset requests.
let decorationAssets={};
try{decorationAssets=JSON.parse($('decorationAssets')?.textContent||'{}');}catch(e){}
async function loadDecoration(key,path){
 const data=decorationAssets[key];
 if(data){try{return await load(data);}catch(e){}}
 return load(path);
}
function cropArt(im){
 // Illustrator's 500 x 500 artboard includes transparent padding. Trim only the
 // displayed representation; the original SVGs stay intact in the source bundle.
 const tmp=document.createElement('canvas');tmp.width=1000;tmp.height=1000;
 const t=tmp.getContext('2d',{willReadFrequently:true});t.drawImage(im,0,0,tmp.width,tmp.height);
 const {data}=t.getImageData(0,0,tmp.width,tmp.height);
 let l=tmp.width,r=-1,top=tmp.height,b=-1;
 for(let y=0;y<tmp.height;y++)for(let x=0;x<tmp.width;x++){
  if(data[(y*tmp.width+x)*4+3]>0){l=Math.min(l,x);r=Math.max(r,x);top=Math.min(top,y);b=Math.max(b,y);}
 }
 if(r<l||b<top)throw Error('빈 장식 이미지');
 const cropped=document.createElement('canvas');cropped.width=r-l+1;cropped.height=b-top+1;
 cropped.getContext('2d').drawImage(tmp,l,top,cropped.width,cropped.height,0,0,cropped.width,cropped.height);
 return cropped;
}
function paperPreview(im){
 const tmp=document.createElement('canvas');tmp.width=154;tmp.height=210;
 tmp.getContext('2d').drawImage(im,348,47,308,420,0,0,154,210);return tmp.toDataURL('image/png');
}
async function initDecorations(){
 for(const type of ['line1','line2']){
  try{
   lineArt[type]=cropArt(await loadDecoration(type,'assets/stickers/line_'+type.slice(-1)+'.svg'));
   const mask='url("'+lineArt[type].toDataURL('image/png')+'")';
   const icon=$(type+'Icon');icon.style.maskImage=mask;icon.style.webkitMaskImage=mask;
   document.querySelector('[data-sticker="'+type+'"]').disabled=false;
  }catch(e){console.warn('Line decoration unavailable:',type,e.message);}
 }
 await Promise.all(themes.map(async theme=>{
  const a=images[theme];if(!a)return;
  a.basicPreview=paperPreview(a.letter);
  try{
   a.letterFrame=await loadDecoration(theme==='white'?'frame':'frame_'+theme,'assets/'+theme+'/letter_frame.'+(['blue','pink','mint'].includes(theme)?'png':'webp'));
   a.framePreview=paperPreview(a.letterFrame);
  }catch(e){console.warn('Frame paper unavailable:',theme,e.message);}
 }));
}
function tintedLine(type,color){
 const key=type+'|'+color;
 if(lineTint.has(key))return lineTint.get(key);
 const orig=lineArt[type],tc=document.createElement('canvas');tc.width=orig.width;tc.height=orig.height;
 const t=tc.getContext('2d');t.drawImage(orig,0,0);t.globalCompositeOperation='source-in';t.fillStyle=color;t.fillRect(0,0,tc.width,tc.height);
 lineTint.set(key,tc);if(lineTint.size>12)lineTint.delete(lineTint.keys().next().value);
 return tc;
}

const customStickerAssets=new Map(), tintCache=new Map();let stickerAssetNumber=0,customFontNumber=0;
const customFontAssets=new Map();let photoRef=null,backgroundRef=null;
const fontMap={serif:'Georgia, "Batang", "AppleMyungjo", serif',sans:'Arial, "Malgun Gothic", sans-serif',mono:'"Courier New", monospace',script:'"Brush Script MT", "Segoe Script", Georgia, cursive'};
// The typeface catalog is deliberately grouped in the designer's requested order.
const fontGroups=[
 {id:'script',label:'스크립트체',entries:[
  {id:'ballet',name:'Ballet',sample:'Dear you,',sampleSize:30},
  {id:'mrssaintdelafield',name:'Mrs Saint Delafield',sample:'Dear you,',sampleSize:30},
  {id:'meiescript',name:'Meie Script',sample:'Dear you,',sampleSize:27},
  {id:'aguafinascript',name:'Aguafina Script',sample:'Dear you,',sampleSize:27},
  {id:'waterbrush',name:'Water Brush',sample:'Dear you,',sampleSize:25}]},
 {id:'sans',label:'고딕체',entries:[
  {id:'notosanskr',name:'Noto Sans KR',ko:true},
  {id:'gaegu',name:'Gaegu',ko:true,sampleSize:28},
  {id:'gowundodum',name:'Gowun Dodum',ko:true},
  {id:'dongle',name:'Dongle',ko:true,sampleSize:32}]},
 {id:'serif',label:'명조체',entries:[
  {id:'gowunbatang',name:'Gowun Batang',ko:true},
  {id:'notoserifkr',name:'Noto Serif KR',ko:true},
  {id:'diphylleia',name:'Diphylleia',ko:true},
  {id:'crimsontext',name:'Crimson Text',sample:'Dear you,'}]},
 {id:'display',label:'기타 · 장식체',entries:[
  {id:'unifrakturmaguntia',name:'UnifrakturMaguntia',sample:'Dear you,',sampleSize:26},
  {id:'rye',name:'Rye',sample:'Dear you,',sampleSize:22}]},
 {id:'system',label:'기본 글꼴',entries:[
  {id:'serif',name:'클래식 세리프',sample:'Dear you,'},
  {id:'sans',name:'깔끔한 산세리프',ko:true},
  {id:'mono',name:'타자기',sample:'Dear you,'},
  {id:'script',name:'필기체 느낌',sample:'Dear you,'}]},
 {id:'custom',label:'직접 추가한 폰트',entries:[]}
];
for(const group of fontGroups.slice(0,4)){
 for(const f of group.entries){
  const fallback=f.id==='notosanskr'?'"Malgun Gothic", sans-serif':f.id==='gowunbatang'?'"Batang", serif':f.ko?(group.id==='serif'?'"Gowun Batang", serif':'"Noto Sans KR", sans-serif'):'"Gowun Batang", Georgia, serif';
  fontMap[f.id]='"'+f.name+'", '+fallback;
 }
}
const fontEntry=id=>fontGroups.flatMap(g=>g.entries).find(f=>f.id===id)||fontGroups[4].entries[0];
const fontSample=f=>f.sample||(f.ko?'언제나 너에게':'Dear you,');
let fontFilter='all',fontPickerOpen=false;
const pendingFontLoads=new Map();
async function ensureStyleFont(style,value){
 if(!document.fonts||!document.fonts.load)return;
 const actual=value||fontSample(fontEntry(style.font));
 const hasKorean=/[\u3131-\uD79D]/.test(actual);
 const sig=style.font+'|'+style.weight+'|'+(hasKorean?'ko':'latin');
 if(pendingFontLoads.has(sig))return pendingFontLoads.get(sig);
 // Load the selected face explicitly rather than requesting all families in its fallback stack.
 // The face list preserves synthetic bold/italic when a family has only a regular file.
 const primary=fontEntry(style.font);
 const isBundled=fontGroups.slice(0,4).some(g=>g.entries.some(f=>f.id===style.font));
 const isCustom=fontGroups[5].entries.some(f=>f.id===style.font);
 const shorthand=(style.weight==='bold italic'?'italic bold':style.weight)+' '+style.size+'px ';
 const loads=[document.fonts.load(isBundled?shorthand+JSON.stringify(primary.name):isCustom?shorthand+fontMap[style.font].split(',')[0]:fontFor(style),actual)];
 // Explicitly resolve Hangul fallback before Canvas exports for Latin-only custom fonts.
 if(hasKorean&&fontGroups.slice(0,4).some(g=>g.entries.some(f=>f.id===style.font&&!f.ko))){
  loads.push(document.fonts.load((style.weight.includes('bold')?'700':'400')+' '+style.size+'px "Gowun Batang"',actual));
 }
 const p=Promise.all(loads).then(()=>undefined);
 pendingFontLoads.set(sig,p);
 try{await p;}catch(e){pendingFontLoads.delete(sig);throw e;}
}
function refreshLoadedPart(part){
 const style=S.styles[part];const fontId=style.font;
 const note=$('fontLoadNote');
 if(activeTextPart===part){
  const latinOnly=fontGroups.slice(0,4).some(g=>g.entries.some(f=>f.id===fontId&&!f.ko));
  const fallback=latinOnly&&/[\u3131-\uD79D]/.test(S[part]);
  note.classList.remove('error');note.hidden=!fallback;
  if(fallback)note.textContent='영문 중심 글꼴이에요. 한글은 고운바탕으로 표시됩니다.';
 }
 ensureStyleFont({...style},S[part]).then(()=>{if(S.styles[part].font===fontId)draw();}).catch(()=>{if(activeTextPart===part&&S.styles[part].font===fontId){note.hidden=false;note.classList.add('error');note.textContent='폰트 로딩에 실패했습니다. 기본 글꼴이 표시됩니다.';}});
}

function load(src){return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('이미지를 읽을 수 없습니다.'));i.src=src;});}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x);}, rad=x=>x*Math.PI/180;
function shadow(c,s,scale=1){c.shadowColor='rgba(0,0,0,'+(s.shadow/100)+')'; c.shadowBlur=s.blur*scale; c.shadowOffsetX=3*scale; c.shadowOffsetY=5*scale;}
function noShadow(c){c.shadowColor='transparent';c.shadowBlur=0;c.shadowOffsetX=0;c.shadowOffsetY=0;}
function splitLines(c,txt,max){
 const out=[];
 for(const line of txt.split('\n')){
  if(!line){out.push('');continue;}
  let row='';
  for(const char of line){
   if(row&&c.measureText(row+char).width>max){
    // Prefer a word boundary, especially to avoid leaving a period alone.
    const space=row.lastIndexOf(' ');
    if(space>0){out.push(row.slice(0,space));row=(row.slice(space+1)+char).trimStart();}
    else if(/[.,!?…。，！？”’）]/.test(char)&&row.length>1){out.push(row.slice(0,-1));row=row.slice(-1)+char;}
    else{out.push(row.trimEnd());row=char===' '?'':char;}
   }else row+=char;
  }
  out.push(row.trimEnd());
 }
 return out;
}
function textLine(c,text,x,y,max){if(text)c.fillText(text,x,y,max);}
// Cache the composed sticker in design pixels. Generate the stroke from the
// alpha silhouette (not the rectangular image bounds), then draw the original on top.
const stickerEffectsDefaults={stroke:false,strokeColor:'#ffffff',strokeWidth:3,shadow:false,shadowColor:'#000000',shadowOpacity:32,shadowDistance:4,shadowDirection:120,shadowBlur:5};
const stickerEffectFields={stickerStrokeColor:'strokeColor',stickerStrokeWidth:'strokeWidth',stickerShadowColor:'shadowColor',stickerShadowOpacity:'shadowOpacity',stickerShadowDistance:'shadowDistance',stickerShadowDirection:'shadowDirection',stickerShadowBlur:'shadowBlur'};
const stickerArtCache=new Map();
function composeSticker(k,im,dw,dh){
 const fx={...stickerEffectsDefaults,...k};
 if(!fx.stroke)return {image:im,width:dw,height:dh,pad:0};
 const key=[k.assetId,k.size,k.tint,k.tint?k.color:'',fx.strokeWidth,fx.strokeColor].join('|');
 if(stickerArtCache.has(key))return stickerArtCache.get(key);
 const scale=2,margin=fx.strokeWidth+2,pad=Math.ceil(margin*scale),iw=Math.max(1,Math.round(dw*scale)),ih=Math.max(1,Math.round(dh*scale));
 const art=document.createElement('canvas');art.width=iw+2*pad;art.height=ih+2*pad;
 const t=art.getContext('2d',{willReadFrequently:true}),w=art.width,h=art.height;
 t.drawImage(im,pad,pad,iw,ih);
 const source=t.getImageData(0,0,w,h),a=source.data,dist=new Float32Array(w*h);
 // Chamfer distance transform approximates a rounded expansion of the image alpha.
 for(let i=0;i<dist.length;i++)dist[i]=a[4*i+3]>0?(255-a[4*i+3])/255:1e6;
 const diag=Math.SQRT2;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;let d=dist[i];if(x)d=Math.min(d,dist[i-1]+1);if(y){d=Math.min(d,dist[i-w]+1);if(x)d=Math.min(d,dist[i-w-1]+diag);if(x<w-1)d=Math.min(d,dist[i-w+1]+diag);}dist[i]=d;}
 for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;let d=dist[i];if(x<w-1)d=Math.min(d,dist[i+1]+1);if(y<h-1){d=Math.min(d,dist[i+w]+1);if(x)d=Math.min(d,dist[i+w-1]+diag);if(x<w-1)d=Math.min(d,dist[i+w+1]+diag);}dist[i]=d;}
 const fill=t.createImageData(w,h),col=parseInt(fx.strokeColor.slice(1),16),radius=fx.strokeWidth*scale;
 for(let i=0;i<dist.length;i++){const j=i*4;fill.data[j]=(col>>16)&255;fill.data[j+1]=(col>>8)&255;fill.data[j+2]=col&255;fill.data[j+3]=Math.round(clamp(radius+.5-dist[i],0,1)*255);}
 t.putImageData(fill,0,0);t.drawImage(im,pad,pad,iw,ih);
 const result={image:art,width:dw+2*pad/scale,height:dh+2*pad/scale,pad:fx.strokeWidth};
 stickerArtCache.set(key,result);if(stickerArtCache.size>36)stickerArtCache.delete(stickerArtCache.keys().next().value);
 return result;
}
function applyStickerShadow(c,k){
 if(!k.shadow)return;
 const rgb=parseInt(k.shadowColor.slice(1),16),m=c.getTransform(),x=Math.cos(rad(k.shadowDirection))*k.shadowDistance,y=Math.sin(rad(k.shadowDirection))*k.shadowDistance;
 c.shadowColor='rgba('+((rgb>>16)&255)+','+((rgb>>8)&255)+','+(rgb&255)+','+(k.shadowOpacity/100)+')';
 c.shadowOffsetX=m.a*x+m.c*y;c.shadowOffsetY=m.b*x+m.d*y;c.shadowBlur=k.shadowBlur*(Math.hypot(m.a,m.b)+Math.hypot(m.c,m.d))/2;
}
function drawStickers(c,s,target,w,h){
 for(const [index,k] of s.stickers.entries()){
  if(k.target!==target)continue;
  const parent=collectRegions?matrixOf(c):null;
  c.save();c.translate(w*k.x/100,h*k.y/100);c.rotate(rad(k.angle));c.fillStyle=k.color;c.strokeStyle=k.color;c.lineWidth=Math.max(1,k.size/30);c.textAlign='center';c.textBaseline='middle';c.font=k.size+'px Georgia, serif';
  let bw=k.size,bh=k.size;
  if(k.type==='custom'){
   const asset=customStickerAssets.get(k.assetId);
   if(asset){let im=asset.image;if(k.tint){const cached=tintCache.get(k.assetId);if(cached&&cached.color===k.color)im=cached.image;else{const tc=document.createElement('canvas');tc.width=im.width;tc.height=im.height;let tctx=tc.getContext('2d');tctx.drawImage(im,0,0);tctx.globalCompositeOperation='source-in';tctx.fillStyle=k.color;tctx.fillRect(0,0,tc.width,tc.height);im=tc;tintCache.set(k.assetId,{color:k.color,image:tc});}}let scale=k.size/Math.max(im.width,im.height);let dw=im.width*scale,dh=im.height*scale;const art=composeSticker(k,im,dw,dh);bw=dw+2*art.pad;bh=dh+2*art.pad;applyStickerShadow(c,k);c.drawImage(art.image,-art.width/2,-art.height/2,art.width,art.height);noShadow(c);}
  }else if(k.type==='barcode'){bw=k.size*1.2;bh=k.size*.54;let n=k.size/15;for(let i=0;i<17;i++){let bw=(i%3===0?1.4:.65)*n;c.fillRect(-k.size*.58+i*n,-k.size*.27,bw,k.size*.54);}}
  else if(k.type==='post'){
   bw=k.size;bh=k.size*485/1024;
   if(stampImage){
    let tinted=stampTint.get(k.color);
    if(!tinted){const tc=document.createElement('canvas');tc.width=1024;tc.height=485;const t=tc.getContext('2d');t.drawImage(stampImage,0,0,1024,485);t.globalCompositeOperation='source-in';t.fillStyle=k.color;t.fillRect(0,0,1024,485);tinted=tc;stampTint.set(k.color,tc);if(stampTint.size>8)stampTint.delete(stampTint.keys().next().value);}
    c.drawImage(tinted,-bw/2,-bh/2,bw,bh);
   }
   if(k.text&&k.text.trim()){c.font='bold '+k.size*.082+'px Arial, "Malgun Gothic", sans-serif';c.fillStyle=k.color;c.fillText(k.text,bw*.263,0,bw*.222);}
  }else if(lineArt[k.type]){
   const art=tintedLine(k.type,k.color),scale=k.size/Math.max(art.width,art.height);
   bw=art.width*scale;bh=art.height*scale;c.drawImage(art,-bw/2,-bh/2,bw,bh);
  }else if(k.type==='tape'){bw=k.size*1.4;bh=k.size*.44;c.globalAlpha=.65;c.fillRect(-bw/2,-bh/2,bw,bh);c.globalAlpha=1;}
  else{c.fillText({heart:'♡',star:'✦'}[k.type]||'✦',0,0);}
  if(parent)recordRegion({type:'sticker',index,target,matrix:matrixOf(c),parent,box:[-bw/2,-bh/2,bw,bh],w,h,label:stickerLabel(k)});
  c.restore();
 }
}
function fontFor(style){return (style.weight==='bold italic'?'italic bold':style.weight)+' '+style.size+'px '+(fontMap[style.font]||fontMap.serif);}
function envelopeText(c,s){
 const left=61,right=441,maxWidth=380;
 for(const part of envelopeParts){
  const value=s[part],style=s.styles[part];if(!value)continue;
  c.font=fontFor(style);c.fillStyle=style.color;c.textBaseline='middle';c.textAlign=style.align;
  const ax=(style.align==='left'?left:style.align==='right'?right:251)+style.x;
  const lines=splitLines(c,value,maxWidth),step=Math.max(1,style.size+style.lineHeight);
  const bw=Math.max(style.size,Math.min(maxWidth,Math.max(...lines.map(line=>c.measureText(line).width))));
  const bx=style.align==='left'?ax:style.align==='right'?ax-bw:ax-bw/2;
  for(let i=0;i<lines.length;i++)textLine(c,lines[i],ax,style.y+i*step,maxWidth);
  if(collectRegions)recordRegion({type:'text',part,target:'envelope',matrix:matrixOf(c),parent:matrixOf(c),box:[bx,style.y-style.size/2,bw,(lines.length-1)*step+style.size],label:partNames[part]});
 }
}
function letterText(c,s,pair,w){
 const left=pair?58:24,right=w-24,maxWidth=right-left,limit=316;
 let clipped=false;
 for(const part of ['date','greeting','message','signature']){
  const value=s[part], style=s.styles[part];if(!value)continue;
  c.font=fontFor(style);c.fillStyle=style.color;c.textBaseline='top';c.textAlign=style.align;
  const ax=(style.align==='left'?left:style.align==='right'?right:(left+right)/2)+style.x;
  const lines=splitLines(c,value,maxWidth),step=Math.max(1,style.size+style.lineHeight);
  const blockWidth=Math.max(style.size,Math.min(maxWidth,...[maxWidth,Math.max(...lines.map(line=>c.measureText(line).width))]));
  const bx=style.align==='left'?ax:style.align==='right'?ax-blockWidth:ax-blockWidth/2;
  const blockHeight=Math.max(style.size,(lines.length-1)*step+style.size);
  if(bx<0||bx+blockWidth>w||style.y<0||style.y+blockHeight>limit)clipped=true;
  for(let i=0;i<lines.length;i++)textLine(c,lines[i],ax,style.y+i*step,maxWidth);
  if(collectRegions)recordRegion({type:'text',part,target:'letter',matrix:matrixOf(c),parent:matrixOf(c),box:[bx,style.y,blockWidth,blockHeight],label:partNames[part]});
 }
 return clipped;
}
function letter(c,a,s,p,pair){
 const w=308,h=420, compressed=275+145*p,x=346+(pair?75:0)*p,y=280-270*p;
 c.save();c.translate(x+w/2,y+compressed/2);c.rotate(rad((pair?3:0)*p));c.translate(-w/2,-compressed/2);c.scale(1,compressed/h);
 shadow(c,s);c.drawImage(s.paperStyle==='frame'&&a.letterFrame?a.letterFrame:a.letter,348,47,w,h,0,0,w,h);noShadow(c);
 c.save();c.beginPath();c.rect(0,0,w,h);c.clip();
 const clipped=letterText(c,s,pair,w);
 if(s===S&&p===1&&$('textHint'))$('textHint').textContent=clipped?'일부 글자가 종이 밖이나 봉투 아래에 있을 수 있어요.':'글자를 클릭하거나 위치 숫자를 조절해 원하는 곳으로 옮겨보세요.';
 c.restore();drawStickers(c,s,'letter',w,h);c.restore();
}
function polaroid(c,a,s,q,uploaded){
 const w=232,h=275,x=384-105*q,y=275-(155+s.photoLift)*q;
 c.save();c.translate(x+w/2,y+h/2);c.rotate(rad(-7*q));c.translate(-w/2,-h/2);
 // A paper rectangle supplies a consistent shadow behind both the frame and the picture.
 shadow(c,s);c.fillStyle='#f3f2ed';c.fillRect(1,1,w-2,h-2);noShadow(c);
 const ix=17,iy=18,iw=198,ih=216;
 if(collectRegions)recordRegion({type:'photo',target:'photo',matrix:matrixOf(c),parent:matrixOf(c),box:[ix,iy,iw,ih],label:'폴라로이드 사진'});
 c.save();c.beginPath();c.rect(ix,iy,iw,ih);c.clip();c.fillStyle='#afb1aa';c.fillRect(ix,iy,iw,ih);
 if(uploaded){const r=rad(s.photoRotation),cs=Math.abs(Math.cos(r)),sn=Math.abs(Math.sin(r)),rotW=iw*cs+ih*sn,rotH=iw*sn+ih*cs;let scale=Math.max(rotW/uploaded.width,rotH/uploaded.height)*s.zoom/100;let iw2=uploaded.width*scale,ih2=uploaded.height*scale;c.translate(ix+iw/2+s.photoX*.85,iy+ih/2+s.photoY*.85);c.rotate(r);c.filter='brightness('+s.brightness+'%) contrast('+s.contrast+'%) grayscale('+(s.gray?100:0)+'%)';c.drawImage(uploaded,-iw2/2,-ih2/2,iw2,ih2);}
 else{c.fillStyle='#e4e5dd';c.strokeStyle='#e4e5dd';c.lineWidth=1.3;c.strokeRect(ix+iw/2-19,iy+ih/2-16,38,29);c.beginPath();c.arc(ix+iw/2+9,iy+ih/2-8,3,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(ix+iw/2-16,iy+ih/2+9);c.lineTo(ix+iw/2-4,iy+ih/2-3);c.lineTo(ix+iw/2+6,iy+ih/2+7);c.lineTo(ix+iw/2+13,iy+ih/2+1);c.lineTo(ix+iw/2+17,iy+ih/2+6);c.stroke();c.font='11px Arial, sans-serif';c.textAlign='center';c.fillText('ADD A PHOTO',ix+iw/2,iy+ih/2+32);}
 c.restore();c.drawImage(a.polaroid,384,126,w,h,0,0,w,h);
 if(s.caption){c.fillStyle='#4b4945';c.font='italic 15px Georgia, "Malgun Gothic", serif';c.textAlign='center';c.textBaseline='middle';textLine(c,s.caption,w/2,254,w-24);}
 drawStickers(c,s,'photo',w,h);c.restore();
}
// Shared Canvas background renderer: preview and every export use identical geometry.
const bgImageCache=new WeakMap();
function backgroundGeometry(w,h,s,im){
 const r=rad(s.bgRotation),cs=Math.abs(Math.cos(r)),sn=Math.abs(Math.sin(r));
 const scale=Math.max((w*cs+h*sn)/im.width,(w*sn+h*cs)/im.height)*s.bgZoom/100;
 return {r,cx:w/2+s.bgX*w/200,cy:h/2+s.bgY*h/200,iw:im.width*scale,ih:im.height*scale};
}
function drawBackground(c,w,h,s,im){
 c.fillStyle=s.transparentBG?'#ffffff':s.background;c.fillRect(0,0,w,h);
 if(s.transparentBG)return;
 if(s.bgMode==='gradient'){
  const a=rad(s.gradientAngle),dx=Math.sin(a),dy=-Math.cos(a),len=(Math.abs(dx)*w+Math.abs(dy)*h)/2;
  const g=c.createLinearGradient(w/2-dx*len,h/2-dy*len,w/2+dx*len,h/2+dy*len);
  g.addColorStop(0,s.gradientStart);g.addColorStop(1,s.gradientEnd);c.fillStyle=g;c.fillRect(0,0,w,h);
 }else if(s.bgMode==='image'&&im){
  const geo=backgroundGeometry(w,h,s,im),{r,cx,cy,iw,ih}=geo;
  let cache=bgImageCache.get(im);if(!cache){cache=new Map();bgImageCache.set(im,cache);}
  const key=[w,h,s.backgroundBlur,s.bgZoom,s.bgX,s.bgY,s.bgRotation,s.bgFlipX,s.bgFlipY].join('|');
  let bg=cache.get(key);
  if(!bg){
   bg=document.createElement('canvas');bg.width=w;bg.height=h;const bc=bg.getContext('2d');
   const blur=s.backgroundBlur*w/W;
   bc.translate(cx,cy);bc.rotate(r);bc.scale(s.bgFlipX?-1:1,s.bgFlipY?-1:1);
   bc.filter=blur?'blur('+blur+'px)':'none';bc.drawImage(im,-iw/2,-ih/2,iw,ih);
   cache.set(key,bg);if(cache.size>4)cache.delete(cache.keys().next().value);
  }
  c.drawImage(bg,0,0);
  if(collectRegions){
   const m={a:Math.cos(r),b:Math.sin(r),c:-Math.sin(r),d:Math.cos(r),e:cx,f:cy};
   recordRegion({type:'background',target:'background',matrix:m,parent:{a:1,b:0,c:0,d:1,e:0,f:0},box:[-iw/2,-ih/2,iw,ih],label:'배경 이미지'});
  }
 }
}
// The flap PNG has antialiased padding and a dark baked-in top rim. When
// flipped open, crop the rim and feather its hinge into the envelope back.
// Cache the textured flap once; preview, PNG, GIF and MP4 all share this asset.
const openFlapCache=new WeakMap();
function openFlapTexture(image){
 let texture=openFlapCache.get(image);
 if(texture)return texture;
 texture=document.createElement('canvas');texture.width=503;texture.height=170;
 const c=texture.getContext('2d');
 c.drawImage(image,255,235,495,170,0,0,503,170);
 c.globalCompositeOperation='destination-in';
 const fade=c.createLinearGradient(0,0,0,3.5);
 fade.addColorStop(0,'rgba(0,0,0,0)');fade.addColorStop(1,'rgba(0,0,0,1)');
 c.fillStyle=fade;c.fillRect(0,0,503,170);c.globalCompositeOperation='source-over';
 openFlapCache.set(image,texture);
 return texture;
}
function render(target,t,s=S,forceOpen=false,transparent=false,uploaded=photoImage,bgUploaded=backgroundImage){
 collectRegions=target===canvas&&forceOpen;
 if(target===canvas){hitRegions=[];coverMatrix=null;}
 const c=target.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,target.width,target.height);
 if(!transparent&&!(target===canvas&&s.transparentBG))drawBackground(c,target.width,target.height,s,bgUploaded);
 const a=images[s.theme];if(!a)return;
 const tt=t*s.speed, o=forceOpen?1:ease((tt-.25)/.85),p=forceOpen?1:ease((tt-1.05)/1.1),q=forceOpen?1:ease((tt-1.28)/1.1);
 const anim=(!forceOpen&&s.float),wave=anim?Math.sin(t/s.period*Math.PI*2):0,wave2=anim?Math.sin(t/s.period*Math.PI*2+.8):0;
 const z=Math.min(target.width/W,target.height/H),stageScale=.8645; c.save();
 c.translate(target.width/2,target.height/2+20*z+wave2*5*z);c.scale(z*stageScale,z*stageScale);c.rotate(rad(s.angle+wave*s.amplitude));c.transform(1-.009*Math.abs(wave),wave2*.012,wave*.022,1-.012*Math.abs(wave2),0,0);
 // Whilst closed, the envelope is centered; as it opens, move down to reveal the paper.
 c.translate(-500,forceOpen?-323:-(400-77*ease(tt/2.25)));
 if(collectRegions)coverMatrix=matrixOf(c);
 shadow(c,s,1.3);c.drawImage(a.envelope_back,0,0);noShadow(c);
 const co=Math.cos(Math.PI*o),flapHeight=Math.max(1,172*Math.abs(co));
 const flap=()=>{
  c.save();
  if(co<0){
   // A 4px overlap bridges both antialiased boundaries even at a tilted,
   // fractional-pixel rotation. Feather only the overlapping rim, leaving
   // the triangle and vintage paper texture intact.
   const overlap=4;
   c.beginPath();c.rect(249,-300,503,900);c.clip();
   c.translate(249,233+overlap);c.scale(1,-1);
   c.drawImage(openFlapTexture(a.envelope_flap),-2,0,507,flapHeight+overlap);
  }else{
   c.translate(249,233);
   c.drawImage(a.envelope_flap,249,233,503,172,0,0,503,flapHeight);
  }
  c.restore();
 };
 if(co<0)flap();
 c.save();c.beginPath();c.moveTo(0,-300);c.lineTo(1000,-300);c.lineTo(1000,233);c.lineTo(752,233);c.lineTo(752,568);c.lineTo(249,568);c.lineTo(249,233);c.lineTo(0,233);c.closePath();c.clip();
 letter(c,a,s,p,s.photo);if(s.photo)polaroid(c,a,s,q,uploaded);c.restore();
 shadow(c,s,.42);c.drawImage(a.envelope_front,0,0);noShadow(c);
 c.save();c.translate(249,233);
 c.beginPath();c.moveTo(0,0);c.lineTo(251,172);c.lineTo(503,0);c.lineTo(503,335);c.lineTo(0,335);c.closePath();c.clip();
 envelopeText(c,s);drawStickers(c,s,'envelope',503,335);c.restore();
 if(co>=0)flap();c.restore();
 if(target===canvas)paintSelection();collectRegions=false;
}
// Preview-only edit layer. Coordinates are taken from Canvas' real transforms,
// so boxes and dragging follow the actual tilted paper and rotated stickers.
let selection=null,dragEdit=null,hitRegions=[],collectRegions=false,coverMatrix=null;
const overlay=$('selectionCanvas');
function matrixOf(c){if(!c.getTransform)return null;const m=c.getTransform();return {a:m.a,b:m.b,c:m.c,d:m.d,e:m.e,f:m.f};}
function recordRegion(r){if(r.matrix&&r.parent)hitRegions.push(r);}
function world(m,x,y){return {x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f};}
function local(m,x,y){const det=m.a*m.d-m.b*m.c;if(!det)return {x:0,y:0};const X=x-m.e,Y=y-m.f;return {x:(m.d*X-m.c*Y)/det,y:(-m.b*X+m.a*Y)/det};}
function inBox(r,p){const q=local(r.matrix,p.x,p.y),[x,y,w,h]=r.box;return q.x>=x-5&&q.x<=x+w+5&&q.y>=y-5&&q.y<=y+h+5;}
function covered(p){
 if(!coverMatrix)return false;
 const q=local(coverMatrix,p.x,p.y),x=q.x-249,y=q.y-233;
 if(x<0||x>503||y<0||y>335)return false;
 return y>=Math.min(x/251,(503-x)/252)*172;
}
function currentRegion(){return selection&&hitRegions.find(r=>r.type===selection.type&&(r.type==='sticker'?r.index===selection.index:r.type==='text'?r.part===selection.part:true));}
function paintSelection(){
 const c=overlay?.getContext?.('2d');if(!c)return;
 c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);
 if(play||!selection)return;
 const r=currentRegion();if(!r)return;
 const [x,y,w,h]=r.box;
 let corners=[world(r.matrix,x,y),world(r.matrix,x+w,y),world(r.matrix,x+w,y+h),world(r.matrix,x,y+h)];
 // A cover-size backdrop can extend beyond the stage; retain a visible crop outline.
 if(r.type==='background'&&corners.every(p=>p.x<0||p.x>W||p.y<0||p.y>H))corners=[{x:3,y:3},{x:W-3,y:3},{x:W-3,y:H-3},{x:3,y:H-3}];
 const trace=()=>{c.beginPath();c.moveTo(corners[0].x,corners[0].y);for(const p of corners.slice(1))c.lineTo(p.x,p.y);c.closePath();c.stroke();};
 c.strokeStyle='#ffffff';c.lineWidth=4;trace();c.strokeStyle='#555555';c.lineWidth=1.7;trace();
 for(const p of corners){c.fillStyle='#ffffff';c.fillRect(p.x-4,p.y-4,8,8);c.strokeStyle='#555555';c.lineWidth=1.5;c.strokeRect(p.x-4,p.y-4,8,8);}
 // Small selection label, clamped to the visible stage.
 const label=r.label+' · 드래그하여 이동';
 c.font='12px "Noto Sans KR", "Malgun Gothic", sans-serif';c.textBaseline='middle';c.textAlign='left';
 const lx=clamp(Math.min(...corners.map(p=>p.x)),5,W-190),ly=clamp(Math.min(...corners.map(p=>p.y))-24,5,H-23);
 const tw=c.measureText(label).width+14;c.fillStyle='#555555';c.fillRect(lx,ly,tw,22);c.fillStyle='#fff';c.fillText(label,lx+7,ly+11);
}
function selectPreview(type,index){
 if(play)stop();
 selection=type?(type==='text'?{type,part:index||activeTextPart}:{type,index}):null;
 if(type==='sticker'&&Number.isInteger(index))selected=index;
 draw();
}
function pointOnCanvas(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};}
function pickRegion(p){
 return [...hitRegions].reverse().find(r=>{
  if(r.type==='background')return p.x>=0&&p.x<=W&&p.y>=0&&p.y<=H;
  if((r.target==='photo'||r.target==='letter')&&covered(p))return false;
  if(r.type==='text'&&r.target==='envelope'&&!covered(p))return false;
  return inBox(r,p);
 });
}
canvas.addEventListener('pointerdown',e=>{
 if(!ready||e.button!==0)return;
 if(play)stop();
 const p=pointOnCanvas(e),r=pickRegion(p);
 if(!r){selectPreview(null);return;}
 if(r.type==='sticker'){openTab('sticker');selected=r.index;selection={type:'sticker',index:r.index};renderStickerUI();}
 else if(r.type==='text'){openTab(isEnvelopePart(r.part)?'paper':'text',r.part);selection={type:'text',part:r.part};}
 else{openTab(r.type==='photo'?'photo':'paper');selection={type:r.type};}
 if(r.type==='photo'&&!photoImage){draw();return;}
 const start=local(r.parent,p.x,p.y);
 const value=r.type==='sticker'?S.stickers[r.index]:r.type==='text'?S.styles[r.part]:r.type==='photo'?{x:S.photoX,y:S.photoY}:{x:S.bgX,y:S.bgY};
 dragEdit={region:r,start,x:value.x,y:value.y,pointer:e.pointerId};
 canvas.setPointerCapture?.(e.pointerId);canvas.style.cursor='grabbing';e.preventDefault();draw();
});
canvas.addEventListener('pointermove',e=>{
 if(!dragEdit){
  if(!play&&ready){const r=pickRegion(pointOnCanvas(e));canvas.style.cursor=r?'grab':'default';}
  return;
 }
 const {region:r,start,x,y}=dragEdit,p=pointOnCanvas(e),q=local(r.parent,p.x,p.y);
 const dx=q.x-start.x,dy=q.y-start.y;
 if(r.type==='sticker'&&S.stickers[r.index]){
  const k=S.stickers[r.index];k.x=Math.round(clamp(x+dx*100/r.w,0,100));k.y=Math.round(clamp(y+dy*100/r.h,0,100));
  for(const [id,value] of [['stickerX',k.x],['stickerY',k.y]]){$(id).value=value;syncRangeValue(id,true);}
 }else if(r.type==='text'){
  const style=S.styles[r.part];style.x=Math.round(clamp(x+dx,-250,250));style.y=Math.round(clamp(y+dy,-30,isEnvelopePart(r.part)?335:400));
  for(const [id,value] of [['partX',style.x],['partY',style.y]]){$(id).value=value;syncRangeValue(id,true);}
 }else if(r.type==='photo'){
  S.photoX=Math.round(clamp(x+dx/.85,-100,100));S.photoY=Math.round(clamp(y+dy/.85,-100,100));updateField('photoX');updateField('photoY');
 }else if(r.type==='background'){
  S.bgX=Math.round(clamp(x+dx*200/W,-200,200));S.bgY=Math.round(clamp(y+dy*200/H,-200,200));updateField('bgX');updateField('bgY');
 }
 draw();
});
function endDrag(){dragEdit=null;canvas.style.cursor='grab';}
canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);canvas.addEventListener('lostpointercapture',endDrag);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&selection){selection=null;dragEdit=null;draw();}});
function linkPositionControls(ids,type){
 for(const id of ids)for(const control of [$(id),$(id+'Out')])if(control){
  const focus=()=>{if(type==='background'&&!backgroundImage||type==='photo'&&!S.photo||type==='sticker'&&selected<0)return;selectPreview(type,type==='sticker'?selected:type==='text'?activeTextPart:undefined);};
  control.addEventListener('focus',focus);control.addEventListener('pointerdown',focus);
 }
}
linkPositionControls(['bgZoom','bgX','bgY','bgRotation','backgroundBlur'],'background');
linkPositionControls(['zoom','photoX','photoY','photoRotation','photoLift'],'photo');
linkPositionControls(['stickerX','stickerY','stickerSize','stickerAngle'],'sticker');
linkPositionControls(['partX','partY','partSize','partLineHeight'],'text');

function draw(){if(ready){render(canvas,time,S,!play);saveDraft();}}
function loop(now){if(play&&!busy){time=(now-started)/1000;render(canvas,time);if(time*S.speed>2.4){$('stageStatus').textContent='열린 편지 · 모션';}else $('stageStatus').textContent='개봉 중';}raf=requestAnimationFrame(loop);}
function updateMode(){ $('editMode').classList.toggle('active',!play);$('playMode').classList.toggle('active',play);$('playPause').textContent=play?'Ⅱ':'▶';$('playPause').setAttribute('aria-label',play?'모션 정지':'모션 재생');$('stageStatus').textContent=play?'개봉 중':'편집 미리보기';}
function start(){if(!ready)return;selection=null;paintSelection();play=true;time=0;started=performance.now();updateMode();draw();}
function stop(){play=false;time=3;updateMode();draw();}
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').classList.remove('show'),2700);}
const numeric=['bgZoom','bgX','bgY','bgRotation','gradientAngle','backgroundBlur','zoom','photoX','photoY','photoRotation','brightness','contrast','photoLift','angle','amplitude','period','speed','shadow','blur'];
const fields=['envelopeTitle','envelopeSub','greeting','message','signature','date','caption','background','gradientStart','gradientEnd',...numeric,'gray'];
function resizeNumber(out){if(out)out.style.width=Math.max(30,Math.min(63,12+Math.max(2,String(out.value).length)*8.8))+'px';}
function syncRangeValue(id,force=false){const slider=$(id);if(!slider||slider.type!=='range')return;const out=$(id+'Out');if(out){if(force||document.activeElement!==out)out.value=slider.value;resizeNumber(out);}}
function updateField(id){const e=$(id);if(!e)return;if(e.type==='checkbox')e.checked=S[id];else e.value=S[id];syncRangeValue(id);}
function bindNumber(id){
 const slider=$(id),out=$(id+'Out');
 const apply=commit=>{
  resizeNumber(out);
  if(out.value.trim()===''||!Number.isFinite(Number(out.value))){if(commit){out.value=slider.value;resizeNumber(out);}return;}
  const min=Number(slider.min),max=Number(slider.max),step=Number(slider.step||1),raw=Number(out.value);
  if(!commit&&(raw<min||raw>max))return;
  const n=Number(clamp(min+Math.round((clamp(raw,min,max)-min)/step)*step,min,max).toFixed(6));
  slider.value=String(n);slider.dispatchEvent(new Event('input',{bubbles:true}));
  if(commit){out.value=slider.value;resizeNumber(out);}
 };
 resizeNumber(out);
 out.addEventListener('input',()=>apply(false));out.addEventListener('change',()=>apply(true));out.addEventListener('blur',()=>apply(true));
 out.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();out.blur();}if(e.key==='Escape'){out.value=slider.value;out.blur();}});
}
function updateToggles(){for(let id of ['photoToggle','photoToggle2'])$(id).setAttribute('aria-checked',String(S.photo));for(let id of ['floatToggle','floatToggle2'])$(id).setAttribute('aria-checked',String(S.float));}
function updateTheme(){
 document.querySelectorAll('[data-theme]').forEach(b=>{b.classList.toggle('active',b.dataset.theme===S.theme);b.setAttribute('aria-pressed',String(b.dataset.theme===S.theme));});
 const a=images[S.theme];
 $('paperStyleRow').hidden=!a;
 for(const [id,src] of [['basicPaperPreview',a?.basicPreview],['framePaperPreview',a?.framePreview]]){
  const im=$(id);
  if(src){if(im.getAttribute('src')!==src)im.src=src;}else im.removeAttribute('src');
 }
 const effectiveStyle=S.paperStyle==='frame'&&a?.letterFrame?'frame':'basic';
 document.querySelectorAll('[data-paper-style]').forEach(b=>{
  const active=b.dataset.paperStyle===effectiveStyle;
  b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
  b.disabled=b.dataset.paperStyle==='frame'&&!a?.letterFrame;
 });
}
function updateBG(){
 document.querySelectorAll('.bg-dot').forEach(b=>b.classList.toggle('selected',b.dataset.bg===S.background));
 document.querySelectorAll('[data-bg-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.bgMode===S.bgMode&&!S.transparentBG)));
 for(const mode of ['solid','gradient','image'])$('bg-'+mode).hidden=mode!==S.bgMode||S.transparentBG;
 $('gradientPreview').style.background='linear-gradient('+S.gradientAngle+'deg,'+S.gradientStart+','+S.gradientEnd+')';
 $('gradientStopStart').style.background=S.gradientStart;$('gradientStopEnd').style.background=S.gradientEnd;
 $('gradientStartHex').textContent=S.gradientStart.toUpperCase();$('gradientEndHex').textContent=S.gradientEnd.toUpperCase();
 $('bgFlipX').setAttribute('aria-pressed',String(S.bgFlipX));$('bgFlipY').setAttribute('aria-pressed',String(S.bgFlipY));
 $('transparentBg').setAttribute('aria-pressed',String(S.transparentBG));$('transparent').checked=S.transparentBG;
 $('transparentHint').hidden=!S.transparentBG;$('stage').classList.toggle('is-transparent',S.transparentBG);
 $('removeBackground').disabled=!backgroundImage;$('backgroundEdit').hidden=!backgroundImage;
 $('stage').style.background=S.background;
}
function sync(){fields.forEach(updateField);updateToggles();updateTheme();updateBG();renderTextPart();renderStickerUI();draw();}
fields.forEach(id=>{$(id).addEventListener('input',()=>{const e=$(id);S[id]=e.type==='checkbox'?e.checked:numeric.includes(id)?Number(e.value):e.value;updateField(id);if(['background','gradientStart','gradientEnd','gradientAngle','backgroundBlur','bgZoom','bgX','bgY','bgRotation'].includes(id))updateBG();draw();if(letterParts.includes(id)||envelopeParts.includes(id)){if(id===activeTextPart){updateFontPickerLabel();refreshFontPreviewOptions();}refreshLoadedPart(id);}});});
function setTheme(next){
 if(ready&&!images[next]){toast('이 종이 테마를 불러오지 못했어요. 다른 테마를 선택해 주세요.');return;}
 const currentDefault=S.theme==='black'?'#f3f0e9':defaults.envelopeColor;
 // Keep each explicit custom ink color; adapt only the default to the new paper.
 const nextDefault=next==='black'?'#f3f0e9':defaults.envelopeColor;
 for(const part of envelopeParts)if(S.styles[part].color.toLowerCase()===currentDefault)S.styles[part].color=nextDefault;
 S.envelopeColor=nextDefault;
 S.theme=next;if(isEnvelopePart(activeTextPart))$('partColor').value=S.styles[activeTextPart].color;updateTheme();draw();
}
document.querySelectorAll('[data-theme]').forEach(b=>b.addEventListener('click',()=>setTheme(b.dataset.theme)));
document.querySelectorAll('[data-paper-style]').forEach(b=>b.onclick=()=>{if(b.disabled||!images[S.theme])return;S.paperStyle=b.dataset.paperStyle;updateTheme();draw();});
document.querySelectorAll('.bg-dot').forEach(b=>b.addEventListener('click',()=>{S.transparentBG=false;S.background=b.dataset.bg;updateField('background');updateBG();draw();}));
document.querySelectorAll('[data-bg-mode]').forEach(b=>b.addEventListener('click',()=>{S.transparentBG=false;S.bgMode=b.dataset.bgMode;selection=null;updateBG();draw();}));
$('transparentBg').onclick=()=>{S.transparentBG=!S.transparentBG;selection=null;updateBG();draw();};
$('transparent').addEventListener('change',()=>{S.transparentBG=$('transparent').checked;selection=null;updateBG();draw();});
$('swapGradient').onclick=()=>{[S.gradientStart,S.gradientEnd]=[S.gradientEnd,S.gradientStart];updateField('gradientStart');updateField('gradientEnd');updateBG();draw();};
for(const key of ['bgFlipX','bgFlipY'])$(key).onclick=()=>{S[key]=!S[key];selectPreview('background');updateBG();draw();};
$('resetBgImage').onclick=()=>{for(const key of ['bgZoom','bgX','bgY','bgRotation','bgFlipX','bgFlipY','backgroundBlur']){S[key]=defaults[key];if(numeric.includes(key))updateField(key);}updateBG();draw();};
$('backgroundFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{
  const u=URL.createObjectURL(f);let im;try{im=await load(u);}finally{URL.revokeObjectURL(u);}
  const ref=await rememberAsset(f,f.name);backgroundImage=im;backgroundRef=ref;S.bgMode='image';S.transparentBG=false;for(const key of ['bgZoom','bgX','bgY','bgRotation','bgFlipX','bgFlipY','backgroundBlur']){S[key]=defaults[key];if(numeric.includes(key))updateField(key);}selection={type:'background'};$('backgroundUploadLabel').textContent=f.name.length>30?f.name.slice(0,28)+'…':f.name;updateBG();draw();toast(ref.id?'배경 이미지를 추가했어요.':'배경 이미지를 추가했지만 브라우저에 저장하지 못했어요.');
 }catch(err){toast('배경 이미지를 불러오지 못했어요.');}
};
$('removeBackground').onclick=()=>{backgroundImage=null;backgroundRef=null;selection=null;$('backgroundUploadLabel').textContent='배경 이미지 선택';updateBG();draw();};

['photoToggle','photoToggle2'].forEach(id=>$(id).addEventListener('click',()=>{S.photo=!S.photo;updateToggles();draw();}));
['floatToggle','floatToggle2'].forEach(id=>$(id).addEventListener('click',()=>{S.float=!S.float;updateToggles();draw();}));
function openTab(tab,part){
 document.querySelectorAll('.tab').forEach(i=>{i.classList.toggle('active',i.dataset.tab===tab);i.setAttribute('aria-selected',String(i.dataset.tab===tab));});
 document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!=='panel-'+tab);
 if(tab==='paper'||tab==='text'){
  activeTextPart=tab==='paper'?(envelopeParts.includes(part)?part:activeEnvelopePart):(letterParts.includes(part)?part:activeLetterPart);
  renderTextPart();
 }
}
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>{openTab(b.dataset.tab);selection=null;draw();}));
$('playMode').onclick=start;$('restart').onclick=start;$('editMode').onclick=stop;$('playPause').onclick=()=>play?stop():start();
$('photoFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const im=await imageFromBlob(f),ref=await rememberAsset(f,f.name);photoImage=im;photoRef=ref;S.photo=true;selection={type:'photo'};$('uploadLabel').textContent=shortName(f.name,25);updateToggles();draw();toast(ref.id?'사진을 추가했어요.':'사진을 추가했지만 브라우저에 저장하지 못했어요.');}catch(err){toast('이미지를 불러오지 못했어요.');}};
$('removePhoto').onclick=()=>{photoImage=null;photoRef=null;selection=null;$('uploadLabel').textContent='이미지 선택';draw();};
const partNames={greeting:'인사말',message:'본문',signature:'서명',date:'날짜',envelopeTitle:'앞면 제목',envelopeSub:'하단 문구'};
const partFields={partFont:'font',partWeight:'weight',partColor:'color',partSize:'size',partLineHeight:'lineHeight',partAlign:'align',partX:'x',partY:'y'};
function rebuildFontSelect(){
 const select=$('partFont');select.replaceChildren();
 for(const group of fontGroups){if(!group.entries.length)continue;let optgroup=document.createElement('optgroup');optgroup.label=group.label;for(const entry of group.entries){const opt=document.createElement('option');opt.value=entry.id;opt.textContent=entry.name;optgroup.appendChild(opt);}select.appendChild(optgroup);}
 select.value=S.styles[activeTextPart].font;
}
function fontPreviewText(entry){
 const value=String(S[activeTextPart]??'');
 return value.trim()?value:((activeTextPart==='date'||activeTextPart==='envelopeSub')?'YYYY. MM. DD.':activeTextPart==='envelopeTitle'?'For you.':fontSample(entry));
}
function setFontPreview(sample,entry){
 const value=fontPreviewText(entry);
 sample.textContent=value;sample.title=value;
 sample.style.fontFamily=fontMap[entry.id];sample.style.fontSize=(entry.sampleSize||23)+'px';
}
function updateFontPickerLabel(){
 const entry=fontEntry(S.styles[activeTextPart].font);
 $('fontCurrentName').textContent=entry.name;
 setFontPreview($('fontCurrentSample'),entry);
}
function refreshFontPreviewOptions(){
 if(!fontPickerOpen)return;
 $('fontOptionList').querySelectorAll('.font-option').forEach(b=>setFontPreview(b.querySelector('.font-option-sample'),fontEntry(b.dataset.fontKey)));
}
function renderFontOptions(){
 const list=$('fontOptionList');list.replaceChildren();
 const selectedFont=S.styles[activeTextPart].font;
 for(const group of fontGroups){if(!group.entries.length||(fontFilter!=='all'&&fontFilter!==group.id))continue;
  const box=document.createElement('div');box.className='font-group';box.setAttribute('role','group');box.setAttribute('aria-label',group.label);
  const heading=document.createElement('div');heading.className='font-group-label';heading.textContent=group.label;box.appendChild(heading);
  for(const entry of group.entries){
   const b=document.createElement('button');b.type='button';b.className='font-option';b.dataset.fontKey=entry.id;b.setAttribute('role','option');b.setAttribute('aria-selected',String(entry.id===selectedFont));b.setAttribute('aria-label',entry.name);
   const name=document.createElement('span');name.className='font-option-name';name.textContent=entry.name;
   const sample=document.createElement('span');sample.className='font-option-sample';setFontPreview(sample,entry);
   const check=document.createElement('span');check.className='font-option-check';check.textContent='✓';check.setAttribute('aria-hidden','true');
   b.append(name,sample,check);b.onclick=()=>chooseFont(entry.id);box.appendChild(b);
  }
  list.appendChild(box);
 }
 document.querySelectorAll('[data-font-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fontFilter===fontFilter)));
}
function setFontPicker(open,focus=false){
 fontPickerOpen=open;$('fontPickerPanel').hidden=!open;$('fontPickerToggle').setAttribute('aria-expanded',String(open));
 if(open){fontFilter='all';renderFontOptions();if(focus){const item=$('fontOptionList').querySelector('[aria-selected="true"]')||$('fontOptionList').querySelector('.font-option');item?.focus();}}
 else if(focus)$('fontPickerToggle').focus();
}
function chooseFont(id){
 if(!fontMap[id])return;
 S.styles[activeTextPart].font=id;$('partFont').value=id;updateFontPickerLabel();setFontPicker(false,true);draw();refreshLoadedPart(activeTextPart);
}
function renderTextPart(){
 const envelope=isEnvelopePart(activeTextPart);
 if(envelope)activeEnvelopePart=activeTextPart;else activeLetterPart=activeTextPart;
 document.querySelectorAll('[data-text-part]').forEach(b=>{
  const on=b.dataset.textPart===(isEnvelopePart(b.dataset.textPart)?activeEnvelopePart:activeLetterPart);
  b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));
 });
 document.querySelectorAll('[data-text-content]').forEach(el=>el.hidden=el.dataset.textContent!==(isEnvelopePart(el.dataset.textContent)?activeEnvelopePart:activeLetterPart));
 // Move the one complete typography editor between the two sections.
 // It retains the same category previews, uploaded fonts, events and sliders.
 const mount=$(envelope?'envelopeTypographyMount':'letterTypographyMount'),editor=$('typographyControls');
 if(editor.parentElement!==mount)mount.appendChild(editor);
 $('activeTextLabel').textContent=partNames[activeTextPart];
 for(const id of ['partY','partYOut'])$(id).max=envelope?'335':'400';
 for(const id of ['partSize','partSizeOut'])$(id).max=envelope?'64':'42';
 const style=S.styles[activeTextPart];
 for(const [id,key] of Object.entries(partFields)){const el=$(id);el.value=style[key];syncRangeValue(id,true);}
 setFontPicker(false);updateFontPickerLabel();refreshLoadedPart(activeTextPart);
}
rebuildFontSelect();
$('fontPickerToggle').onclick=()=>setFontPicker(!fontPickerOpen);
$('fontPickerToggle').addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();setFontPicker(true,true);}if(e.key==='Escape')setFontPicker(false);});
document.querySelectorAll('[data-font-filter]').forEach(b=>b.addEventListener('click',()=>{fontFilter=b.dataset.fontFilter;renderFontOptions();}));
$('fontPickerPanel').addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.preventDefault();setFontPicker(false,true);return;}
 if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
 const items=[...$('fontOptionList').querySelectorAll('.font-option')];if(!items.length)return;
 const from=items.indexOf(document.activeElement);let i=e.key==='Home'?0:e.key==='End'?items.length-1:e.key==='ArrowDown'?Math.min(items.length-1,from+1):Math.max(0,from-1);e.preventDefault();items[i].focus();
});
document.addEventListener('click',e=>{if(fontPickerOpen&&!$('fontPicker').contains(e.target))setFontPicker(false);});
document.querySelectorAll('[data-text-part]').forEach(b=>b.addEventListener('click',()=>{activeTextPart=b.dataset.textPart;renderTextPart();selectPreview('text',activeTextPart);}));
for(const part of envelopeParts)$(part).addEventListener('focus',()=>{if(activeTextPart===part)selectPreview('text',part);});
for(const [id,key] of Object.entries(partFields))$(id).addEventListener('input',()=>{let el=$(id);S.styles[activeTextPart][key]=el.type==='range'?Number(el.value):el.value;syncRangeValue(id);if(key==='font'){updateFontPickerLabel();refreshLoadedPart(activeTextPart);}if(key==='weight')refreshLoadedPart(activeTextPart);draw();});
$('fontUploadBtn').onclick=()=>$('fontFile').click();
async function registerCustomFont(key,name,blob){
 const family='DearYouFont'+key.slice('customfont'.length),face=new FontFace(family,await blob.arrayBuffer());
 await face.load();document.fonts.add(face);
 fontMap[key]='"'+family+'", "Gowun Batang", Georgia, serif';
 fontGroups.find(g=>g.id==='custom').entries.push({id:key,name,sample:'Dear you,'});
}
$('fontFile').onchange=async e=>{
 const f=e.target.files[0],part=activeTextPart;e.target.value='';if(!f)return;
 try{
  if(f.size>20*1024*1024)throw Error('폰트 파일은 20MB 이하로 선택해주세요.');
  if(!/\.(ttf|otf|woff2?)$/i.test(f.name))throw Error('TTF, OTF, WOFF 또는 WOFF2 파일을 선택해주세요.');
  const key='customfont'+(++customFontNumber),name=f.name.replace(/\.[^.]+$/,'');
  await registerCustomFont(key,name,f);
  const ref=await rememberAsset(f,name);customFontAssets.set(key,ref);
  S.styles[part].font=key;rebuildFontSelect();renderTextPart();refreshLoadedPart(part);draw();
  toast(ref.id?'폰트를 추가했어요.':'폰트를 추가했지만 브라우저에 저장하지 못했어요.');
 }catch(err){toast(err.message||'폰트를 읽지 못했어요.');}
};
const stickerNames={heart:'하트',star:'별',post:'스탬프',barcode:'바코드',tape:'테이프',line1:'장식 라인 1',line2:'장식 라인 2'};
function stickerLabel(k){return k.type==='custom'?(customStickerAssets.get(k.assetId)?.name||'이미지 스티커'):stickerNames[k.type];}
function renderStickerUI(){
 let list=$('stickerList');list.replaceChildren();
 S.stickers.forEach((k,i)=>{let b=document.createElement('button');b.className='sticker-item'+(selected===i?' active':'');b.textContent=stickerLabel(k)+' · '+({envelope:'봉투',letter:'편지지',photo:'사진'}[k.target]);b.onclick=()=>{selected=i;selectPreview('sticker',i);renderStickerUI();draw();};list.appendChild(b);});
 $('stickerEditor').hidden=selected<0||!S.stickers[selected];if(!$('stickerEditor').hidden){
  let k=S.stickers[selected];for(let id of ['Target','X','Y','Size','Angle','Color']){const name='sticker'+id;$(name).value=k[id.toLowerCase()];syncRangeValue(name,true);}
  $('stampTextRow').hidden=k.type!=='post';$('stickerText').value=k.text||'';
  $('stickerTintRow').hidden=k.type!=='custom';$('stickerTint').checked=!!k.tint;
  $('stickerColorRow').hidden=k.type==='custom'&&!k.tint;
  $('stickerEffects').hidden=k.type!=='custom';
  if(k.type==='custom'){
   const fx={...stickerEffectsDefaults,...k};
   $('stickerStroke').setAttribute('aria-checked',String(fx.stroke));
   $('stickerShadow').setAttribute('aria-checked',String(fx.shadow));
   $('stickerStrokeSettings').hidden=!fx.stroke;$('stickerShadowSettings').hidden=!fx.shadow;
   for(const [id,key] of Object.entries(stickerEffectFields)){$(id).value=fx[key];syncRangeValue(id,true);}
  }
 }
}
function addSticker(type,assetId){
 if(S.stickers.length>=30){toast('장식은 최대 30개까지 추가할 수 있어요.');return;}
 S.stickers.push({type,assetId,target:'envelope',x:50,y:75,size:type==='post'?95:lineArt[type]?130:40,angle:0,color:type==='post'||lineArt[type]?(S.theme==='black'?'#f3f0e9':'#3f3f3f'):'#9d413c',text:'',tint:false,...stickerEffectsDefaults});selected=S.stickers.length-1;selectPreview('sticker',selected);renderStickerUI();draw();
}
document.querySelectorAll('[data-sticker]').forEach(b=>b.onclick=()=>addSticker(b.dataset.sticker));
function renderCustomStickerLibrary(){
 const root=$('customStickerLibrary');root.replaceChildren();root.hidden=customStickerAssets.size===0;
 for(const [id,asset] of customStickerAssets){const button=document.createElement('button');button.type='button';button.title=asset.name;button.setAttribute('aria-label',asset.name+' 스티커 추가');const im=document.createElement('img');im.src=asset.thumbnail;im.alt=asset.name;button.append(im);button.onclick=()=>addSticker('custom',id);root.append(button);}
}
$('stickerUploadBtn').onclick=()=>$('stickerFile').click();
$('stickerFile').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';let added=0;
 for(const f of files){
  if(customStickerAssets.size>=30){toast('이미지 스티커는 최대 30개까지 등록할 수 있어요.');break;}
  try{if(f.size>15*1024*1024)throw Error('이미지 스티커는 15MB 이하로 선택해주세요.');let u=URL.createObjectURL(f),im;try{im=await load(u);}finally{URL.revokeObjectURL(u);}
   const pic=stickerCanvas(im),name=f.name.replace(/\.[^.]+$/,'');
   const blob=await new Promise(resolve=>pic.toBlob(resolve,'image/png'));
   const ref=await rememberAsset(blob||f,name),id='asset'+(++stickerAssetNumber);
   customStickerAssets.set(id,{name,image:pic,thumbnail:pic.toDataURL('image/png'),ref});addSticker('custom',id);added++;
  }catch(err){toast(err.message||'이미지 스티커를 불러오지 못했어요.');}
 }
 renderCustomStickerLibrary();saveDraft();if(added)toast([...customStickerAssets.values()].some(a=>!a.ref?.id)?'장식을 추가했지만 일부 이미지는 저장하지 못했어요.':added+'개의 이미지 스티커를 추가했어요.');
};
for(let id of ['Target','X','Y','Size','Angle','Color','Text','Tint'])$('sticker'+id).addEventListener('input',()=>{let k=S.stickers[selected];if(!k)return;let el=$('sticker'+id);k[id.toLowerCase()]=el.type==='checkbox'?el.checked:el.type==='range'?Number(el.value):el.value;syncRangeValue('sticker'+id);if(id==='Target'||id==='Tint')renderStickerUI();draw();});
for(const [id,key] of Object.entries(stickerEffectFields))$(id).addEventListener('input',()=>{const k=S.stickers[selected];if(!k||k.type!=='custom')return;const el=$(id);k[key]=el.type==='range'?Number(el.value):el.value;syncRangeValue(id);draw();});
for(const [id,key] of [['stickerStroke','stroke'],['stickerShadow','shadow']])$(id).onclick=()=>{const k=S.stickers[selected];if(!k||k.type!=='custom')return;k[key]=!k[key];renderStickerUI();draw();};
[...numeric,'partSize','partLineHeight','partX','partY','stickerX','stickerY','stickerSize','stickerAngle',...Object.keys(stickerEffectFields).filter(id=>$(id).type==='range')].forEach(bindNumber);
$('deleteSticker').onclick=()=>{S.stickers.splice(selected,1);selected=-1;selection=null;renderStickerUI();draw();};
$('reset').onclick=()=>{if(!confirm('현재 편지 작업을 초기화할까요?'))return;restoreIssue=false;missingStickerRefs=[];missingFontRefs=[];S=structuredClone(defaults);if(ready&&!images[S.theme])S.theme=themes.find(t=>images[t])||S.theme;photoImage=null;backgroundImage=null;photoRef=null;backgroundRef=null;$('backgroundUploadLabel').textContent='배경 이미지 선택';selected=-1;selection=null;activeLetterPart='greeting';activeEnvelopePart='envelopeTitle';activeTextPart=document.querySelector('.tab.active')?.dataset.tab==='paper'?activeEnvelopePart:activeLetterPart;$('uploadLabel').textContent='이미지 선택';sync();stop();toast('초기화했어요.');};
function download(blob,name){let a=document.createElement('a');let url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
const exportSettingIds=['pngResolution','gifResolution','gifFPS','mp4Resolution','mp4Quality','duration'];
for(const id of exportSettingIds)$(id).addEventListener('change',saveDraft);
const dialog=$('exportDialog');$('exportOpen').onclick=()=>dialog.showModal();$('exportClose').onclick=() => dialog.close();$('exportSettingsDone').onclick=()=>dialog.close();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const exportButtons=[...document.querySelectorAll('[data-export]')];
function progress(message){const el=$('exportProgress');el.hidden=false;el.textContent=message;}
async function exportFile(f){
 if(busy||!ready)return;
 busy=true;exportButtons.forEach(b=>b.disabled=true);progress('저장 준비 중…');
 const settings=structuredClone(S),uploaded=photoImage,bgUploaded=backgroundImage,secs=Number($('duration').value),out=document.createElement('canvas');let width=Number($(f+'Resolution').value);out.width=width;out.height=Math.round(width*H/W/2)*2;
 // GIF reads many frames back to the CPU; request the readback-optimized context up front.
 const outCtx=out.getContext('2d',f==='gif'?{willReadFrequently:true}:undefined);
 outCtx.imageSmoothingEnabled=true;outCtx.imageSmoothingQuality='high';
 let stream=null;
 try{
  await Promise.all(Object.entries(settings.styles).map(([part,style])=>ensureStyleFont(style,settings[part])));
  await document.fonts.ready;
  if(f==='png'){
   render(out,3/settings.speed,settings,true,settings.transparentBG,uploaded,bgUploaded);
   const blob=await new Promise(r=>out.toBlob(r,'image/png'));if(!blob)throw Error('PNG 생성 실패');
   download(blob,'dear-you-'+settings.theme+'.png');
  }else if(f==='gif'){
   const fps=Number($('gifFPS').value)||25,total=Math.round(secs*fps),sample=[];
   for(const t of [0,.7,1.4,2.2,3,secs-.1]){
    render(out,t,settings,false,false,uploaded,bgUploaded);
    sample.push(outCtx.getImageData(0,0,out.width,out.height).data);
   }
   const enc=new DearGif(out.width,out.height,sample);
   for(let i=0;i<total;i++){
    render(out,i/fps,settings,false,false,uploaded,bgUploaded);
    // GIF timing is in hundredths of a second. 25fps is exactly 4cs;
    // alternate delays for other rates to avoid duration drift.
    const delay=Math.max(2,Math.round((i+1)*100/fps)-Math.round(i*100/fps));
    enc.frame(outCtx.getImageData(0,0,out.width,out.height).data,delay);
    if(i%3===0||i===total-1){progress('GIF 만드는 중… '+Math.round((i+1)/total*100)+'%');await sleep(0);}
   }
   download(enc.finish(),'dear-you-'+settings.theme+'.gif');
  }else{
   const fps=30,high=$('mp4Quality').value==='high';
   const bitrate=Math.round((high?24000000:10000000)*(out.width*out.height)/(1440*1152));
   const drawFrame=t=>render(out,t,settings,false,false,uploaded,bgUploaded);
   let blob=null;
   // Render and encode every frame at exact timestamps whenever WebCodecs is available.
   // This does not depend on the speed of the user's screen or live capture.
   try{
    blob=await DearMP4.encode(out,fps,secs,bitrate,drawFrame,n=>progress('MP4 만드는 중… '+n+'%'));
   }catch(e){console.warn('Direct video encoder unavailable; using recorder:',e?.message);}
   if(!blob){
    if(!window.MediaRecorder||!out.captureStream)throw Error('이 브라우저는 MP4 저장을 지원하지 않아요. 최신 Chrome이나 Edge에서 다시 시도해주세요.');
    const preferredLevel=out.width>=1800?'32':'2a';
    const candidates=['video/mp4','video/mp4;codecs=avc1.4200'+preferredLevel,'video/mp4;codecs=avc1.42001f'];
    drawFrame(0);stream=out.captureStream(fps);
    let rec=null;
    for(const mimeType of candidates){
     if(!MediaRecorder.isTypeSupported(mimeType))continue;
     try{rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:bitrate});break;}catch(e){}
    }
    if(!rec)throw Error('이 브라우저에서는 MP4 인코딩을 지원하지 않아요. 최신 Chrome 또는 Edge에서 다시 시도해주세요.');
    const track=stream.getVideoTracks()[0],chunks=[];
    const done=new Promise((res,rej)=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};rec.onstop=()=>res(new Blob(chunks,{type:'video/mp4'}));rec.onerror=e=>rej(e.error||Error('영상 인코딩 실패'));});
    done.catch(()=>{});
    rec.start(250);const begin=performance.now();
    try{
     // Trigger canvas capture explicitly, using the elapsed clock only for the compatibility path.
     await new Promise(res=>{function tick(n){
      const t=Math.max(0,(n-begin)/1000);
      if(rec.state!=='recording'){res();return;}
      drawFrame(Math.min(t,secs));if(track?.requestFrame)track.requestFrame();
      progress('MP4 녹화 중… '+Math.round(Math.min(t/secs,1)*100)+'%');
      if(t<secs)requestAnimationFrame(tick);else res();
     }requestAnimationFrame(tick);});
    }finally{if(rec.state!=='inactive')rec.stop();}
    blob=await done;
    // A successful recorder stop can still yield an incomplete/one-frame video.
    const url=URL.createObjectURL(blob),video=document.createElement('video');
    try{
     video.preload='metadata';
     const duration=await new Promise((resolve,reject)=>{
      const id=setTimeout(()=>reject(Error('MP4 영상 길이를 확인할 수 없습니다.')),4500);
      video.onloadedmetadata=()=>{clearTimeout(id);resolve(video.duration);};video.onerror=()=>{clearTimeout(id);reject(Error('MP4 영상 재생 정보를 읽을 수 없습니다.'));};video.src=url;
     });
     if(Number.isFinite(duration)&&duration<secs*.8)throw Error('영상이 중간에 끊겼어요. 해상도를 낮추거나 최신 Chrome에서 다시 시도해주세요.');
    }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
   }
   if(!blob.size)throw Error('MP4 영상 생성에 실패했어요.');
   download(blob,'dear-you-'+settings.theme+'.mp4');
  }
  progress(f.toUpperCase()+' 저장 완료');toast('편지를 저장했어요.');
 }catch(e){progress(e.message||'저장에 실패했어요.');toast('저장에 실패했어요.');}
 finally{if(stream)stream.getTracks().forEach(t=>t.stop());busy=false;exportButtons.forEach(b=>b.disabled=false);}
}
exportButtons.forEach(b=>b.onclick=()=>exportFile(b.dataset.export));
// Persist only project data, not animation frames, bounding boxes or volatile DOM.
let restoreAttempted=false,restoringDraft=false,lastDraftJSON='',lastAssetIds=new Set(),restoreIssue=false;
let missingStickerRefs=[],missingFontRefs=[];
function shortName(name,max){return name.length>max?name.slice(0,max-2)+'…':name;}
async function imageFromBlob(blob){
 const url=URL.createObjectURL(blob);try{return await load(url);}finally{URL.revokeObjectURL(url);}
}
function stickerCanvas(im){
 const scale=Math.min(1,1024/Math.max(im.width,im.height)),pic=document.createElement('canvas');
 pic.width=Math.max(1,Math.round(im.width*scale));pic.height=Math.max(1,Math.round(im.height*scale));
 pic.getContext('2d').drawImage(im,0,0,pic.width,pic.height);return pic;
}
async function rememberAsset(blob,name){
 try{return {id:await DraftStore.put(blob),name};}
 catch(e){console.warn('Draft asset storage unavailable',e?.name);return {id:null,name};}
}
function draftStatus(message,error=false){
 const el=$('draftStatus');if(!el)return;
 if(el.textContent!==message)el.textContent=message;el.classList.toggle('error',error);
}
function currentDraft(){
 return {version:1,state:S,photo:photoRef,background:backgroundRef,
  stickers:[...customStickerAssets].map(([key,a])=>({key,ref:a.ref})).concat(missingStickerRefs),
  fonts:[...customFontAssets].map(([key,ref])=>({key,ref})).concat(missingFontRefs),
  stickerAssetNumber,customFontNumber,activeTextPart,activeLetterPart,activeEnvelopePart,
  tab:document.querySelector('.tab.active')?.dataset.tab||'paper',
  exportQualityVersion:2,exportSettings:Object.fromEntries(exportSettingIds.map(id=>[id,$(id).value]))};
}
function draftRefs(d){return [d.photo,d.background,...(d.stickers||[]).map(a=>a.ref),...(d.fonts||[]).map(a=>a.ref)].filter(Boolean);}
function saveDraft(){
 if(!ready||restoringDraft)return;
 const draft=currentDraft(),raw=JSON.stringify(draft);
 const refs=draftRefs(draft),incomplete=refs.some(ref=>!ref.id)||restoreIssue;
 if(raw===lastDraftJSON){if(incomplete)draftStatus('일부 첨부 파일 저장 또는 복원 실패',true);return;}
 try{
  DraftStore.write(raw);
  const nextIds=new Set(refs.map(ref=>ref.id).filter(Boolean));
  // Only discard replaced/removed attachments after the new draft is written.
  // Avoid deleting any records when restoration was incomplete.
  const removed=[...lastAssetIds].filter(id=>!nextIds.has(id));
  lastAssetIds=nextIds;lastDraftJSON=raw;
  if(!restoreIssue&&removed.length)DraftStore.remove(removed).catch(()=>{});
  draftStatus(incomplete?'일부 첨부 파일 저장 또는 복원 실패':'자동 저장됨 · 이 브라우저',incomplete);
 }catch(e){draftStatus('자동 저장 실패 · 브라우저 저장공간 확인',true);}
}
async function restoreDraft(){
 if(restoreAttempted)return;
 restoreAttempted=true;restoringDraft=true;
 try{
  const d=DraftStore.read();if(!d||d.version!==1||!d.state)return;
  const refs=draftRefs(d);lastAssetIds=new Set(refs.map(ref=>ref.id).filter(Boolean));
  const base=structuredClone(defaults),saved=d.state;
  // Merge known fields with current defaults, so later versions can add controls safely.
  for(const key of Object.keys(base)){
   if(key==='styles'||key==='stickers')continue;
   if(typeof saved[key]===typeof base[key])base[key]=saved[key];
  }
  if(!themes.includes(base.theme))base.theme=defaults.theme;
  if(!['basic','frame'].includes(base.paperStyle))base.paperStyle='basic';
  for(const part of Object.keys(base.styles)){
   const style=saved.styles?.[part];
   if(style)for(const key of Object.keys(base.styles[part]))if(typeof style[key]===typeof base.styles[part][key])base.styles[part][key]=style[key];
  }
  for(const part of envelopeParts)if(!saved.styles?.[part]){
   const style=base.styles[part];
   if(typeof saved.font==='string')style.font=saved.font;
   style.color=typeof saved.envelopeColor==='string'?saved.envelopeColor:(base.theme==='black'?'#f3f0e9':defaults.envelopeColor);
   if(part==='envelopeTitle'&&Number.isFinite(saved.envelopeSize))style.size=clamp(saved.envelopeSize,8,64);
  }
  base.stickers=Array.isArray(saved.stickers)?saved.stickers.slice(0,30).filter(k=>k&&typeof k.type==='string'&&['envelope','letter','photo'].includes(k.target)).map(k=>({...stickerEffectsDefaults,...k})):[];
  S=base;
  const restoreImage=async(ref)=>{
   if(!ref?.id)throw Error('첨부 파일 저장본이 없습니다.');
   const blob=await DraftStore.get(ref.id);if(!(blob instanceof Blob))throw Error('첨부 파일이 없습니다.');
   return imageFromBlob(blob);
  };
  const warn=()=>{restoreIssue=true;};
  if(d.photo){photoRef=d.photo;try{photoImage=await restoreImage(d.photo);$('uploadLabel').textContent=shortName(d.photo.name,25);}catch(e){warn();}}
  if(d.background){backgroundRef=d.background;try{backgroundImage=await restoreImage(d.background);$('backgroundUploadLabel').textContent=shortName(d.background.name,30);}catch(e){warn();}}
  for(const {key,ref} of (Array.isArray(d.stickers)?d.stickers:[])){
   if(!/^asset\d+$/.test(key)||!ref)continue;
   try{const pic=stickerCanvas(await restoreImage(ref));customStickerAssets.set(key,{name:ref.name,image:pic,thumbnail:pic.toDataURL('image/png'),ref});}
   catch(e){warn();missingStickerRefs.push({key,ref});}
   stickerAssetNumber=Math.max(stickerAssetNumber,Number(key.slice(5)));
  }
  for(const {key,ref} of (Array.isArray(d.fonts)?d.fonts:[])){
   if(!/^customfont\d+$/.test(key)||!ref)continue;
   try{
    const blob=await DraftStore.get(ref.id);if(!(blob instanceof Blob))throw Error('폰트 저장본 없음');
    await registerCustomFont(key,ref.name,blob);customFontAssets.set(key,ref);
   }catch(e){warn();missingFontRefs.push({key,ref});}
   customFontNumber=Math.max(customFontNumber,Number(key.slice(10)));
  }
  stickerAssetNumber=Math.max(stickerAssetNumber,Number(d.stickerAssetNumber)||0);
  customFontNumber=Math.max(customFontNumber,Number(d.customFontNumber)||0);
  // Keep references for unavailable stickers/typography so the user's data is not
  // silently substituted. The visible status explains any incomplete restoration.
  for(const part of Object.keys(base.styles))if(!fontMap[base.styles[part].font]){warn();}
  if(letterParts.includes(d.activeLetterPart))activeLetterPart=d.activeLetterPart;
  else if(letterParts.includes(d.activeTextPart))activeLetterPart=d.activeTextPart;
  if(envelopeParts.includes(d.activeEnvelopePart))activeEnvelopePart=d.activeEnvelopePart;
  else if(envelopeParts.includes(d.activeTextPart))activeEnvelopePart=d.activeTextPart;
  if(d.activeTextPart in defaults.styles)activeTextPart=d.activeTextPart;
  if(['paper','text','photo','sticker','motion'].includes(d.tab))openTab(d.tab);
  for(const id of exportSettingIds){
   let value=d.exportSettings?.[id];
   // Older drafts had 900px selected by default. Adopt the new quality preset once.
   if(id==='mp4Resolution'&&!d.exportQualityVersion&&value==='900')value='1440';
   if([...$(id).options].some(o=>o.value===value))$(id).value=value;
  }
  rebuildFontSelect();renderCustomStickerLibrary();
  if(restoreIssue){draftStatus('일부 첨부 파일 복원 실패',true);toast('일부 첨부 파일을 복원하지 못했어요. 브라우저 저장공간을 확인해 주세요.');}
 }catch(e){restoreIssue=true;draftStatus('이전 작업 불러오기 실패',true);console.warn('Draft restore unavailable',e?.name);}
 finally{restoringDraft=false;if(restoreIssue)lastDraftJSON=JSON.stringify(currentDraft());}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveDraft();});
window.addEventListener('pagehide',saveDraft);

async function init(){
 const editor=document.querySelector('.editor'),actions=document.querySelector('.top-actions');
 editor.inert=true;actions.inert=true;
 const stampSrc=$('stampThumb').getAttribute('src')||'assets/stickers/stamp.png';
 $('stampIcon').style.maskImage='url("'+stampSrc+'")';
 $('stampIcon').style.webkitMaskImage='url("'+stampSrc+'")';
 if(!stampImage){try{stampImage=await load($('stampThumb').getAttribute('src')||'assets/stickers/stamp.png');}catch(e){try{stampImage=await load('assets/stickers/stamp.png');}catch(err){console.warn('Stamp image unavailable');}}}

 const restart=$('restart');
 $('stageStatus').textContent='이미지 준비 중…';
 restart.disabled=true;
 ready=false;
 const nextImages={};
 const results=await Promise.allSettled(themes.map(async theme=>{
  const pairs=await Promise.all(names.map(async name=>[name,await loadPaperPart(theme,name)]));
  nextImages[theme]=Object.fromEntries(pairs);
 }));
 images=nextImages;
 await initDecorations();
 await restoreDraft();
 editor.inert=false;actions.inert=false;
 const missing=themes.filter((theme,i)=>results[i].status==='rejected');
 for(let i=0;i<themes.length;i++){
  if(results[i].status==='rejected')console.warn('Paper asset unavailable:',results[i].reason?.message);
 }
 document.querySelectorAll('[data-theme]').forEach(b=>{
  const unavailable=!images[b.dataset.theme];
  b.disabled=unavailable;b.classList.toggle('disabled',unavailable);
  b.title=unavailable?'이 테마를 불러오지 못했어요. 다시 시도해 주세요.':'';
 });
 restart.disabled=false;
 if(!Object.keys(images).length){
  $('stageStatus').textContent='이미지 로딩 실패 · 다시 시도';
  restart.title='이미지 다시 불러오기';restart.setAttribute('aria-label','이미지 다시 불러오기');
  restart.onclick=init;
  toast('편지 파츠를 불러오지 못했어요. 오른쪽 회전 버튼으로 다시 시도해 주세요.');
  return;
 }
 if(!images[S.theme]){
  S.theme=themes.find(t=>images[t]);
  S.envelopeColor=S.theme==='black'?'#f3f0e9':defaults.envelopeColor;
  for(const part of envelopeParts)S.styles[part].color=S.envelopeColor;
 }
 restart.title='개봉 모션 처음부터 재생';restart.setAttribute('aria-label','개봉 모션 처음부터 재생');restart.onclick=start;
 ready=true;play=true;time=0;sync();start();
 for(const part of Object.keys(defaults.styles))refreshLoadedPart(part);
 if(!raf)raf=requestAnimationFrame(loop);
 if(missing.length)toast('일부 종이를 불러오지 못했어요. 사용 가능한 종이로 시작합니다.');
}
init();
