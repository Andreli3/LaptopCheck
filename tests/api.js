'use strict';
const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),path=require('node:path');
(async()=>{
 const child=spawn(process.execPath,[path.join(__dirname,'../app/server.js'),'--no-browser'],{stdio:['ignore','pipe','inherit']});
 try{
  const url=await new Promise((resolve,reject)=>{let buf='';child.stdout.on('data',d=>{buf+=d;const m=buf.match(/http:\/\/127\.0\.0\.1:\d+\/#[a-f0-9]+/);if(m)resolve(m[0]);});child.on('error',reject);setTimeout(()=>reject(Error('server not started')),5000).unref();});
  const u=new URL(url),base=u.origin,headers={'X-Check-Token':u.hash.slice(1)};
  const get=async(p,method='GET')=>{const r=await fetch(base+p,{method,headers});assert.equal(r.status,200);return r.json();};
  assert.equal((await fetch(base+'/api/status')).status,403);
  assert.equal((await fetch(base+'/api/status',{headers:{...headers,Origin:'https://example.com'}})).status,403);
  assert.equal((await fetch(base+'/api/start?kind=garbage',{method:'POST',headers})).status,400);
  assert.equal((await fetch(base+'/api/scan',{headers})).status,405);
  assert.equal((await get('/api/status')).state,'idle');
  const html=await (await fetch(base)).text();assert(html.includes('LaptopCheck'));assert(html.includes('TEMPERATURES.cmd'));assert(html.includes('guideShowResult'));assert((await(await fetch(base+'/purchase.js')).text()).includes('evaluate'));assert(html.includes('portRows'));assert(html.includes('keyiso'));assert((await (await fetch(base+'/input.js')).text()).includes('keyboardReview'));
  const d=await get('/api/scan','POST');assert(d.computer.length);assert.equal(d.errors?.general?.includes('Linux'),process.platform!=='win32');
  assert.equal((await fetch(base+'/api/battery',{headers})).status,405);
  assert.equal((await fetch(base+'/api/battery',{method:'POST'})).status,403);
  const battery=await get('/api/battery','POST');assert(Array.isArray(battery.batteryReport));assert(Array.isArray(d.batteryCapacity));
  assert.equal((await fetch(base+'/api/smart',{headers})).status,405);assert.equal((await fetch(base+'/api/smart',{method:'POST'})).status,403);const smart=await get('/api/smart','POST');assert(Array.isArray(smart.rows));
  assert.equal((await fetch(base+'/api/power')).status,403);
  assert.equal((await fetch(base+'/api/power/start',{headers})).status,405);
  assert.equal((await fetch(base+'/api/display')).status,403);
  assert.equal((await fetch(base+'/api/display',{method:'POST',headers})).status,405);
  assert.equal((await fetch(base+'/api/display',{headers:{...headers,Origin:'https://example.com'}})).status,403);
  const display=await get('/api/display');assert(Array.isArray(display.panels));assert(Array.isArray(display.controllers));if(process.platform!=='win32'){assert.equal(display.panels.length,0);assert.match(display.errors[0],/Windows/);}
  const power=await get('/api/power');assert(power.sample);assert.equal(power.trial,null);
  if(process.platform!=='win32'){assert.equal(power.sample.ac,'unknown');assert.equal(power.sample.percent,null);const t=await fetch(base+'/api/power/start?seconds=120',{method:'POST',headers});assert.equal(t.status,500);assert.match((await t.json()).error,/Windows/);}
  assert.equal((await fetch(base+'/api/auto')).status,403);
  assert.equal((await fetch(base+'/api/auto/start',{headers})).status,405);
  assert.equal((await fetch(base+'/api/auto/start',{method:'POST',headers})).status,400);
  assert.equal((await fetch(base+'/api/auto/start?confirm=1',{method:'POST'})).status,403);
  if(process.platform!=='win32'){
   const initiated=await get('/api/auto/start?confirm=1','POST');assert(initiated.run);
   let run;for(let i=0;i<80;i++){run=(await get('/api/auto')).run;if(run?.state==='complete')break;await new Promise(r=>setTimeout(r,25));}
   assert.equal(run.state,'complete');assert.equal(run.steps.length,10);assert(run.steps.filter(x=>['ram','cpu','compute','vram'].includes(x.id)).every(x=>x.state==='skipped'));assert(run.manual.length>=4);
   assert.equal((await get('/api/auto/stop','POST')).run.state,'complete');
  }
  await get('/api/power/stop','POST');
  const sensors=await get('/api/sensors');assert(Array.isArray(sensors.rows));
  const wait=async(kind,state)=>{for(let i=0;i<170;i++){let d=await get('/api/status');if(d.kind===kind&&d.state===state)return d;if(d.state==='error')throw Error(d.error);await new Promise(r=>setTimeout(r,500));}throw Error('timeout '+kind+' '+state);};
  await get('/api/start?kind=ram','POST');const ram=await wait('ram','complete');assert.equal(ram.results[0].bytes,64*1024*1024);assert.equal(ram.results[0].patterns,4);
  await get('/api/start?kind=ramDeep','POST');const deeper=await wait('ramDeep','complete');assert(deeper.results[0].bytes>=64*1024*1024&&deeper.results[0].bytes<=512*1024*1024);assert.equal(deeper.results[0].patterns,6);
  if(process.platform!=='win32'){const native=await fetch(base+'/api/start?kind=vram&adapter=x&index=1&seconds=60',{method:'POST',headers});assert.equal(native.status,500);assert.match((await native.json()).error,/Windows/);
   assert.equal((await fetch(base+'/api/gpuDevices',{headers})).status,405);assert.equal((await fetch(base+'/api/gpuDevices',{method:'POST'})).status,403);
   const peakList=await get('/api/gpuDevices','POST');assert.deepEqual(peakList.rows,[]);assert.match(peakList.error,/Windows/);
   const compute=await fetch(base+'/api/start?kind=compute&adapter=RTX&index=0&seconds=60',{method:'POST',headers});assert.equal(compute.status,500);assert.match((await compute.json()).error,/Windows/);assert.equal((await fetch(base+'/api/monitor',{method:'POST',headers})).status,500);}
  await get('/api/start?kind=cpuDeep','POST');const ext=await wait('cpuDeep','running');assert.equal(ext.duration,60);await get('/api/stop','POST');assert.equal((await get('/api/status')).state,'stopped');
  await get('/api/start?kind=cpu','POST'); const st=await wait('cpu','running');assert(st.workers<=4);assert.equal((await fetch(base+'/api/start?kind=ram',{method:'POST',headers})).status,500);
  await get('/api/stop','POST');assert.equal((await get('/api/status')).state,'stopped');
  await get('/api/start?kind=cpu','POST');const cpu=await wait('cpu','complete');assert(cpu.results.every(x=>x.ok&&x.iterations>0));assert.equal(cpu.results.length,cpu.workers);
  await get('/api/start?kind=cpuDeep','POST');const deepCpu=await wait('cpuDeep','complete');assert.equal(deepCpu.duration,60);assert(deepCpu.results.every(x=>x.ok&&x.iterations>0));
  await get('/api/exit','POST');
  console.log('PASS integration: power API, extended RAM, native Windows fallback, 60s CPU completion/stop, SMART, authorization, origin, methods, actual components/fallback, sensors, 64MiB RAM, CPU stop, concurrency, 20s CPU completion, exit');
 }finally{child.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
