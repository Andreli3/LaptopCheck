const {test}=require('node:test'),a=require('node:assert/strict'),S=require('../app/stress.js');
const MiB=1024*1024;
test('RAM: bounded by actual free memory, no pressure if too low',()=>{a.equal(S.ramBytes(8*1024*MiB,false),64*MiB);a.equal(S.ramBytes(8*1024*MiB,true),512*MiB);a.equal(S.ramBytes(1024*MiB,true),128*MiB);a.equal(S.ramBytes(300*MiB,true),0);a.equal(S.ramBytes(300*MiB,false),0);});
test('native VRAM must report matched physical adapter and passes; no optimistic timeout',()=>{
 let p=S.vramInitial('NVIDIA GeForce RTX 3050 Laptop GPU');
 p=S.vramLine(p,'Standard 5-minute test of 1: Bus=0x01:00 DevId=0x2582   4GB NVIDIA GeForce RTX 3050 Laptop GPU');
 p=S.vramLine(p,'      2 iteration. Passed  1.8037 seconds  written:    0.2GB   0.6GB/sec        checked:    0.5GB   0.4GB/sec');
 a.equal(p.match,true);a.equal(p.passes,1);a.equal(S.vramOutcome(p).state,'unknown');
 p=S.vramLine(p,'     22 iteration. Passed 30.6776 seconds  written:    4.2GB   0.6GB/sec        checked:    8.5GB   0.4GB/sec');
 a.equal(S.vramOutcome(p).state,'complete');
 p=S.vramLine(p,'Error found. Mode NEXT_RE_READ, total errors 0xA out of 0x30');a.equal(S.vramOutcome(p).state,'error');
});
test('wrong adapter and software renderer must not pass',()=>{
 let p=S.vramLine(S.vramInitial('NVIDIA GeForce RTX 3050 Laptop GPU'),'Standard 5-minute test of 2: Bus=0x00:00 DevId=0x1111  32GB Intel UHD Graphics');a.equal(p.match,false);a.equal(S.vramOutcome(p).state,'unknown');
 p=S.vramLine(S.vramInitial('NVIDIA'),'Standard 5-minute test of 1:  4GB llvmpipe NVIDIA');a.equal(p.match,false);
});
test('runtime failures are not memory errors',()=>{let p=S.vramLine(S.vramInitial('RTX 3050'),'Runtime error: Vulkan loader cannot start');a.equal(p.runtime,true);a.equal(S.vramOutcome(p).state,'unknown');});

test('VRAM monitoring only the chosen adapter, not unrelated integrated GPU',()=>{
 const rows=[{name:'Intel UHD',id:'/gpu-intel/0/temperature',type:'Temperature',value:55},{name:'NVIDIA GeForce RTX 3050 Laptop GPU ядро',id:'nvidia/0',type:'Temperature',value:66}];
 a.equal(S.gpuTemperatures(rows,'NVIDIA GeForce RTX 3050 Laptop GPU',['Intel UHD','NVIDIA GeForce RTX 3050 Laptop GPU']).length,1);
 a.equal(S.gpuTemperatures(rows.slice(0,1),'NVIDIA GeForce RTX 3050 Laptop GPU',['Intel UHD','NVIDIA GeForce RTX 3050 Laptop GPU']).length,0);
 a.equal(S.gpuTemperatures([{name:'GPU Core',id:'/gpu-nvidia/0/temperature',type:'Temperature',value:60}],'NVIDIA GeForce RTX 3050 Laptop GPU',['NVIDIA GeForce RTX 3050 Laptop GPU']).length,1);
});
