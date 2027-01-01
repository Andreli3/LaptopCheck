'use strict';
const Assessment=(()=>{
 const labels={ok:'Норма по показателю',warn:'Внимание',bad:'Проблема',unknown:'Не проверено',info:'Справочно'};
 const result=(kind,detail)=>({kind,label:labels[kind],detail});
 function num(v){if(v===null||v===undefined||typeof v==='boolean'||String(v).trim()==='')return null;const n=Number(v);return Number.isFinite(n)&&n>=0&&n<4294967295?n:null;}
 function battery(v){const n=num(v);if(n===null)return result('unknown','Контроллер не предоставил ёмкость. Проверьте автономность вручную.');if(n>100)return result('warn','Ёмкость выше номинальной: возможна погрешность калибровки.');if(n<60)return result('bad','Сильный износ. Заложите замену АКБ в стоимость.');if(n<80)return result('warn','Заметный износ. Проверьте время работы без зарядки.');return result('ok','Не менее 80% проектной ёмкости. Это ориентир, не гарантия автономности.');}
 function cycles(v){const n=num(v);return n===null||n===0?result('unknown','Ноль или отсутствие значения не подтверждает новую батарею.'):result('info','Число эквивалентных полных циклов. Единого допустимого предела нет; сравните с ресурсом модели и ёмкостью.');}
 function disk(d={}){
  const h=String(d.HealthStatus||'').toLowerCase(),wear=num(d.Wear),read=num(d.ReadErrorsUncorrected),write=num(d.WriteErrorsUncorrected), op=String(d.OperationalStatus||'');
  if(h==='unhealthy'||/lost communication|non-recoverable|predictive failure|failed/i.test(op))return result('bad','Windows сообщает неисправность или потерю связи. Проверьте диск отдельно.');
  if(read>0||write>0)return result('bad','Есть неисправленные ошибки чтения/записи. Нужна проверка накопителя перед покупкой.');
  if(wear>=100)return result('bad','Сообщённый ресурс записи исчерпан. Это не прогноз момента отказа.');
  if(h==='warning'||/degraded|stressed/i.test(op)||wear>=80)return result('warn','Есть предупреждение Windows или высокий износ. Проверьте полный SMART.');
  if(h!=='healthy'||read===null||write===null||wear===null||d.CounterError)return result('unknown','Часть показателей отсутствует. Статус Windows не заменяет полный SMART.');
  return result('ok','Windows сообщает Healthy, износ ниже 80%, неисправленных ошибок нет в доступных счётчиках. Не гарантия исправности.');
 }
 function temperature(r){const n=num(r?.value);if(n===null||n===0||n>150||r?.type!=='Temperature')return result('unknown','Нет достоверного измерения температуры.');
  const id=String(r.id||''),source=String(r.source||'');let warn,bad,name;
  if(/ACPI/i.test(source))return result('unknown','Термозона ACPI не идентифицирована как конкретный компонент.');
  if(/^(?:\/)?(?:nvidia|gpu(?:-[a-z]+)?|nvidiagpu|atigpu|intelgpu|amdgpu)(?:\/|$)/i.test(id)){warn=80;bad=85;name='GPU';}
  else if(/^(?:\/)?(?:cpu|intelcpu|amdcpu)(?:\/|$)/i.test(id)){warn=85;bad=95;name='CPU';}
  else if(source==='Storage'||/^(?:\/)?(?:disk|hdd|ssd|nvme|sata)(?:\/|$)/i.test(id)){warn=60;bad=70;name='накопитель';}
  else return result('info','Измерение доступно; допустимая температура зависит от компонента.');
  if(n>=bad)return result('bad',name+': достигнут консервативный порог проверки '+bad+'°C. Остановите нагрузку и проверьте охлаждение.');
  if(n>=warn)return result('warn',name+': высокая температура. Сравните с пределом производителя и нагрузкой.');
  return result('ok',name+': ниже ориентировочного порога '+warn+'°C в момент измерения. Не подтверждает стабильность.');
 }
 function task(t){if(!t||t.state==='running'||['stopped','timeout','idle'].includes(t.state))return result('unknown','Тест не завершён, результат не подтверждён.');
  if(t.state==='thermal')return result('bad','Тест остановлен по температурному порогу. Проверьте систему охлаждения.');
  if(t.state==='error')return result('bad',t.error||'Проверка сообщила ошибку; необходима повторная диагностика.');
  if(t.state==='unknown'&&t.error)return result('unknown',t.error);
  if(t.state==='complete'&&t.results?.length&&t.results.every(x=>x.ok===true))return result('ok',t.kind==='vram'?'Подтверждён выбранный адаптер и несколько проходов Vulkan без сообщений об ошибках. Проверена часть памяти.':'Проверка завершилась без обнаруженной ошибки. Это не полноценный тест стабильности.');
  return result('unknown','Нет подтверждённых результатов.');
 }
 const identified=v=>v?result('info','Компонент распознан. Это не проверка исправности; сверьте объявление и выполните тест.'):result('unknown','Windows не предоставила сведения.');
 function purchaseAdvice(items){
  const rank={bad:3,warn:2,unknown:1};
  const priorities=items.filter(([,g])=>rank[g.kind]).sort((a,b)=>rank[b[1].kind]-rank[a[1].kind]);
  const count=kind=>items.filter(([,g])=>g.kind===kind).length;
  const stats={bad:count('bad'),warn:count('warn'),unknown:count('unknown'),ok:count('ok'),info:count('info')};
  if(stats.bad)return {kind:'bad',title:'Не спешите с покупкой',detail:'Есть тревожные признаки. Разберитесь с причинами до оплаты; возможны расходы на ремонт.',priorities,stats};
  if(stats.warn)return {kind:'warn',title:'Есть что перепроверить',detail:'Уточните состояние этих компонентов и учитывайте возможные расходы в цене.',priorities,stats};
  if(stats.unknown)return {kind:'unknown',title:'Проверка ещё не полная',detail:'Отсутствующие показания не означают исправность. Пройдите оставшиеся шаги.',priorities,stats};
  return {kind:'info',title:'В выполненных тестах нет тревожных признаков',detail:'Это не гарантия исправности. Проверьте комплектность, документы, гарантию и реальную работу под нагрузкой.',priorities,stats};
 }
 function compute(t){
  if(!t||t.state!=='complete')return task(t);
  const x=t.native?.summary;
  if(!x||!x.runs)return result('unknown','Нет завершённых FP32-проходов.');
  if(x.warn)return result('warn','Последние два прохода сохранили '+x.retention+'% производительности первых двух. Снижение может быть связано с нагревом, питанием или фоновой нагрузкой; перепроверьте.');
  return result('info','Результаты FP32 получены на выбранном адаптере. Это измерение скорости, не проверка правильности вычислений или гарантия стабильности.');
 }
 function modelMatches(actual,expected,gpu=false){
  const words=String(expected).slice(0,100).toLowerCase().match(/[a-z]+|[0-9]+/g);if(!words?.length)return false;
  const pattern=new RegExp('(?:^|[^a-z0-9])'+words.join('[\\s_.-]*')+'(?=$|[^a-z0-9])','i'),str=String(actual).toLowerCase(),m=pattern.exec(str);
  if(!m)return false;
  if(gpu&&!words.some(w=>['ti','super','xt'].includes(w))&&/^\s*[- ]*(?:ti|super|xt)\b/i.test(str.slice(m.index+m[0].length)))return false;
  return true;
 }
 function compareHardware(d,ex={}){
  const out=[],str=x=>String(x??'').trim();
  const add=(name,expected,actual,kind)=>out.push({name,expected,actual,grade:result(kind,'Ожидается: '+expected+'; фактически: '+(actual||'нет данных')+(kind==='bad'?'. Сверьте объявление и комплектацию.':kind==='unknown'?'. Не считайте совпадением до уточнения.':'. Совпадает по указанному параметру.'))});
  const names=(rows,key)=>[...new Set((rows||[]).map(x=>x[key]).filter(Boolean))];
  for(const [name,expected,actual,gpu] of [['CPU',str(ex.cpu),names(d.cpu,'Name'),false],['GPU',str(ex.gpu),[...new Set(names(d.gpu,'Name').concat(names(d.nvidia?.rows,'name')))],true]]){
   if(expected)add(name,expected,actual.join(' / '),!actual.length?'unknown':actual.some(x=>modelMatches(x,expected,gpu))?'ok':'bad');
  }
  if(str(ex.ram)){
   const ram=(d.ram||[]).reduce((n,x)=>n+(Number(x.Capacity)||0),0)||d.computer?.[0]?.TotalPhysicalMemory||0,target=Number(ex.ram);
   add('RAM',str(ex.ram)+' ГБ',ram?(ram/1073741824).toFixed(1)+' ГиБ':'',!ram||!Number.isFinite(target)||target<=0?'unknown':Math.abs(ram/1073741824-target)<=.7?'ok':'bad');
  }
  const kind=['SSD','HDD','NVMe'].includes(ex.diskKind)?ex.diskKind:'',size=str(ex.disk);
  if(size||kind){
   const target=Number(size),storage=d.storage?.length?d.storage:d.disk||[];
   const ds=storage.map(x=>({size:Number(x.Size)/1e9,kind:d.storage?.length?['SSD','HDD'].includes(x.MediaType)?x.MediaType:null:null,bus:d.storage?.length&&x.BusType&&x.BusType!=='Unknown'?String(x.BusType):null}));
   const expected=[size?size+' ГБ':'',kind].filter(Boolean).join(' '),actual=ds.map(x=>[Number.isFinite(x.size)&&x.size>0?x.size.toFixed(0)+' ГБ':'',x.kind||'',x.bus||''].filter(Boolean).join(' ')).filter(Boolean).join(' / ');
   const status=ds.map(x=>{
    if(size){if(!Number.isFinite(target)||target<=0||!Number.isFinite(x.size)||x.size<=0)return 'unknown';if(Math.abs(x.size-target)/target>.035)return 'bad';}
    if(!kind)return 'ok';if(kind==='NVMe')return !x.bus?'unknown':x.bus.toLowerCase()==='nvme'?'ok':'bad';
    return !x.kind?'unknown':x.kind===kind?'ok':'bad';
   });
   add('Накопитель',expected,actual,status.includes('ok')?'ok':!status.length||status.includes('unknown')?'unknown':'bad');
  }
  return out;
 }
 function eventAdvice(x){
  const source=String(x.Source||''),id=Number(x.Id);
  if(/WHEA-Logger/i.test(source))return result('warn','Windows зарегистрировала аппаратное событие WHEA. Уточните источник в журнале; повторите проверки CPU/RAM/GPU со штатными настройками.');
  if(/Kernel-Power/i.test(source)&&id===41)return result('warn','Было неожиданное выключение или перезапуск. Оно могло быть вызвано питанием, зависанием или ошибкой ОС; спросите продавца, не выключается ли ноутбук под нагрузкой.');
  if(/^(disk|ntfs|Microsoft-Windows-Ntfs|storahci|stornvme|iaStorAC|iaStorAVC)$/i.test(source))return result('warn','Событие диска или контроллера. Сверьте SMART и проверьте, повторяются ли ошибки; событие могло быть старым.');
  if(/^(Display|nvlddmkm|amdkmdag)$/i.test(source))return result('warn','Событие видеодрайвера. Проверьте отсутствие зависаний/артефактов и результаты GPU-теста; причина может быть программной.');
  return result('info','Системное событие: требуется контекст, по номеру нельзя подтвердить неисправность.');
 }
 function deviceAdvice(x){
  const code=Number(x.ConfigManagerErrorCode);
  if(code===22)return result('info','Устройство отключено в диспетчере устройств. Уточните причину, не включайте без согласия владельца.');
  if(code===28)return result('warn','Драйвер не установлен. Это не доказывает аппаратный дефект; уточните, работает ли устройство.');
  return result('warn','Windows сообщает проблему устройства. Сверьте код в диспетчере устройств; возможны драйвер или оборудование.');
 }
 return {labels,result,num,battery,cycles,disk,temperature,task,identified,purchaseAdvice,compute,compareHardware,eventAdvice,deviceAdvice};
})();
if(typeof module!=='undefined')module.exports=Assessment;
