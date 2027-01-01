'use strict';
const Power=(()=>{
 const active=t=>['waiting_unplug','observing','waiting_reconnect'].includes(t?.state);
 const integer=(v,min,max)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;
 const boolean=v=>typeof v==='boolean'?v:null;
 const normalize=(raw={},at=Date.now())=>{
  let ac=({Online:'online',Offline:'offline'})[raw.powerLine]||'unknown',present=boolean(raw.present);
  const status=['Charging','Discharging','Idle','NotPresent'].includes(raw.status)?raw.status:null;
  if(status==='NotPresent')present=present===true?null:false;else if(status&&present===false)present=null;else if(present===null&&status)present=true;
  const full=integer(raw.full,1,10000000),remaining=integer(raw.remaining,0,10000000),design=integer(raw.design,1,10000000);
  const systemPercent=integer(raw.windowsPercent,0,100);
  const ratio=full!==null&&remaining!==null&&remaining<=full?Math.round(remaining/full*100):null;
  const percent=present===false?null:systemPercent??ratio;
  const rate=present===false?null:integer(raw.rate,-1000000,1000000);
  return {at,ac,present,percent,percentSource:percent===null?null:systemPercent!==null?'Windows':'WinRT',critical:boolean(raw.critical),charging:boolean(raw.charging),status,rate,remaining:present===false?null:remaining,full:present===false?null:full,design:present===false?null:design,
   estimatedSeconds:present!==false&&ac==='offline'?integer(raw.estimatedSeconds,0,172800):null,
   voltages:(present===false?[]:Array.isArray(raw.voltages)?raw.voltages:[]).map(v=>integer(v,1,100000)).filter(v=>v!==null).slice(0,8),
   errors:Array.isArray(raw.errors)?raw.errors.filter(x=>typeof x==='string').slice(0,4):[]};
 };
 const median=nums=>{if(!nums.length)return null;const arr=nums.slice().sort((a,b)=>a-b),mid=Math.floor(arr.length/2);return arr.length%2?arr[mid]:(arr[mid-1]+arr[mid])/2;};
 function summary(samples){
  if(!samples.length)return {observedSeconds:0,drop:null,medianWatts:null,hoursAtRate:null,sampleCount:0};
  const first=samples[0],last=samples.at(-1),secs=Math.floor((last.at-first.at)/1000),rates=samples.filter(s=>s.rate!==null&&s.rate<0).map(s=>-s.rate);
  const med=rates.length>=3?median(rates):null;
  const stable=med!==null&&med>0&&Math.max(...rates)<=2.5*Math.min(...rates);
  return {observedSeconds:secs,drop:first.percent!==null&&last.percent!==null?first.percent-last.percent:null,from:first.percent,to:last.percent,
   medianWatts:med===null?null:Math.round(med/100)/10,hoursAtRate:stable&&secs>=30&&last.remaining!==null&&last.remaining>0?Math.round(last.remaining/med*10)/10:null,
   sampleCount:samples.length,rateSampleCount:rates.length};
 }
 function begin(s,duration,now=Date.now()){
  if(![120,300].includes(duration))throw Error('Выберите 2 или 5 минут.');
  if(s?.ac!=='online'||s.present!==true||s.percent===null||s.percent<35||s.critical===true)throw Error('Нужны подключённое питание, подтверждённая батарея и заряд не ниже 35%.');
  return {state:'waiting_unplug',grade:'unknown',reason:'Отключите зарядное устройство вручную. Не запускайте нагрузку.',duration,started:now,offStart:null,reconnectStart:null,lastAt:now,baseline:s,latest:s,samples:[],summary:summary([])};
 }
 const finish=(t,state,grade,reason)=>({...t,state,grade,reason,summary:summary(t.samples)});
 function step(t,s,now=Date.now()){
  if(!active(t))return t;
  const n={...t,latest:s,lastAt:now};
  if(!s||s.present===false||s.ac==='unknown'||s.percent===null){
   if(t.state==='waiting_unplug'&&now-t.started<=60000)return {...n,reason:'Нет свежих данных питания. Проверьте драйвер, не отключайте зарядку.'};
   return finish(n,'incomplete','unknown','Показания питания потеряны. Подключите зарядку. Результат неполный.');
  }
  if(s.critical===true||s.percent<=20)return finish(n,'warning','warn','Достигнут низкий заряд или критический флаг. Немедленно подключите зарядку; не разряжайте батарею дальше.');
  if(t.state==='waiting_unplug'){
   if(now-t.started>60000)return finish(n,'incomplete','unknown','Не зарегистрировали отключение зарядки за минуту.');
   if(s.ac==='offline')return {...n,state:'observing',offStart:now,samples:[s],summary:summary([s]),reason:'Ноутбук работает от АКБ. Оставьте его в покое и наблюдайте заряд.'};
   return n;
  }
  if(t.state==='observing'){
   if(now-t.lastAt>20000)return finish(n,'incomplete','unknown','Был большой перерыв в измерениях. Непрерывная работа не подтверждена.');
   if(s.ac!=='offline')return finish(n,'incomplete','unknown','Питание вернулось раньше окончания проверки.');
   n.samples=t.samples.concat(s).slice(0,80);n.summary=summary(n.samples);
   if(now-t.offStart>=t.duration*1000&&n.summary.observedSeconds>=t.duration&&n.summary.sampleCount>=Math.max(3,Math.floor(t.duration/20)+1))
    return {...n,state:'waiting_reconnect',reconnectStart:now,reason:'Наблюдение завершено. Подключите зарядку для проверки возврата питания.'};
   return n;
  }
  if(now-t.reconnectStart>60000)return finish(n,'incomplete','unknown','Работа от АКБ наблюдалась, но возврат питания не подтверждён.');
  if(s.ac==='online'){
   const d=n.summary.drop;
   if(d!==null&&(d>=10||d<-3))return finish(n,'complete','warn','Заметное изменение показания заряда за короткое время. Проверьте автономность и калибровку повторно.');
   if(s.rate!==null&&s.rate<-1000&&s.status==='Discharging')return finish(n,'complete','warn','Сеть обнаружена, но контроллер всё ещё сообщает разряд. Проверьте зарядное устройство и режим питания.');
   return finish(n,'complete','ok','Переход на батарею и обратно на питание подтверждён. Это короткая проверка переключения, не измерение полной автономности.');
  }
  return n;
 }
 function stop(t){return active(t)?finish(t,'incomplete','unknown','Проверка остановлена пользователем. Подключите зарядку.'):t;}
 return {normalize,begin,step,stop,active,summary};
})();
if(typeof module!=='undefined')module.exports=Power;
