'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), {execFile,spawn}=require('node:child_process'), {Worker}=require('node:worker_threads');
const SmartCheck=require('./smart.js'),Stress=require('./stress.js'),Compute=require('./compute.js'),Power=require('./power.js'),DisplayCheck=require('./display.js'),AutoTest=require('./autotest.js');
const token=crypto.randomBytes(24).toString('hex');
const app=__dirname, win=process.platform==='win32';
let task=null, scanPromise=null, lastScan=null, server, closing=false, sensorPromise=null,batteryPromise=null,smartPromise=null,monitorChild=null,computeDevices=[],computeListPromise=null,starting=false,startGeneration=0;
let displayPromise=null;
let powerPromise=null,powerLatest=null,powerTrial=null,powerTimer=null,powerStarting=false,powerGeneration=0;
const assets={'/':'index.html','/style.css':'style.css','/app.js':'app.js','/battery.js':'battery.js','/assessment.js':'assessment.js','/power.js':'power.js','/display.js':'display.js','/input.js':'input.js','/purchase.js':'purchase.js'};
const MIME={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'application/javascript; charset=utf-8'};
function run(file,args,ms=20000,extraEnv={}){return new Promise((resolve,reject)=>execFile(file,args,{timeout:ms,windowsHide:true,maxBuffer:2*1024*1024,encoding:'utf8',env:{...process.env,...extraEnv}},(err,stdout)=>err?reject(err):resolve(stdout.trim().replace(/^\uFEFF/,''))));}
const blank=()=>({computer:[],cpu:[],ram:[],gpu:[],os:[],disk:[],storage:[],battery:[],batteryCapacity:[],batteryReport:[],batteryErrors:{},events:[],devices:[],errors:{}});
function smartQuery(args,timeout=14000){
 const exe=path.join(app,'..','optional','smartmontools','bin','smartctl.exe');
 return new Promise((resolve,reject)=>execFile(exe,args,{timeout,windowsHide:true,maxBuffer:2*1024*1024,encoding:'utf8'},(err,stdout)=>{
  if(err&&(typeof err.code!=='number'||err.killed))return reject(Error('SMART-команда недоступна или превышено время ожидания'));
  try{const data=JSON.parse(stdout);resolve({data,code:err?.code||0});}catch{reject(Error('SMART не вернул данные JSON'));}
 }));
}
async function smart(){
 if(smartPromise)return smartPromise;
 smartPromise=(async()=>{
  if(!win)return {rows:[],error:'SMART-утилита предназначена для Windows.'};
  try{
   const {data,code}=await smartQuery(['--scan-open','--json'],20000),devices=SmartCheck.devices(data);
   if(!devices.length)return {rows:[],error:'SMART-устройства не найдены или недоступны. Возможно, нужны права администратора; не считайте это нормой.'};
   const rows=[];
   for(let i=0;i<devices.length;i+=2){
    const batch=devices.slice(i,i+2);
    rows.push(...await Promise.all(batch.map(async d=>{
     try{const q=await smartQuery(['-x','--json','-d',d.type,d.name]);return {...SmartCheck.parse(q.data,q.code),device:d.name};}
     catch{return {device:d.name,model:d.name,kind:'unknown',detail:'Нет ответа SMART. Возможны ограничения драйвера или прав.'};}
    })));
   }
   return {rows,error:code?'Часть устройств может быть недоступна.':''};
  }catch{return {rows:[],error:'SMART недоступен. Возможны ограничения драйвера или прав Windows.'};}
 })().finally(()=>smartPromise=null);
 return smartPromise;
}
async function nvidia(){
 if(!win)return {error:'Только Windows',rows:[]};
 const exe=[path.join(process.env.SystemRoot||'C:\\Windows','System32','nvidia-smi.exe'),path.join(process.env.ProgramW6432||process.env.ProgramFiles||'C:\\Program Files','NVIDIA Corporation','NVSMI','nvidia-smi.exe')].find(x=>fs.existsSync(x));
 if(!exe)return {error:'nvidia-smi не найден (это не доказательство неисправности)',rows:[]};
 const query=fields=>run(exe,['--query-gpu='+fields,'--format=csv,noheader,nounits'],6000).then(out=>out.split(/\r?\n/).filter(Boolean).map(line=>line.split(',').map(s=>s.trim())));
 try{
  const [base,clocks,reasons]=await Promise.all([query('index,name,memory.total,temperature.gpu,utilization.gpu,driver_version'),query('index,clocks.current.graphics,clocks.current.memory,power.draw').catch(()=>[]),query('index,clocks_throttle_reasons.active').catch(()=>[])]);
  const clockMap=new Map(clocks.map(r=>[r[0],r.slice(1)])),reasonMap=new Map(reasons.map(r=>[r[0],r[1]]));
  return {rows:base.map(([index,name,memory,temp,load,driver])=>{const [gpuClock,memClock,power]=clockMap.get(index)||[];let thermal=null;
   const val=reasonMap.get(index);if(/^0x[0-9a-f]{1,16}$/i.test(val||''))thermal=(BigInt(val)&0x60n)!==0n;
   return {index,name,memory,temp,load,driver,gpuClock,memClock,power,thermal};
  })};
 }catch(e){return{error:'Драйвер не предоставил данные NVIDIA',rows:[]};}
}
async function sensors(){
 if(sensorPromise)return sensorPromise;
 sensorPromise=(async()=>{let rows=[], error=null;const nvRequest=nvidia();
  if(win){try{const script=fs.readFileSync(path.join(app,'sensors.ps1'),'utf8'),exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
   rows=JSON.parse(await run(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],15000));
  }catch(e){error='Часть датчиков недоступна.';}}
  const nv=await nvRequest;for(const [i,n] of nv.rows.entries()){
   const id='nvidia/'+(n.index??i);
   const add=(name,type,val,suffix)=>{if(val!==null&&val!==undefined&&val!==''&&Number.isFinite(Number(val)))rows.push({name:n.name+' '+name,id:id+suffix,type,value:Number(val),source:'NVIDIA SMI'});};
   add('ядро','Temperature',n.temp,'');add('нагрузка','Load',n.load,'/load');add('частота GPU','Clock',n.gpuClock,'/clock');add('частота VRAM','Clock',n.memClock,'/memoryclock');add('мощность','Power',n.power,'/power');
   if(n.thermal!==null&&n.thermal!==undefined)add('термотроттлинг','Throttle',n.thermal?1:0,'/thermal-throttle');
  }
  rows=rows.filter(r=>r&&typeof r.value==='number'&&Number.isFinite(r.value));
  if(task?.state==='running'&&['cpu','cpuDeep','vram','compute'].includes(task.kind)){
   const t=task,gpus=['vram','compute'].includes(t.kind)?Stress.gpuTemperatures(rows,t.native.expected,t.adapterNames):rows.filter(r=>r.type==='Temperature'&&/nvidia|gpu/i.test(r.id)&&r.value>0&&r.value<150);
   if(gpus.length)t.lastGpuReading=Date.now();
   if(rows.some(r=>r.type==='Temperature'&&(/cpu|intelcpu|amdcpu/i.test(r.id)&&r.value>=95||/nvidia|gpu/i.test(r.id)&&r.value>=85)||r.type==='Throttle'&&r.value===1)){
    t.error='Достигнут температурный порог или драйвер подтвердил термотроттлинг';stop('thermal');
   }else if(['vram','compute'].includes(t.kind)&&Date.now()-t.lastGpuReading>20000){t.error='Показания температуры GPU потеряны';stop('unknown');}
  }
  return {rows,error,timestamp:new Date().toISOString()};
 })().finally(()=>sensorPromise=null);return sensorPromise;
}

const winSystem=(...names)=>path.join(process.env.SystemRoot||'C:\\Windows','System32',...names);
async function psJSON(filename,timeout,env={}){
 const script=fs.readFileSync(path.join(app,filename),'utf8');
 return JSON.parse(await run(winSystem('WindowsPowerShell','v1.0','powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],timeout,env));
}
async function batteryPowerCfg(){
 let dir,outcome;
 try{
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'LaptopCheck-battery-'));
  const file=path.join(dir,'battery.xml');
  await run(winSystem('powercfg.exe'),['/batteryreport','/xml','/output',file],16000);
  if(!fs.existsSync(file)||fs.statSync(file).size>32*1024*1024)throw Error('Отчёт недоступен или слишком большой');
  const data=await psJSON('battery-xml.ps1',10000,{LAPTOPCHECK_BATTERY_REPORT:file});
  if(!Array.isArray(data))throw Error('Неожиданный формат отчёта');
  outcome={batteryReport:data,batteryReportError:null};
 }catch(e){outcome={batteryReport:[],batteryReportError:'Штатный отчёт Windows недоступен: возможно, нужны права владельца или аккумулятор не поддерживает отчёт.'};}
 finally{if(dir)try{fs.rmSync(dir,{recursive:true,force:true});}catch{outcome.batteryReportError=(outcome.batteryReportError||'')+' Не удалось удалить временный отчёт; проверьте папку %TEMP%/LaptopCheck-battery-*. ';}}
 return outcome;
}
async function readBattery(){
 if(batteryPromise)return batteryPromise;
 batteryPromise=(async()=>{
  if(!win)return {battery:[],batteryCapacity:[],batteryReport:[],batteryErrors:{status:'Только Windows'},batteryReportError:'Только Windows'};
  const [wmi,report]=await Promise.all([
   psJSON('battery-wmi.ps1',25000).catch(()=>({battery:[],batteryCapacity:[],batteryErrors:{status:'WMI недоступен'}})),
   batteryPowerCfg()
  ]);
  return {...wmi,...report};
 })().finally(()=>batteryPromise=null);
 return batteryPromise;
}

async function scan(){
 if(scanPromise)return scanPromise;
 scanPromise=(async()=>{
  let result=blank();const battery=readBattery();
  if(win){try{let script=fs.readFileSync(path.join(app,'collect.ps1'),'utf8');const encoded=Buffer.from(script,'utf16le').toString('base64');const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
   const raw=await run(exe,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],45000); result={...result,...JSON.parse(raw)};
  }catch(e){result.errors.general='Не удалось получить сведения Windows: '+e.message.slice(0,250);}}
  else {result.errors.general='Тестовый запуск Linux: аппаратная диагностика предназначена для Windows.'; result.computer=[{Manufacturer:'Тестовая среда',Model:os.platform(),TotalPhysicalMemory:os.totalmem()}];result.cpu=[{Name:os.cpus()[0]?.model,NumberOfLogicalProcessors:os.cpus().length}];}
  Object.assign(result,await battery);result.nvidia=await nvidia();result.timestamp=new Date().toISOString();lastScan=result;return result;
 })().finally(()=>scanPromise=null);return scanPromise;
}
async function readDisplay(){
 if(displayPromise)return displayPromise;
 displayPromise=(async()=>{
  if(!win)return DisplayCheck.normalize({errors:['Аппаратные сведения о дисплее доступны только в Windows.']});
  try{return DisplayCheck.normalize(await psJSON('display-snapshot.ps1',32000));}
  catch{return DisplayCheck.normalize({errors:['Сведения о дисплее не получены. Возможны ограничения драйвера или WMI.']});}
 })().finally(()=>displayPromise=null);
 return displayPromise;
}
async function readPower(force=false){
 if(powerPromise)return powerPromise;
 if(!force&&powerLatest&&Date.now()-powerLatest.at<1500)return powerLatest;
 powerPromise=(async()=>{
  if(!win)return Power.normalize({errors:['Аппаратные данные питания предназначены для Windows.']});
  try{return Power.normalize(await psJSON('power-snapshot.ps1',12000));}
  catch{return Power.normalize({errors:['Датчики питания недоступны.']});}
 })().then(sample=>powerLatest=sample).finally(()=>powerPromise=null);
 return powerPromise;
}
async function powerView(){
 const sample=Power.active(powerTrial)&&powerLatest?powerLatest:await readPower();
 return {sample,trial:powerTrial,starting:powerStarting};
}
function stopPower(){
 powerGeneration++;clearInterval(powerTimer);powerTimer=null;
 powerTrial=Power.stop(powerTrial);
}
async function startPower(seconds){
 if(!win)throw Error('Проверка аккумулятора в реальном времени предназначена для Windows.');
 if(closing||starting||powerStarting||Power.active(powerTrial)||['running','finishing'].includes(task?.state))throw Error('Сначала завершите текущую нагрузку или проверку АКБ.');
 const generation=++powerGeneration;powerStarting=true;
 try{
  const s=await readPower(true);if(closing||generation!==powerGeneration)throw Error('Проверка отменена.');
  powerTrial=Power.begin(s,seconds,Date.now());
  let ticking=false;
  powerTimer=setInterval(async()=>{
   if(ticking||!Power.active(powerTrial)||generation!==powerGeneration)return;
   ticking=true;
   try{
    const next=await readPower(true);
    if(generation!==powerGeneration||!Power.active(powerTrial))return;
    powerTrial=Power.step(powerTrial,next,next.at);
    if(!Power.active(powerTrial)){clearInterval(powerTimer);powerTimer=null;}
   }catch{
    if(generation===powerGeneration){powerTrial=Power.stop(powerTrial);clearInterval(powerTimer);powerTimer=null;}
   }finally{ticking=false;}
  },5000);
  return {sample:s,trial:powerTrial,starting:false};
 }finally{powerStarting=false;}
}
function status(){return task?{kind:task.kind,state:task.state,elapsed:Math.min(task.duration,Math.round((Date.now()-task.start)/1000)),duration:task.duration,workers:task.workers.length,results:task.results.slice(),error:task.error,bytes:task.bytes??null,native:task.native??null}: {state:'idle'};}
function stop(reason='stopped'){
 startGeneration++;if(!task||task.state!=='running')return;
 const t=task;
 if(t.kind==='compute'){
  t.state='finishing';t.stopReason=reason;clearTimeout(t.timeout);clearTimeout(t.nextRun);clearInterval(t.thermal);clearInterval(t.watchdog);
  if(t.child){try{t.child.kill();}catch{};}else finishCompute(t);
  return;
 }
 if(t.child){
  t.state='finishing';t.stopReason=reason;clearTimeout(t.timeout);clearInterval(t.thermal);clearInterval(t.watchdog);
  try{t.child.kill();}catch{};return;
 }
 t.state=reason;clearTimeout(t.timeout);clearInterval(t.thermal);for(const w of t.workers)w.terminate().catch(()=>{});
}
function finishNative(t,code){
 if(t.done)return;t.done=true;clearTimeout(t.timeout);clearInterval(t.thermal);clearInterval(t.watchdog);
 const reason=t.stopReason;
 if(t.native.errors||typeof code==='number'&&(code&0xe0)===0x40&&(code&2)!==0){t.state='error';t.error='Vulkan сообщил ошибку сравнения памяти.';}
 else if(reason==='thermal'||reason==='unknown'||reason==='stopped')t.state=reason;
 else if(reason==='deadline'){const r=Stress.vramOutcome(t.native);t.state=r.state;t.error=r.error;}
 else {t.state='unknown';t.error='Нативный тест завершился раньше срока. Возможны ограничения драйвера/Vulkan.';}
 if(t.state==='complete')t.results=[{ok:true,adapter:t.native.adapter,iterations:t.native.iteration,passes:t.native.passes}];
 try{fs.rmSync(t.tempDir,{recursive:true,force:true});}catch{t.error=(t.error||'')+' Временный журнал остался в %TEMP%/LaptopCheck-vram-*.';}
}
function startNative(adapter,index,duration,adapterNames){
 const exe=path.join(app,'..','optional','memtest_vulkan','memtest_vulkan-v0.5.0.exe');
 const tempDir=fs.mkdtempSync(path.join(os.tmpdir(),'LaptopCheck-vram-'));
 const bytes=512*Stress.MiB;
 const t=task={kind:'vram',state:'running',start:Date.now(),duration,workers:[],results:[],error:null,bytes,native:Stress.vramInitial(adapter),adapterNames,tempDir,lastGpuReading:Date.now()};
 const env={...process.env};for(const k of Object.keys(env))if(/^VK_|^MEMTEST_VULKAN_/i.test(k))delete env[k];
 try{t.child=spawn(exe,[String(index),String(bytes)],{cwd:tempDir,env,windowsHide:true,stdio:['ignore','pipe','pipe']});}
 catch(e){finishNative(t,null);return status();}
 const onLine=line=>{
  t.native=Stress.vramLine(t.native,line);
  if(task!==t||t.state!=='running')return;
  if(t.native.errors){t.error='Обнаружена ошибка сравнения видеопамяти';stop('error');}
  else if(t.native.match===false||t.native.runtime){t.error=t.native.match===false?'Фактический адаптер не совпадает с выбранным.':'Vulkan сообщил ошибку запуска.';stop('unknown');}
 };
 for(const stream of [t.child.stdout,t.child.stderr]){let pending='';stream.setEncoding('utf8');stream.on('data',chunk=>{
  const parts=(pending+chunk).split(/\r?\n/);pending=parts.pop().slice(-2000);for(const part of parts)onLine(part);
 });stream.on('end',()=>{if(pending)onLine(pending);});}
 t.closed=new Promise(resolve=>{
  t.child.on('error',()=>{t.native.runtime=true;});
  t.child.once('close',code=>{finishNative(t,code);resolve();});
 });
 t.timeout=setTimeout(()=>{if(task===t)stop('deadline');},duration*1000);
 t.thermal=setInterval(()=>sensors().catch(()=>{}),4000);
 t.watchdog=setInterval(()=>{if(task===t&&t.state==='running'&&Date.now()-t.lastGpuReading>20000){t.error='Показания температуры GPU потеряны';stop('unknown');}},1000);
 return status();
}
const peakExe=()=>path.join(app,'..','optional','vkpeak','vkpeak.exe');
const nativeEnv=()=>{const env={...process.env};for(const k of Object.keys(env))if(/^VK_|^MEMTEST_VULKAN_/i.test(k))delete env[k];return env;};
async function listComputeDevices(){
 if(computeListPromise)return computeListPromise;
 computeListPromise=(async()=>{
  if(!win)return {rows:[],error:'Нативный GPU-бенчмарк предназначен для Windows.'};
  if(starting||['running','finishing'].includes(task?.state))return {rows:[],error:'Сначала завершите нагрузку.'};
  // Invalid index -1 deliberately invokes vkpeak device enumeration without running a benchmark.
  const rows=await new Promise(resolve=>execFile(peakExe(),['-1'],{timeout:12000,windowsHide:true,maxBuffer:256*1024,encoding:'utf8',env:nativeEnv()},(err,out,stderr)=>{
   resolve(err?.killed||err&&typeof err.code!=='number'?[]:Compute.devices(out+'\n'+stderr));
  }));
  computeDevices=rows;return {rows,error:rows.length?'':'Vulkan не предоставил список устройств; проверьте драйвер.'};
 })().finally(()=>computeListPromise=null);return computeListPromise;
}
function finishCompute(t){
 if(t.done)return;t.done=true;clearTimeout(t.timeout);clearTimeout(t.nextRun);clearInterval(t.thermal);clearInterval(t.watchdog);
 const reason=t.stopReason||'unknown';t.native.summary=Compute.summary(t.runs);
 if(reason==='deadline'&&t.runs.length){t.state='complete';t.results=[{ok:true,...t.native.summary,adapter:t.native.adapter}];}
 else{t.state=reason==='deadline'?'unknown':reason;if(!t.error&&t.state==='unknown')t.error='Нативный тест не дал завершённых FP32-проходов.';}
 try{fs.rmSync(t.tempDir,{recursive:true,force:true});}catch{t.error=(t.error||'')+' Временная папка осталась в %TEMP%/LaptopCheck-gpu-*.';}
 t.resolveClosed?.();
}
function startCompute(adapter,index,duration,adapterNames){
 const t=task={kind:'compute',state:'running',start:Date.now(),duration,workers:[],results:[],error:null,native:{...Compute.initial(adapter),summary:Compute.summary([])},adapterNames,runs:[],lastGpuReading:Date.now(),tempDir:fs.mkdtempSync(path.join(os.tmpdir(),'LaptopCheck-gpu-')),child:null};
 t.closed=new Promise(resolve=>{t.resolveClosed=resolve;});
 const deadline=t.start+duration*1000;
 function execute(){
  if(task!==t||t.state!=='running')return;
  if(Date.now()>=deadline){t.stopReason='deadline';finishCompute(t);return;}
  let pass=Compute.initial(adapter),child;
  try{child=spawn(peakExe(),[String(index),'fp32-scalar,fp32-vec4'],{cwd:t.tempDir,env:nativeEnv(),windowsHide:true,stdio:['ignore','pipe','pipe']});t.child=child;}
  catch(e){t.error='Не удалось запустить Vulkan-бенчмарк.';t.stopReason='unknown';finishCompute(t);return;}
  const onLine=l=>{
   pass=Compute.line(pass,l);t.native={...pass,summary:Compute.summary(t.runs)};
   if(pass.match===false&&t.state==='running'){t.error='Фактический адаптер не совпадает с выбранным. Нагрузка остановлена.';stop('unknown');}
  };
  for(const stream of [child.stdout,child.stderr]){let pending='';stream.setEncoding('utf8');stream.on('data',chunk=>{
   const parts=(pending+chunk).split(/\r?\n/);pending=parts.pop().slice(-2000);for(const l of parts)onLine(l);
  });stream.on('end',()=>{if(pending)onLine(pending);});}
  child.once('error',()=>{t.error='Vulkan-бенчмарк не запускается. Проверьте драйвер.';t.stopReason='unknown';});
  child.once('close',code=>{
   t.child=null;
   if(t.stopReason){finishCompute(t);return;}
   const score=code===0?Compute.pass(pass):null;
   if(!score){t.error='Драйвер/бенчмарк не вернул оба результата FP32. Это не доказательство неисправности.';t.stopReason='unknown';finishCompute(t);return;}
   t.runs.push(score);t.native={...pass,summary:Compute.summary(t.runs)};
   // A conservative cap, including startup overhead, on repeated passes.
   if(t.runs.length>=60||Date.now()>=deadline){t.stopReason='deadline';finishCompute(t);return;}
   t.nextRun=setTimeout(execute,100);
  });
 }
 t.timeout=setTimeout(()=>{if(task===t)stop('deadline');},duration*1000);
 t.thermal=setInterval(()=>sensors().catch(()=>{}),4000);
 t.watchdog=setInterval(()=>{if(task===t&&t.state==='running'&&Date.now()-t.lastGpuReading>20000){t.error='Показания температуры выбранного GPU потеряны';stop('unknown');}},1000);
 execute();return status();
}
async function start(kind,params){
 if(closing||starting||computeListPromise||powerStarting||Power.active(powerTrial)||['running','finishing'].includes(task?.state))throw Error('Сначала завершите текущую проверку.');
 if(kind==='compute'){
  if(!win)throw Error('Нативный GPU-бенчмарк доступен только на Windows.');
  const index=Number(params.get('index')),duration=Number(params.get('seconds')||60),adapter=params.get('adapter')??'';
  const selected=computeDevices.find(d=>d.index===index&&d.name===adapter&&!d.software);
  if(!selected||![60,120].includes(duration))throw Error('Сначала получите список Vulkan-устройств и выберите нужный аппаратный адаптер.');
  const names=computeDevices.filter(x=>!x.software).map(x=>x.name),gen=++startGeneration;starting=true;
  try{
   const measured=await sensors();if(closing||gen!==startGeneration)throw Error('Проверка отменена.');
   if(!Stress.gpuTemperatures(measured.rows,adapter,names).some(r=>r.value<80))throw Error('Нужны свежие показания температуры именно выбранного GPU ниже 80°C.');
   if(measured.rows.some(r=>r.type==='Temperature'&&(/cpu/i.test(r.id)&&r.value>=95||/gpu|nvidia/i.test(r.id)&&r.value>=80)||r.type==='Throttle'&&r.value===1))throw Error('Сначала дождитесь охлаждения устройства.');
   return startCompute(adapter,index,duration,names);
  }finally{starting=false;}
 }
 if(kind==='vram'){
  if(!win)throw Error('Нативный VRAM-тест доступен только на Windows.');
  const adapter=params.get('adapter')||'',index=Number(params.get('index')||1),duration=Number(params.get('seconds')||60);
  const names=[...(lastScan?.gpu||[]).map(x=>x.Name),...(lastScan?.nvidia?.rows||[]).map(x=>x.name)].filter(Boolean);
  if(!names.includes(adapter)||Stress.software(adapter)||!Number.isInteger(index)||index<1||index>8||![60,300].includes(duration))throw Error('Сначала выполните диагностику и выберите реальный видеоадаптер.');
  const gen=++startGeneration;starting=true;
  try{
   const measured=await sensors();if(closing||gen!==startGeneration)throw Error('Проверка отменена.');
   if(!Stress.gpuTemperatures(measured.rows,adapter,names).some(r=>r.value<80))throw Error('Нужна доступная температура именно выбранного GPU ниже 80°C. Включите монитор температур.');
   if(measured.rows.some(r=>r.type==='Temperature'&&(/cpu/i.test(r.id)&&r.value>=95||/nvidia|gpu/i.test(r.id)&&r.value>=80)||r.type==='Throttle'&&r.value===1))throw Error('Сначала дождитесь охлаждения устройства.');
   return startNative(adapter,index,duration,names);
  }finally{starting=false;}
 }
 const cpu=kind==='cpu'||kind==='cpuDeep',duration=kind==='cpuDeep'?60:kind==='cpu'?20:kind==='ramDeep'?45:10,count=cpu?Math.max(1,Math.min(4,Math.floor(os.availableParallelism()/2))):1;
 const bytes=cpu?null:Stress.ramBytes(os.freemem(),kind==='ramDeep');if(!cpu&&!bytes)throw Error('Мало свободной RAM. Закройте лишние приложения, тест не запущен.');
 const t=task={kind,state:'running',start:Date.now(),duration,workers:[],results:[],error:null,bytes};
 for(let i=0;i<count;i++){
  const w=new Worker(path.join(app,'worker.js'),{workerData:{kind,duration,bytes}});t.workers.push(w);
  w.on('message',message=>{if(task!==t||t.state!=='running')return;t.results.push(message);if(message.ok===false){t.error=message.error;stop('error');}else if(t.results.length===count){clearTimeout(t.timeout);clearInterval(t.thermal);t.state='complete';}});
  w.on('error',e=>{if(task===t&&t.state==='running'){t.error=e.message;stop('error');}});
  w.on('exit',code=>{if(task===t&&t.state==='running'&&code!==0){t.error='Проверка прервалась';stop('error');}});
 }
 if(cpu){sensors().catch(()=>{});t.thermal=setInterval(()=>sensors().catch(()=>{}),4000);}
 t.timeout=setTimeout(()=>{if(task===t)stop('timeout');},(duration+3)*1000);
 return status();
}
function launchMonitor(){
 if(!win)return Promise.reject(Error('Дополнительный монитор предназначен для Windows.'));
 if(monitorChild&&!monitorChild.killed&&monitorChild.exitCode===null)return Promise.resolve({ok:true,message:'Дополнительный монитор уже запущен. Переключитесь в его окно.'});
 const exe=path.join(app,'..','optional','LibreHardwareMonitor','LibreHardwareMonitor.exe');
 return new Promise((resolve,reject)=>{
  const child=spawn(exe,[],{cwd:path.dirname(exe),windowsHide:false,detached:true,stdio:'ignore'});
  child.once('exit',()=>{if(monitorChild===child)monitorChild=null;});
  child.once('error',()=>reject(Error('Монитор не удалось открыть. Попробуйте TEMPERATURES.cmd; при запросе прав спросите владельца.')));
  child.once('spawn',()=>{monitorChild=child;child.unref();resolve({ok:true,message:'Окно монитора запущено. Данные появятся, если доступна публикация WMI. Закройте монитор после проверки.'});});
 });
}
const auto=AutoTest.create({win,scan,smart,display:readDisplay,power:()=>readPower(true),sensors,list:listComputeDevices,startLoad:start,loadStatus:status,stopLoad:stop});
function startAuto(expected){
 if(closing||starting||computeListPromise||powerStarting||Power.active(powerTrial)||['running','finishing'].includes(task?.state)||auto.isActive())throw Error('Сначала завершите текущую нагрузку или проверку АКБ.');
 return auto.start(typeof expected==='string'?expected.slice(0,100):'');
}
function json(res,value,code=200){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
function shutdown(){if(closing)return;closing=true;auto.cancel('Приложение закрывается.');stop();stopPower();server.close();if(scanPromise||sensorPromise||displayPromise||batteryPromise||smartPromise||computeListPromise||powerPromise||task?.closed)Promise.allSettled([scanPromise,sensorPromise,displayPromise,batteryPromise,smartPromise,computeListPromise,powerPromise,task?.closed].filter(Boolean)).then(()=>process.exit(0));else setTimeout(()=>process.exit(0),450).unref();}
server=http.createServer(async(req,res)=>{
 const host='127.0.0.1:'+server.address().port, origin='http://'+host;
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin){return json(res,{error:'Локальный доступ'},403);}
 let u;try{u=new URL(req.url,origin);}catch{return json(res,{error:'Запрос'},400);}
 if(['/api/auto','/api/auto/start','/api/auto/stop'].includes(u.pathname)||u.pathname==='/api/scan'||u.pathname==='/api/smart'||u.pathname==='/api/monitor'||u.pathname==='/api/gpuDevices'||u.pathname==='/api/battery'||u.pathname==='/api/display'||u.pathname==='/api/power'||u.pathname==='/api/power/start'||u.pathname==='/api/power/stop'||u.pathname==='/api/nvidia'||u.pathname==='/api/sensors'||u.pathname==='/api/status'||u.pathname==='/api/start'||u.pathname==='/api/stop'||u.pathname==='/api/exit'){
  if(req.headers['x-check-token']!==token)return json(res,{error:'Откройте программу через START.cmd.'},403);
  const post=['/api/auto/start','/api/auto/stop','/api/scan','/api/smart','/api/monitor','/api/gpuDevices','/api/battery','/api/power/start','/api/power/stop','/api/start','/api/stop','/api/exit'].includes(u.pathname);if(req.method!==(post?'POST':'GET'))return json(res,{error:'Метод'},405);
  try{
   if(u.pathname==='/api/auto')return json(res,{run:auto.view(true)});
   if(u.pathname==='/api/auto/start'){if(u.searchParams.get('confirm')!=='1')return json(res,{error:'Подтвердите автоматическую диагностику.'},400);return json(res,{run:startAuto(u.searchParams.get('gpu'))});}
   if(u.pathname==='/api/auto/stop')return json(res,{run:auto.cancel()});
   if(auto.isActive()&&['/api/start','/api/power/start','/api/scan','/api/smart','/api/battery','/api/gpuDevices','/api/display','/api/monitor'].includes(u.pathname))return json(res,{error:'Автотест выполняется; дождитесь завершения или остановите его.'},409);
   if(u.pathname==='/api/scan')return json(res,await scan());
   if(u.pathname==='/api/gpuDevices')return json(res,await listComputeDevices());
   if(u.pathname==='/api/monitor')return json(res,await launchMonitor());
   if(u.pathname==='/api/smart')return json(res,await smart());
   if(u.pathname==='/api/display')return json(res,await readDisplay());
   if(u.pathname==='/api/power')return json(res,await powerView());
   if(u.pathname==='/api/power/start')return json(res,await startPower(Number(u.searchParams.get('seconds')||120)));
   if(u.pathname==='/api/power/stop'){stopPower();return json(res,await powerView());}
   if(u.pathname==='/api/battery')return json(res,await readBattery());
   if(u.pathname==='/api/nvidia')return json(res,await nvidia());
   if(u.pathname==='/api/sensors')return json(res,await sensors());
   if(u.pathname==='/api/status')return json(res,status());
   if(u.pathname==='/api/start'){const kind=u.searchParams.get('kind');if(!['cpu','ram','cpuDeep','ramDeep','vram','compute'].includes(kind))return json(res,{error:'Неизвестный тест'},400);return json(res,await start(kind,u.searchParams));}
   if(u.pathname==='/api/stop'){if(auto.isActive())auto.cancel();else stop();return json(res,status());}
   if(u.pathname==='/api/exit'){json(res,{ok:true});return shutdown();}
  }catch(e){return json(res,{error:e.message},500);}
 }
 const file=assets[u.pathname];if(!file||req.method!=='GET')return json(res,{error:'Не найдено'},404);
 res.setHeader('Content-Type',MIME[file.split('.').pop()]);return res.end(fs.readFileSync(path.join(app,file)));
});
server.listen(0,'127.0.0.1',()=>{const url='http://127.0.0.1:'+server.address().port+'/#'+token;console.log('LaptopCheck: '+url);if(win&&!process.argv.includes('--no-browser'))execFile(path.join(process.env.SystemRoot||'C:\\Windows','System32','rundll32.exe'),['url.dll,FileProtocolHandler',url],{windowsHide:true},()=>{});});
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
