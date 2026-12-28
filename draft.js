'use strict';
// One browser-local draft. Small editing settings are saved synchronously;
// uploaded files live in IndexedDB instead of the small localStorage quota.
const DraftStore=(()=>{
 const key='dear-you-letter-studio:draft:v1',dbName='dear-you-letter-studio',storeName='assets';
 let dbPromise;
 function open(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   if(!globalThis.indexedDB){reject(Error('이미지 저장소를 사용할 수 없습니다.'));return;}
   const request=indexedDB.open(dbName,1);
   request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(storeName))request.result.createObjectStore(storeName);};
   request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();dbPromise=null;};resolve(db);};
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(Error('이미지 저장소가 차단되어 있습니다.'));
  }).catch(err=>{dbPromise=null;throw err;});
  return dbPromise;
 }
 async function operation(mode,fn){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(storeName,mode),store=tx.objectStore(storeName);let req;
   try{req=fn(store);}catch(err){try{tx.abort();}catch(e){}reject(err);return;}
   tx.oncomplete=()=>resolve(req?.result);
   tx.onabort=tx.onerror=()=>reject(tx.error||req?.error||Error('첨부 파일 저장 실패'));
  });
 }
 const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 return {
  read(){const raw=localStorage.getItem(key);return raw?JSON.parse(raw):null;},
  write(raw){localStorage.setItem(key,raw);},
  async put(blob){const assetId=id();await operation('readwrite',store=>store.put(blob,assetId));return assetId;},
  async get(assetId){return assetId?operation('readonly',store=>store.get(assetId)):null;},
  async remove(assetIds){if(assetIds.length)await operation('readwrite',store=>{for(const assetId of assetIds)store.delete(assetId);});}
 };
})();
