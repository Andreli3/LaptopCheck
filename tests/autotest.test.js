const {test}=require('node:test'),a=require('node:assert/strict'),A=require('../app/autotest.js');
const cpu=t=>({type:'Temperature',id:'/intelcpu/0',name:'CPU Package',value:t,source:'LibreHardwareMonitor'});
const gpu=t=>({type:'Temperature',id:'nvidia/0',name:'NVIDIA GeForce RTX 3050 Laptop GPU ядро',value:t,source:'NVIDIA SMI'});
const power={ac:'online',percent:80,critical:false};
test('thermal and AC safety requires real CPU sensor, selected GPU temperature when applicable, excludes ACPI',()=>{
 a.equal(A.safety({rows:[cpu(60),gpu(55)]},power).ok,true);
 a.equal(A.safety({rows:[{...cpu(60),source:'ACPI'}]},power).ok,false);
 a.equal(A.safety({rows:[cpu(60)]},{ac:'offline'}).ok,false);
 a.equal(A.safety({rows:[cpu(86),gpu(55)]},power).ok,false);
 a.equal(A.safety({rows:[cpu(60),gpu(81)]},power).ok,false);
 a.equal(A.safety({rows:[cpu(60),gpu(55)]},power,{name:'AMD Radeon RX 6600',names:['AMD Radeon RX 6600']} ).ok,false);
 a.equal(A.safety({rows:[cpu(60),gpu(55)]},power,{name:'NVIDIA GeForce RTX 3050 Laptop GPU',names:['NVIDIA GeForce RTX 3050 Laptop GPU']}).ok,true);
 a.equal(A.safety({rows:[cpu(90)]},power,null,true).kind,'bad');
});
test('adapter selection uniquely matches known hardware; ambiguous or software never auto-tested',()=>{
 const scan={gpu:[{Name:'Intel UHD'},{Name:'NVIDIA GeForce RTX 3050 Laptop GPU'}],nvidia:{rows:[{name:'NVIDIA GeForce RTX 3050 Laptop GPU'}]}};
 const ds=[{index:0,name:'Intel UHD',software:false},{index:1,name:'NVIDIA GeForce RTX 3050 Laptop GPU',software:false}];
 a.equal(A.chooseGPU(ds,scan,'').name,ds[1].name);
 a.equal(A.chooseGPU(ds,scan,'RTX 3050').name,ds[1].name);
 a.equal(A.chooseGPU(ds,scan,'RTX 3060'),null);
 a.equal(A.chooseGPU(ds,{gpu:scan.gpu},''),null);
 a.equal(A.chooseGPU([{index:0,name:'Software',software:true}],scan,''),null);
 a.equal(A.chooseGPU([ds[1],{...ds[1],index:2}],scan,''),null);
});
const wait=ms=>new Promise(r=>setTimeout(r,ms)),until=async fn=>{for(let i=0;i<1000;i++){if(fn())return;await wait(2)}throw Error('timeout');};
function deps(overrides={}){let t={state:'idle'},order=[];return {order,win:true,scan:async()=>({cpu:[{Name:'CPU'}],gpu:[{Name:'NVIDIA GeForce RTX 3050 Laptop GPU'}],ram:[{Capacity:16}],disk:[{Size:512}],storage:[],nvidia:{rows:[{name:'NVIDIA GeForce RTX 3050 Laptop GPU'}]},computer:[{Model:'Laptop'}],battery:[],batteryCapacity:[],batteryReport:[],errors:{}}),smart:async()=>({rows:[{kind:'ok'}],error:''}),display:async()=>({panels:[],errors:[]}),power:async()=>power,sensors:async()=>({rows:[cpu(65),gpu(60)]}),list:async()=>({rows:[{index:0,name:'NVIDIA GeForce RTX 3050 Laptop GPU',software:false}]}),startLoad:async(kind)=>{order.push(kind);t={kind,state:'complete',results:[{ok:true}],native:{adapter:'NVIDIA GeForce RTX 3050 Laptop GPU',summary:{runs:2}}};return t;},loadStatus:()=>t,stopLoad:()=>{t={...t,state:'stopped'};},sleep:()=>wait(1),...overrides};}
test('controller runs sequentially and records actual results, manual work remains explicit',async()=>{
 const d=deps(),c=A.create(d);const first=c.start('RTX 3050');a.equal(first.state,'running');await until(()=>c.view().state==='complete');const r=c.view();a.deepEqual(d.order,['ramDeep','cpuDeep','compute','vram']);a.ok(r.steps.some(x=>x.id==='cpu'&&x.kind==='ok'));a.ok(r.manual.length>=3);a.notEqual(r.decision,'safe_to_buy');
});
test('Linux, missing temp, or lost AC never starts load; cancellation prevents later stages',async()=>{
 const d=deps({win:false}),c=A.create(d);c.start('');await until(()=>c.view().state==='complete');a.deepEqual(d.order,[]);
 const d2=deps({sensors:async()=>({rows:[]})}),c2=A.create(d2);c2.start('');await until(()=>c2.view().state==='complete');a.deepEqual(d2.order,[]);
 let release;const d3=deps({scan:()=>new Promise(r=>release=r)}),c3=A.create(d3);c3.start('');await until(()=>release);c3.cancel();release({});await until(()=>c3.view().state==='cancelled');a.deepEqual(d3.order,[]);
});
test('a failed component load blocks subsequent load',async()=>{
 const d=deps({startLoad:async kind=>{d.order.push(kind);return {kind,state:'error',error:'failure'};},loadStatus:()=>({state:'error',error:'failure'})}),c=A.create(d);c.start('');await until(()=>c.view().state==='complete');a.deepEqual(d.order,['ramDeep']);a.ok(c.view().steps.some(x=>x.kind==='bad'));a.equal(c.view().steps.find(x=>x.id==='cpu').kind,'unknown');
});

test('temperature exceeds limit during load: stops running task and does not launch later stages',async()=>{
 let polls=0,st={state:'idle'},stops=[];
 const d=deps({sensors:async()=>({rows:[cpu(++polls>=3?96:62),gpu(55)]}),startLoad:async kind=>{d.order.push(kind);st={kind,state:'running',results:[]};return st;},loadStatus:()=>st,stopLoad:reason=>{stops.push(reason);st={...st,state:reason};}});
 const c=A.create(d);c.start('RTX 3050');await until(()=>c.view().state==='complete');a.deepEqual(d.order,['ramDeep']);a.ok(stops.includes('thermal'));a.equal(c.view().steps.find(x=>x.id==='ram').kind,'bad');
});
test('user stop during pending load fences subsequent tasks',async()=>{
 let st={state:'idle'};
 const d=deps({startLoad:async kind=>{d.order.push(kind);st={kind,state:'running',results:[]};return st;},loadStatus:()=>st,stopLoad:reason=>{st={...st,state:reason};}});
 const c=A.create(d);c.start('');await until(()=>d.order.length===1);c.cancel();await until(()=>c.view().state==='cancelled');a.deepEqual(d.order,['ramDeep']);a.ok(c.view().steps.find(x=>x.id==='cpu').state==='skipped');
});
