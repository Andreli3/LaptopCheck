'use strict';
const SmartCheck=(()=>{
 const number=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
 const devices=d=>{
  const seen=new Set();return (Array.isArray(d?.devices)?d.devices:[]).filter(x=>typeof x.name==='string'&&/^\/dev\/(?:pd\d+|sd[a-z]+|nvme\d+(?:n\d+)?|csmi\d+,\d+)$/i.test(x.name)&&/^(?:ata|scsi|nvme|sat(?:,12|,16)?|auto)$/i.test(x.type||'auto')&&!seen.has(x.name)&&seen.add(x.name)).slice(0,8).map(x=>({name:x.name,type:x.type||'auto'}));
 };
 function parse(d={},exit=0){
  const n=d.nvme_smart_health_information_log||{}, attrs=Array.isArray(d.ata_smart_attributes?.table)?d.ata_smart_attributes.table:[], attr=i=>number(attrs.find(x=>x.id===i)?.raw?.value);
  const bytes=v=>number(v)!==null&&Number.isSafeInteger(v*512000)?v*512000:null;
  const r={model:String(d.model_name||d.product||d.device?.name||'Накопитель').slice(0,160),protocol:d.device?.protocol||null,passed:typeof d.smart_status?.passed==='boolean'?d.smart_status.passed:null,
   wear:number(n.percentage_used),critical:number(n.critical_warning),spare:number(n.available_spare),spareThreshold:number(n.available_spare_threshold),mediaErrors:number(n.media_errors),
   hours:number(n.power_on_hours)??number(d.power_on_time?.hours),powerCycles:number(n.power_cycles)??number(d.power_cycle_count),temperature:number(n.temperature)??number(d.temperature?.current),
   writtenBytes:bytes(n.data_units_written),readBytes:bytes(n.data_units_read),unsafeShutdowns:number(n.unsafe_shutdowns),
   realloc:attr(5),pending:attr(197),uncorrectable:attr(198),crcErrors:attr(199),exitStatus:exit};
  const flag=(kind,detail)=>Object.assign(r,{kind,detail});
  if(r.passed===false||((exit&8)!==0)||r.critical>0||r.mediaErrors>0||r.pending>0||r.uncorrectable>0||r.wear>=100||(r.spare!==null&&r.spareThreshold!==null&&r.spare<r.spareThreshold))return flag('bad','Контроллер сообщил критический признак, ошибки данных или исчерпание ресурса. Требуется отдельная проверка перед покупкой.');
  if(r.realloc>0||r.crcErrors>0||r.wear>=80||(exit&0xf0)!==0)return flag('warn','Есть износ, переназначенные сектора, ошибки интерфейса или записи в журнале SMART. Причину нужно проверить.');
  if((exit&7)!==0||r.passed!==true)return flag('unknown','Диагностика недоступна или часть команд SMART не выполнена.');
  if(r.protocol==='NVMe'&&r.critical===0&&r.mediaErrors===0&&r.wear!==null&&r.spare!==null&&r.spareThreshold!==null)return flag('ok','Доступные NVMe SMART-показатели без критических предупреждений. Это не гарантия исправности.');
  if(r.protocol==='ATA'&&r.pending===0&&r.uncorrectable===0&&r.realloc===0)return flag('ok','SMART прошёл; доступные счётчики проблемных секторов нулевые. Износ SSD может быть неизвестен.');
  return flag('unknown','SMART в норме по общему флагу, но детальных показателей недостаточно.');
 }
 return {parse,devices};
})();
if(typeof module!=='undefined')module.exports=SmartCheck;
