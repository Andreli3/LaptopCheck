'use strict';
const MiB=1048576;
function ramBytes(free,deep=false){
 if(!Number.isFinite(free)||free<512*MiB+64*MiB)return 0;
 const budget=Math.floor(Math.min(free/8,free-512*MiB,deep?512*MiB:64*MiB)/MiB)*MiB;
 return budget>=64*MiB?budget:0;
}
const normalize=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const software=s=>/llvmpipe|swiftshader|basicrender|basicdisplay|software|warp/i.test(normalize(s));
const vramInitial=expected=>({expected,adapter:null,match:null,passes:0,iteration:0,errors:0,runtime:false});
function vramLine(p,line){
 line=String(line).trim().slice(0,500);if(!line)return p;
 p={...p};
 const selected=/^Standard 5-minute test of (.+)$/i.exec(line);
 if(selected){p.adapter=selected[1].slice(0,200);const n=normalize(p.expected);p.match=n.length>=5&&!software(p.adapter)&&normalize(p.adapter).includes(n);}
 if(/^Error found\.|memory\/gpu ERRORS FOUND|Standard 5-minute test fail - ERRORS FOUND/i.test(line))p.errors++;
 if(/^Runtime error:|early exit during init|failed due to runtime error|First test passed, but THEN runtime error/i.test(line))p.runtime=true;
 const pass=/^\s*(\d+) iteration\. Passed\s+[\d.]+ seconds\s+written:\s*([\d.]+)GB.*checked:\s*([\d.]+)GB/i.exec(line);
 if(pass&&Number(pass[2])>0&&Number(pass[3])>0&&Number(pass[1])>p.iteration){p.passes++;p.iteration=Number(pass[1]);}
 return p;
}
function vramOutcome(p){
 if(p.errors>0)return {state:'error',error:'Vulkan сообщил ошибки чтения/сравнения видеопамяти.'};
 if(p.match!==true||p.runtime||p.passes<2)return {state:'unknown',error:p.match===false?'Выбран другой или программный адаптер.':p.runtime?'Vulkan или драйвер не завершил проверку.':'Недостаточно подтверждённых проходов VRAM.'};
 return {state:'complete',error:null};
}
function gpuTemperatures(rows,adapter,names=[]){
 const expected=normalize(adapter),valid=(rows||[]).filter(r=>r.type==='Temperature'&&/nvidia|gpu/i.test(r.id)&&r.value>0&&r.value<150);
 if(!expected||software(adapter))return [];
 const named=valid.filter(r=>normalize(r.name).includes(expected));
 if(named.length)return named;
 const vendor=s=>/nvidia|geforce|quadro/i.test(s)?'nvidia':/amd|radeon|ati/i.test(s)?'amd':/intel|arc/i.test(s)?'intel':null;
 const v=vendor(adapter);if(!v)return [];
 const same=[...new Set(names.filter(n=>vendor(n)===v).map(normalize))];
 if(same.length!==1||same[0]!==expected)return [];
 const match=v==='amd'?/gpu-(?:amd|ati)|amdgpu|atigpu/i:v==='nvidia'?/gpu-nvidia|nvidiagpu/i:/gpu-intel|intelgpu/i;
 return valid.filter(r=>match.test(r.id));
}
module.exports={MiB,ramBytes,vramInitial,vramLine,vramOutcome,normalize,software,gpuTemperatures};
