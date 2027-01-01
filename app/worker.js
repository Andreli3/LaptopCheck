'use strict';
const {workerData,parentPort}=require('node:worker_threads');
try{
 if(workerData.kind==='ram'||workerData.kind==='ramDeep'){
  const bytes=workerData.bytes,buf=Buffer.allocUnsafe(bytes),deep=workerData.kind==='ramDeep';
  // Test only memory allocated by this process, never physical addresses or other applications.
  const patterns=[0x00,0x55,0xaa,0xff];
  for(const pattern of patterns){
   buf.fill(pattern);for(let i=0;i<bytes;i++){if(buf[i]!==pattern)throw Error('Ошибка сравнения блока на '+i);}
  }
  if(deep){
   const words=new Uint32Array(buf.buffer,buf.byteOffset,bytes/4);
   for(const mask of [0,0xffffffff]){
    for(let i=0;i<words.length;i++)words[i]=(Math.imul(i,0x9e3779b1)^mask)>>>0;
    for(let i=0;i<words.length;i++)if(words[i]!==((Math.imul(i,0x9e3779b1)^mask)>>>0))throw Error('Адресный шаблон: ошибка блока '+i);
   }
  }
  parentPort.postMessage({ok:true,bytes,patterns:deep?6:4});
 }else{
  const until=Date.now()+workerData.duration*1000;let count=0,x=0.1234;
  do{for(let i=0;i<20000;i++){x=Math.sin(x+i)*Math.cos(x+0.001);count++;}}while(Date.now()<until);
  if(!Number.isFinite(x)||count<=0)throw Error('Некорректный результат вычисления');
  parentPort.postMessage({ok:true,iterations:count});
 }
}catch(e){parentPort.postMessage({ok:false,error:e.message});}
