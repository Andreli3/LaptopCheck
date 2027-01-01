'use strict';
const BatteryCheck=(()=>{
 const clean=(value,min=1)=>{if(value===null||value===undefined||typeof value==='boolean'||String(value).trim()==='')return null;const n=Number(value);return Number.isSafeInteger(n)&&n>=min&&n<4294967295?n:null;};
 function normalize(row,source){
  const design=clean(row.DesignCapacity),full=clean(row.FullChargeCapacity);
  const health=design!==null&&full!==null?Math.round(full/design*100):null;
  const cycles=clean(row.Cycles,0);
  return {name:row.Name||null,manufacturer:row.Manufacturer||null,design,full,health,wear:health===null?null:Math.max(0,100-health),cycles,source};
 }
 function batteryRows(d){
  const w=(d.batteryCapacity||[]).map(x=>normalize(x,'WMI'));
  const p=(d.batteryReport||[]).map(x=>normalize(x,'Отчёт Windows'));
  // Only a single installed battery is safe to merge without revealing stable IDs.
  // Never combine capacity values from different packs.
  if(p.length===1&&w.length===1&&(d.battery||[]).length<=1){
   const a=p[0],b=w[0];
   const sameDesign=a.design===null||b.design===null||a.design===b.design;
   if(sameDesign){
    const pair=a.design!==null&&a.full!==null?a:(b.design!==null&&b.full!==null?b:a);
    const cycle=a.cycles>0?a.cycles:b.cycles>0?b.cycles:(a.cycles??b.cycles);
    return [normalize({Name:a.name||b.name,Manufacturer:a.manufacturer,DesignCapacity:pair.design,FullChargeCapacity:pair.full,Cycles:cycle},'Отчёт Windows + WMI')];
   }
  }
  if(p.length)return p.concat(w.length&&p.some(x=>x.design===null||x.full===null||x.cycles===null||x.cycles===0)?w:[]);
  return w;
 }
 function status(code){
  return ({1:'Разряжается',2:'От сети',3:'Полностью заряжена',4:'Низкий заряд',5:'Критически низкий заряд',6:'Заряжается',7:'Заряжается · высокий заряд',8:'Заряжается · низкий заряд',9:'Заряжается · критический заряд',11:'Частично заряжена'})[Number(code)]||'Не определён';
 }
 function cycleLabel(cycles){return cycles===null?'Не предоставлено':cycles===0?'0 / счётчик может не поддерживаться':String(cycles);}
 function grade(health){
  if(health===null)return{kind:'unknown',text:'Нет данных'};
  if(health<60)return{kind:'bad',text:'Сильный износ'};
  if(health<80)return{kind:'unknown',text:'Заметный износ'};
  return{kind:'ok',text:'Ёмкость близка к исходной'};
 }
 return {clean,normalize,batteryRows,status,cycleLabel,grade};
})();
if(typeof module!=='undefined')module.exports=BatteryCheck;
