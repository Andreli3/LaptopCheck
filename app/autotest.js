'use strict';
const Stress=require('./stress.js'),Assessment=require('./assessment.js'),Battery=require('./battery.js'),{randomBytes}=require('node:crypto'),{setTimeout:sleep}=require('node:timers/promises');
const stages=[['inventory','Комплектующие и системные ошибки'],['smart','Накопители / SMART'],['battery','Здоровье АКБ и циклы'],['display','Дисплеи / EDID'],['power','Источник питания'],['sensors','Температуры и охлаждение'],['ram','RAM · расширенная'],['cpu','CPU · 60 секунд'],['compute','GPU · 60 секунд FP32'],['vram','Видеопамять · 60 секунд']];
const manual=['Экран: битые пиксели, засветы, полосы и яркость','Отсоединение и повторное подключение адаптера, автономность','Клавиатура, тачпад, камера, звук и физические порты','Корпус, петли, документы, сравнение с объявлением','Визуальная WebGL-сцена и длительная стабильность'];
const grade=(kind,detail,data)=>({kind,detail,data});
const active=s=>s?.state==='running'||s?.state==='cancelling';
const isTemp=r=>r?.type==='Temperature'&&Number.isFinite(r.value)&&r.value>0&&r.value<150&&!/ACPI/i.test(r.source||'');
const cpuTemp=r=>isTemp(r)&&/^(?:\/)?(?:cpu|intelcpu|amdcpu)(?:\/|$)/i.test(r.id||'');
const gpuTemp=r=>isTemp(r)&&/^(?:\/)?(?:nvidia|gpu(?:-[a-z]+)?|nvidiagpu|atigpu|intelgpu|amdgpu)(?:\/|$)/i.test(r.id||'');
function safety(s,p,selected=null,during=false){
 const rows=Array.isArray(s?.rows)?s.rows:[];
 const cpu=rows.filter(cpuTemp),gpu=rows.filter(gpuTemp);
 if(cpu.some(r=>r.value>=(during?90:85))||gpu.some(r=>r.value>=(during?85:80))||rows.some(r=>r.type==='Throttle'&&r.value===1))
  return {ok:false,kind:during?'bad':'warn',detail:during?'Достигнут консервативный порог нагрева или термотроттлинг. Нагрузка остановлена.':'Температура слишком высокая для запуска автоматической нагрузки. Дождитесь охлаждения.'};
 if(p?.ac!=='online'||p?.critical===true||p?.percent!=null&&p.percent<20)return {ok:false,kind:'unknown',detail:'Не подтверждено стабильное питание от сети или критически мал заряд. Нагрузка не разрешена.'};
 if(!cpu.length)return {ok:false,kind:'unknown',detail:'Нет достоверного датчика температуры CPU. Нагрузочный тест не разрешён.'};
 if(selected&&!Stress.gpuTemperatures(rows,selected.name,selected.names).length)return {ok:false,kind:'unknown',detail:'Нет достоверной температуры именно выбранного адаптера.'};
 return {ok:true,kind:'info',detail:'Есть доступный контроль CPU и питание от сети'+(selected?'; температура выбранного GPU подтверждена.':'.')};
}
function chooseGPU(rows,scan,expected=''){
 const ids=[...(scan?.gpu||[]).map(x=>x.Name),...(scan?.nvidia?.rows||[]).map(x=>x.name)].filter(Boolean);
 const hardware=(rows||[]).filter(x=>x&&!x.software&&!Stress.software(x.name)&&Number.isInteger(x.index)&&ids.some(n=>Stress.normalize(n)===Stress.normalize(x.name)));
 if(expected.trim()){
  const m=hardware.filter(x=>Assessment.compareHardware({gpu:[{Name:x.name}]},{gpu:expected})[0]?.grade.kind==='ok');
  return m.length===1?m[0]:null;
 }
 if(hardware.length===1)return hardware[0];
 const nvidia=hardware.filter(x=>(scan?.nvidia?.rows||[]).some(n=>Stress.normalize(n.name)===Stress.normalize(x.name)));
 return nvidia.length===1?nvidia[0]:null;
}
const worst=(items,fallback)=>items.find(x=>x?.kind==='bad')||items.find(x=>x?.kind==='warn')||items.find(x=>x?.kind==='unknown')||items.find(x=>x?.kind==='ok')||fallback;
function inventory(d){
 const warnings=[...(d.events||[]).map(Assessment.eventAdvice),...(d.devices||[]).map(Assessment.deviceAdvice)],w=worst(warnings);
 if(w&&['bad','warn'].includes(w.kind))return grade(w.kind,w.detail,d);
 if(d.errors?.general||!d.cpu?.length||!d.gpu?.length||!d.ram?.length||!d.disk?.length)return grade('unknown','Комплектующие или системные сведения прочитаны не полностью.',d);
 if(d.errors?.events||d.errors?.devices)return grade('unknown','Комплектующие получены; часть журнала Windows или устройств недоступна.',d);
 return grade('info','Комплектующие распознаны, проверьте соответствие объявлению. В выбранных событиях нет выявленных предупреждений.',d);
}
function diskGrade(data,scan){
 const w=worst([...(data.rows||[]),...(scan?.storage||[]).map(Assessment.disk)]);
 if(w&&['bad','warn'].includes(w.kind))return grade(w.kind,w.detail,data);
 const count=scan?.disk?.length||scan?.storage?.length||0;
 return count>0&&data.rows?.length>=count&&data.rows.every(x=>x.kind==='ok')&&!data.error?grade('ok','Детальные SMART-данные получены, тревожных признаков в доступных показателях нет.',data):grade('unknown','Детальные SMART-данные доступны не для всех дисков.',data);
}
function batteryGrade(d){
 const r=Battery.batteryRows(d),w=worst(r.map(x=>Assessment.battery(x.health)));
 return grade(w?.kind||'unknown',(w?.detail||'Нет данных ёмкости АКБ.')+(r.length?' Циклы: '+r.map(x=>Battery.cycleLabel(x.cycles)).join(' / ')+'.':''),{battery:d.battery||[],batteryCapacity:d.batteryCapacity||[],batteryReport:d.batteryReport||[],batteryErrors:d.batteryErrors||{},batteryReportError:d.batteryReportError||null});
}
function finishSummary(s){
 const completed=s.steps.filter(x=>x.kind==='ok'||x.kind==='info').length,risks=s.steps.filter(x=>['bad','warn'].includes(x.kind)),missing=s.steps.filter(x=>!['bad','warn','ok','info'].includes(x.kind));
 const kind=risks.some(x=>x.kind==='bad')?'bad':risks.length?'warn':missing.length||s.state==='cancelled'?'unknown':'info';
 return {kind,completed,total:s.steps.length,risks:risks.length,missing:missing.length,title:kind==='bad'?'Обнаружены серьёзные признаки риска':kind==='warn'?'Есть предупреждения':kind==='unknown'?'Часть автоматических проверок не подтверждена':'Автоматические проверки завершены',detail:'Это не заключение о полной исправности. Ручные проверки остаются обязательными для оценки покупки.'};
}
function create(d){
 let current=null,watch=null,lease=0;
 const delay=d.sleep||sleep,now=d.now||Date.now;
 const view=(heartbeat=false)=>{if(heartbeat&&active(current))lease=now();return current?{...current,summary:finishSummary(current)}:null;};
 function cancel(reason='Автотест остановлен пользователем.'){
  if(!active(current))return view();
  if(current.state!=='cancelling'){current.state='cancelling';current.reason=reason;d.stopLoad('stopped');}
  return view();
 }
 function start(expected=''){
  if(active(current))throw Error('Автотест уже выполняется.');
  const s=current={id:randomBytes(12).toString('hex'),state:'running',started:now(),finished:null,current:null,reason:'',steps:stages.map(([id,label])=>({id,label,state:'pending',kind:null,detail:'Ожидает проверки'})),manual:[...manual],selectedGPU:null};
  lease=now();watch=setInterval(()=>{if(current!==s||!active(s))return;if(now()-lease>25000)cancel('Связь с открытым окном потеряна. Нагрузки остановлены.');else if(now()-s.started>8*60*1000)cancel('Достигнут общий лимит времени.');},1000);watch.unref?.();
  (async()=>{
   let inventoryData=null,blocked=null,selected=null,list=null;
   const cancelled=()=>s.state!=='running'||current!==s;
   async function step(id,fn){
    if(cancelled())return;
    const x=s.steps.find(x=>x.id===id);s.current=id;x.state='running';x.detail='Выполняется…';
    let r;try{r=await fn();}catch(e){r=grade('unknown','Проверка недоступна: '+String(e?.message||'ошибка').slice(0,200));}
    if(cancelled()){x.state='cancelled';x.kind='unknown';x.detail=s.reason;return;}
    Object.assign(x,r,{state:r.skip?'skipped':'done'});
   }
   function skip(message){return {...grade('unknown',message),skip:true};}
   async function preflight(gpuSelection,during=false){const [sensors,power]=await Promise.all([d.sensors(),d.power()]);return {sensors,power,check:safety(sensors,power,gpuSelection,during)};}
   async function runLoad(kind,gpuSelection,params){
    if(!d.win)return skip('Аппаратная нагрузка автотеста доступна только на Windows.');
    if(blocked)return skip('Следующие нагрузки не запущены: '+blocked);
    const pre=await preflight(gpuSelection);if(cancelled())return skip(s.reason);
    if(!pre.check.ok){blocked=pre.check.detail;return {...grade(pre.check.kind,pre.check.detail,{sensors:pre.sensors,power:pre.power}),skip:true};}
    let inStage=true,monitor=null,lastSafe=now(),lastPoll=0,unsafe=null,lastSensors=pre.sensors,lastPower=pre.power;
    const readings=new Map();
    function observe(snapshot){for(const x of snapshot?.rows||[]){if(!isTemp(x)&&!(x.type==='Throttle'&&Number.isFinite(x.value)))continue;const key=[x.source,x.id,x.name,x.type].join('|'),old=readings.get(key);readings.set(key,{...x,min:old?Math.min(old.min,x.value):x.value,max:old?Math.max(old.max,x.value):x.value,count:(old?.count||0)+1});}}
    observe(pre.sensors);
    try{
     let result=await d.startLoad(kind,params);
     if(cancelled()){d.stopLoad('stopped');return skip(s.reason);}
     const limit=now()+90000;
     while(['running','finishing'].includes(result?.state)){
      const t=now();
      if(cancelled()){d.stopLoad('stopped');}
      if(!unsafe&&t-lastSafe>20000){unsafe={kind:'unknown',detail:'Контроль температуры или питания потерян; нагрузка остановлена.'};d.stopLoad('unknown');}
      if(!unsafe&&!cancelled()&&!monitor&&t-lastPoll>=4000&&result.state==='running'){
       lastPoll=t;
       monitor=preflight(gpuSelection,true).then(v=>{
        if(!inStage||cancelled()||unsafe)return;
        lastSensors=v.sensors;lastPower=v.power;observe(v.sensors);
        if(!v.check.ok){unsafe=v.check;d.stopLoad(v.check.kind==='bad'?'thermal':'unknown');}
        else lastSafe=now();
       }).catch(()=>{}).finally(()=>{monitor=null;});
      }
      if(t>=limit){unsafe={kind:'unknown',detail:'Превышено время ожидания завершения нагрузочного теста.'};d.stopLoad('unknown');break;}
      await delay(500);result=d.loadStatus();
     }
     if(cancelled())return skip(s.reason);
     if(unsafe){blocked=unsafe.detail;return grade(unsafe.kind,unsafe.detail,{task:result,sensors:lastSensors,power:lastPower,peaks:[...readings.values()]});}
     const g=kind==='compute'?Assessment.compute(result):Assessment.task(result);
     if(result.state!=='complete'||g.kind==='bad'||g.kind==='warn'){blocked=g.detail;}
     return grade(g.kind,g.detail,{task:result,sensors:lastSensors,power:lastPower,peaks:[...readings.values()]});
    }catch(e){blocked='Нагрузочный тест не может безопасно запуститься.';return skip(blocked+' '+String(e.message||'').slice(0,160));}
    finally{inStage=false;}
   }
   try{
    await step('inventory',async()=>{inventoryData=await d.scan();const g=inventory(inventoryData);if(g.kind==='bad')blocked=g.detail;return g;});
    await step('smart',async()=>{const g=diskGrade(await d.smart(),inventoryData);if(g.kind==='bad')blocked??=g.detail;return g;});
    await step('battery',async()=>{const g=batteryGrade(inventoryData||{});if(g.kind==='bad')blocked??=g.detail;return g;});
    await step('display',async()=>{const v=await d.display();return grade(v.panels?.length?'info':'unknown',v.panels?.length?'Активных дисплеев: '+v.panels.length+'. Дефекты матрицы осматриваются вручную.':'Не удалось получить сведения EDID.',v);});
    await step('power',async()=>{const v=await d.power();return grade(v.ac==='unknown'?'unknown':'info',v.ac==='online'?'Питание от сети. Автономность проверяется вручную.':v.ac==='offline'?'Питание от батареи: нагрузки автотеста не запускаются.':'Источник питания неизвестен.',v);});
    await step('sensors',async()=>{const v=await preflight(null);if(!v.check.ok)blocked??=v.check.detail;return grade(v.check.kind,v.check.detail,v.sensors);});
    await step('ram',()=>runLoad('ramDeep',null,new URLSearchParams()));
    await step('cpu',()=>runLoad('cpuDeep',null,new URLSearchParams()));
    await step('compute',async()=>{
     if(!d.win||blocked)return skip(blocked||'Только Windows.');
     list=await d.list();if(cancelled())return skip(s.reason);
     selected=chooseGPU(list.rows,inventoryData,expected);
     if(!selected)return skip('Не найден однозначно подходящий аппаратный адаптер. Выберите его вручную.');
     s.selectedGPU=selected.name;
     const info={name:selected.name,names:list.rows.filter(x=>!x.software).map(x=>x.name)};
     return runLoad('compute',info,new URLSearchParams({adapter:selected.name,index:String(selected.index),seconds:'60'}));
    });
    await step('vram',()=>{
     if(!d.win||blocked||!selected)return skip(blocked||'Не подтверждён адаптер для VRAM.');
     // memtest_vulkan numbers devices independently from vkpeak. Do not
     // guess that index 1 is the chosen GPU on a hybrid/multi-GPU system.
     if(list.rows.length!==1||new Set((inventoryData?.gpu||[]).map(x=>Stress.normalize(x.Name)).filter(Boolean)).size!==1)return skip('Несколько Vulkan-устройств: индекс memtest выбирается вручную, чтобы не нагрузить другую видеокарту.');
     return runLoad('vram',{name:selected.name,names:[selected.name]},new URLSearchParams({adapter:selected.name,index:'1',seconds:'60'}));
    });
   }finally{
    if(current===s){clearInterval(watch);watch=null;
     if(cancelled()){s.state='cancelled';for(const x of s.steps)if(x.state==='pending'||x.state==='running'){x.state='skipped';x.kind='unknown';x.detail=s.reason||'Автотест остановлен.';}}
     else s.state='complete';s.current=null;s.finished=now();}
   }
  })().catch(()=>{if(current===s){clearInterval(watch);watch=null;s.state='cancelled';s.reason='Автотест прервался.';s.finished=now();d.stopLoad('stopped');}});
  return view();
 }
 return {start,cancel,view,isActive:()=>active(current)};
}
module.exports={safety,chooseGPU,create,active,finishSummary};
