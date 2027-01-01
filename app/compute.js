'use strict';
const Stress=require('./stress.js');
function devices(text){
 const result=[],seen=new Set();let list=false;
 for(const raw of String(text).split(/\r?\n/)){
  const s=raw.trim();if(s==='Available devices:'){list=true;continue;}if(!list)continue;
  const m=/^(\d{1,2})\s*=\s*(.{3,160})$/.exec(s);if(!m){if(result.length)break;continue;}
  const index=Number(m[1]),name=m[2].trim();if(index<16&&!seen.has(index)){seen.add(index);result.push({index,name,software:Stress.software(name)});}
 }
 return result;
}
const initial=expected=>({expected,adapter:null,match:null,scalar:null,vec4:null});
function line(p,l){
 l=String(l).trim();p={...p};
 const device=/^device\s*=\s*(.+)$/i.exec(l);
 if(device){p.adapter=device[1].slice(0,160);p.match=Stress.normalize(p.adapter)===Stress.normalize(p.expected)&&!Stress.software(p.adapter);}
 const score=/^fp32-(scalar|vec4)\s*=\s*([0-9]+(?:\.[0-9]+)?)\s+GFLOPS\s*$/i.exec(l);
 if(score){const val=Number(score[2]);if(Number.isFinite(val)&&val>0&&val<1e9)p[score[1].toLowerCase()]=val;}
 return p;
}
const pass=p=>p?.match===true&&p.scalar>0&&p.vec4>0?{scalar:p.scalar,vec4:p.vec4}:null;
function summary(runs){
 const safe=(Array.isArray(runs)?runs:[]).filter(r=>r.scalar>0&&r.vec4>0&&Number.isFinite(r.scalar)&&Number.isFinite(r.vec4));
 let retention=null;if(safe.length>=4){
  const mean=(arr,k)=>arr.reduce((s,r)=>s+r[k],0)/arr.length;
  const early=safe.slice(0,2),late=safe.slice(-2);
  retention=Math.round(100*Math.min(mean(late,'scalar')/mean(early,'scalar'),mean(late,'vec4')/mean(early,'vec4')));
 }
 return {runs:safe.length,first:safe[0]??null,last:safe.at(-1)??null,retention,warn:retention!==null&&retention<80};
}
module.exports={devices,initial,line,pass,summary};
