'use strict';
const $=id=>document.getElementById(id);let token=location.hash.slice(1);if(/^[a-f0-9]{48}$/.test(token))sessionStorage.setItem('laptopcheck-token',token);else token=sessionStorage.getItem('laptopcheck-token')||token;const api=async(p,method='GET')=>{const r=await fetch('/api/'+p,{method,headers:{'X-Check-Token':token},cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Ошибка');return d;};
let autoState=null,autoPollBusy=false,autoTimer=null,autoApplied=new Set(),autoRunId=null,autoLocked=false;
const autoActive=()=>autoState?.state==="running"||autoState?.state==="cancelling";
let powerSample=null,powerTrial=null,powerTimer=null,powerLive=false,powerRequest=false,loadRunning=false;
let displayLatest=null,displayBusy=false;
let collected=null,batteryLatest=null,lastSensors=null,live=false,sensorTimer=null,sensorBusy=false,sensorMax={},sensorMin={},sensorHistory={},nativeDevices=[],comparison=null,smartLatest=null,testLog={},taskTimer=null,gpuRun=null,mediaStream=null,camStream=null,ac=null,micFrame=0;
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const val=x=>x===null||x===undefined||x===''?'—':String(x);
const gib=x=>Number(x)>0?(Number(x)/1073741824).toFixed(1)+' ГиБ':'—';
const gb=x=>Number(x)>0?(Number(x)/1e9).toFixed(0)+' ГБ':'—';
const line=(head,body,klass='')=>'<div class="line"><b class="'+klass+'">'+esc(head)+'</b><small>'+esc(body)+'</small></div>';
const missing=()=>line('Нет данных','Датчик или драйвер не предоставляет сведения','unknown');
const gradeHTML=g=>'<span class="grade '+esc(g.kind)+'">'+esc(g.label||Assessment.labels[g.kind])+'</span><p class="grade-detail">'+esc(g.detail)+'</p>';
const unknownGrade=()=>Assessment.result('unknown','Проверка ещё не выполнена или нет данных.');
function verdictItems(){
 const d=collected,bat=BatteryCheck.batteryRows(batteryLatest||d||{}),disks=d?.storage||[],rows=lastSensors?.rows||[];
 const worst=(grades,fallback=unknownGrade())=>grades.length?grades.reduce((a,b)=>({bad:5,warn:4,unknown:3,info:2,ok:1}[b.kind]>{bad:5,warn:4,unknown:3,info:2,ok:1}[a.kind]?b:a)):fallback;
 const throttlePeak=rows.filter(x=>x.type==='Throttle'&&sensorMax[sensorKey(x)]===1).map(()=>Assessment.result('warn','Во время наблюдения NVIDIA сообщала термотроттлинг. Проверьте охлаждение.'));
 const knownTemps=rows.filter(x=>x.type==='Temperature').map(x=>Assessment.temperature({...x,value:sensorMax[x.source+'|'+x.id+'|'+x.name+'|'+x.type]??x.value}));
 const native=Assessment.task(testLog.vram),cpuTests=[testLog.cpu,testLog.cpuDeep].filter(Boolean).map(Assessment.task),ramTests=[testLog.ram,testLog.ramDeep].filter(Boolean).map(Assessment.task);
 const gpu=testLog.gpu?Assessment.result(/порог|потерян/i.test(testLog.gpu.reason)?'bad':'info',/порог|потерян/i.test(testLog.gpu.reason)?'WebGL остановлен из-за температуры или потери контекста.':'WebGL: '+testLog.gpu.reason+'. Проверен только выбранный браузером адаптер; VRAM не проверена.'):unknownGrade();
 const evt=d?worst([...(d.events||[]).map(Assessment.eventAdvice),...(d.devices||[]).map(Assessment.deviceAdvice)],(d.errors?.general||d.errors?.events||d.errors?.devices)?unknownGrade():Assessment.result('info','В выбранном наборе системных событий за 7 дней совпадений нет.')):unknownGrade();
 const powerGrade=powerTrial?Assessment.result(powerTrial.grade||'unknown',powerTrial.reason):Assessment.result('unknown','Переход с зарядки на батарею и обратно ещё не проверен.');
 const spec=comparison?.length?worst(comparison.map(x=>x.grade)):Assessment.result('unknown','Сверьте характеристики и тип накопителя с объявлением.');
 const manual=Object.values(marks),bad=manual.filter(x=>x==='problem').length,seen=manual.filter(x=>x==='ok').length;
 return [['Сверка с объявлением',spec],['АКБ',worst(bat.map(x=>Assessment.battery(x.health)))],['Питание / автономность',powerGrade],['Накопители / SMART',worst([...(disks.map(Assessment.disk)),...((smartLatest?.rows||[]).map(x=>({kind:x.kind,detail:x.detail})) )],unknownGrade())],['Температуры · пик',worst(knownTemps.concat(throttlePeak,rows.some(x=>x.type==='Temperature'&&/cpu/i.test(x.id))&&rows.some(x=>x.type==='Temperature'&&/gpu|nvidia/i.test(x.id))?[]:[Assessment.result('unknown','Температуры CPU или GPU недоступны: полный контроль нагрева не подтверждён.')]))],['CPU',worst(cpuTests)],['RAM',worst(ramTests)],['GPU / WebGL',gpu],['GPU / Vulkan FP32',Assessment.compute(testLog.compute)],['VRAM / Vulkan',native],['Системные ошибки',evt],['Экран · визуальный осмотр',DisplayCheck.review(testLog.pixel)],['Клавиатура',InputCheck.keyboardReview(keyState,$('keyiso').checked,$('keynum').checked,$('keymanual').value)],['Тачпад / мышь',InputCheck.pointerReview(pointerState,$('mousemanual').value)],['Порты и связь',InputCheck.portReview(portState,$('portConfirmed').checked)],['Физический осмотр',bad?Assessment.result('bad','Отмечено проблем: '+bad+'. Проверьте их перед покупкой.'):seen===checks.length?Assessment.result('ok','Все 10 пунктов отмечены вами как ОК.'):Assessment.result('unknown','Отмечено без проблем: '+seen+' из '+checks.length+'.')]];
}
function renderVerdict(){
 const rows=verdictItems(),a=Assessment.purchaseAdvice(rows);
 $('verdictRows').innerHTML=rows.map(([title,g])=>'<article class="verdict-card"><b>'+esc(title)+'</b>'+gradeHTML(g)+'</article>').join('');
 const panel=$('purchaseAdvice');panel.className='purchase-advice '+a.kind;
 panel.innerHTML='<h3>'+esc(a.title)+'</h3><p>'+esc(a.detail)+'</p><div class="advice-counts">'+[['bad','Проблемы'],['warn','Внимание'],['unknown','Не проверено'],['ok','Норма по показателю'],['info','Справочно']].map(([key,l])=>'<span class="grade '+key+'">'+esc(l+': '+a.stats[key])+'</span>').join('')+'</div>'+(a.priorities.length?'<ol>'+a.priorities.slice(0,3).map(([name,g])=>'<li><b>'+esc(name)+'</b> · '+esc(g.label||Assessment.labels[g.kind])+'<small>'+esc(g.detail)+'</small></li>').join('')+'</ol>'+(a.priorities.length>3?'<small>Остальные пункты ниже: '+(a.priorities.length-3)+'.</small>':''):'');
 updateGuide();
}
function renderSmart(d){
 smartLatest=d;const fmt=x=>x===null||x===undefined?'—':String(x);
 $('smartStatus').textContent=d.error||('Получено данных по накопителям: '+d.rows.length);
 $('smartData').innerHTML=(d.rows||[]).map(x=>'<div class="smart-card"><b>'+esc(x.model||x.device)+' · '+esc(x.protocol||'SMART')+'</b>'+gradeHTML(x)+'<p>'+esc('Наработка: '+fmt(x.hours)+' ч · Включения: '+fmt(x.powerCycles)+' · Износ: '+(x.wear==null?'—':x.wear+'%')+' · Температура: '+fmt(x.temperature)+' °C')+'</p><p>'+esc('Записано: '+(x.writtenBytes==null?'—':(x.writtenBytes/1e12).toFixed(2)+' ТБ')+' · Ошибки NVMe: '+fmt(x.mediaErrors)+' · Переназначенные: '+fmt(x.realloc)+' · Ожидающие: '+fmt(x.pending)+' · Неисправимые: '+fmt(x.uncorrectable)+' · CRC: '+fmt(x.crcErrors))+'</p></div>').join('');
 renderVerdict();updateGuide();
}
async function scanSmart(){
 if($('smartOnly').disabled)return;
 $('smartOnly').disabled=true;$('smartStatus').textContent='Читаю SMART (может занять до 80 секунд)…';
 try{renderSmart(await api('smart','POST'));}catch(e){renderSmart({rows:[],error:e.message});}finally{$('smartOnly').disabled=false;}
}
$('smartOnly').onclick=scanSmart;
const powerNumber=(x,digits=1)=>x===null||x===undefined?'—':Number(x).toLocaleString('ru-RU',{maximumFractionDigits:digits});
const powerTime=seconds=>seconds===null||seconds===undefined?'—':Math.floor(seconds/3600)+' ч '+Math.floor(seconds%3600/60)+' мин';
function renderPower(data){
 powerSample=data.sample||null;powerTrial=data.trial||null;const p=powerSample||{};
 const source=({online:'От сети',offline:'От АКБ',unknown:'Не определён'})[p.ac]||'—';
 const rate=p.rate===null||p.rate===undefined?'—':(p.rate>0?'+':'')+powerNumber(p.rate/1000)+' Вт';
 const status=({Charging:'Заряжается',Discharging:'Разряжается',Idle:'Пауза/покой',NotPresent:'АКБ не обнаружена'})[p.status]||'Статус контроллера неизвестен';
 const metrics=[['ИСТОЧНИК ПИТАНИЯ',source,status],['ЗАРЯД',p.percent==null?'—':p.percent+'%',p.percentSource||'Источник неизвестен'],['МОЩНОСТЬ АКБ',rate,p.rate<0?'Разряд (данные контроллера)':p.rate>0?'Заряд (данные контроллера)':'Ноль или нет потока — проверьте режим'],['ОСТАТОК ЭНЕРГИИ',p.remaining==null?'—':powerNumber(p.remaining/1000)+' Вт·ч','Из '+(p.full==null?'—':powerNumber(p.full/1000)+' Вт·ч')],['НАПРЯЖЕНИЕ АКБ',p.voltages?.length?p.voltages.map(v=>powerNumber(v/1000,2)+' В').join(' / '):'—','Каждый доступный датчик отдельно; норма зависит от числа элементов'],['ОЦЕНКА WINDOWS',powerTime(p.estimatedSeconds),'Это прогноз ОС, не измеренная автономность']];
 $('powerMetrics').innerHTML=metrics.map(([a,b,c])=>'<div><small>'+esc(a)+'</small><strong>'+esc(b)+'</strong><p>'+esc(c)+'</p></div>').join('');
 $('powerReadStatus').textContent=(p.errors||[]).length?p.errors.join(' '):(p.at?'Последний опрос · '+new Date(p.at).toLocaleTimeString():'Нет показаний');
 const t=powerTrial;
 $('powerTrial').textContent=t?t.reason:'Проверка не проводилась.';
 $('powerProgress').max=t?.duration||Number($('powerSeconds').value);
 $('powerProgress').value=t?.summary?.observedSeconds||0;
 $('powerTrialGrade').innerHTML=t&&!Power.active(t)?gradeHTML(Assessment.result(t.grade||'unknown',t.reason)):'';
 if(t?.samples?.length){
  const q=t.summary,pts=t.samples.filter(v=>v.percent!==null).map(v=>({x:50+530*(v.at-t.samples[0].at)/Math.max(1,t.samples.at(-1).at-t.samples[0].at),y:135-1.05*v.percent})),points=pts.map(v=>v.x.toFixed(2)+','+v.y.toFixed(2)).join(' ');
  $('powerChart').innerHTML='<p><b>'+esc(q.observedSeconds+' с · '+q.sampleCount+' показаний')+'</b> · '+esc((q.from??'—')+'% → '+(q.to??'—')+'%')+'; изменение '+esc(q.drop==null?'—':q.drop+' п.п.')+'</p><svg viewBox="0 0 620 165" role="img" aria-label="График уровня заряда"><g stroke="#35516a"><path d="M50 30H580M50 82H580M50 135H580" fill="none"/></g><g fill="#a0b0c6" font-size="12"><text x="5" y="34">100%</text><text x="10" y="86">50%</text><text x="17" y="139">0%</text></g><polyline fill="none" stroke="#73efd3" stroke-width="3" points="'+points+'"/>'+(pts.length?'<circle fill="#73efd3" r="4" cx="'+pts.at(-1).x.toFixed(2)+'" cy="'+pts.at(-1).y.toFixed(2)+'"/>':'')+'</svg><p class="muted">Медиана разряда: '+esc(q.medianWatts==null?'нет достаточных данных':powerNumber(q.medianWatts)+' Вт')+' · '+esc(q.hoursAtRate==null?'Оценка автономности недоступна':'Условный остаток при наблюдаемом расходе ≈ '+powerNumber(q.hoursAtRate)+' ч')+'. Не гарантия продолжительности работы.</p>';
 }else $('powerChart').innerHTML='';
 $('powerLive').textContent=powerLive?'Остановить наблюдение':'Наблюдать питание';
 $('powerStop').disabled=!Power.active(t)&&!data.starting;
 $('powerSeconds').disabled=Power.active(t)||!!data.starting;
 loadButtons(loadRunning);
 renderVerdict();updateGuide();
}
async function refreshPower(){if(powerRequest)return;powerRequest=true;try{renderPower(await api('power'));}catch(e){$('powerReadStatus').textContent=e.message;}finally{powerRequest=false;loadButtons(loadRunning);}}
function syncPowerPolling(){clearInterval(powerTimer);if(powerLive||Power.active(powerTrial))powerTimer=setInterval(async()=>{await refreshPower();if(!powerLive&&!Power.active(powerTrial))syncPowerPolling();},4000);}
$('powerRefresh').onclick=refreshPower;
$('powerLive').onclick=()=>{powerLive=!powerLive;syncPowerPolling();refreshPower();$('powerLive').textContent=powerLive?'Остановить наблюдение':'Наблюдать питание';};
$('powerStart').onclick=async()=>{
 if(gpuRun||loadRunning){$('powerTrial').textContent='Сначала завершите нагрузочный тест.';return;}
 if(powerRequest)return;
 if(!confirm('Сохраните открытые документы. На чужом ноутбуке получите разрешение. Подключите зарядку, заряд должен быть не ниже 35%. Начать безопасную проверку без нагрузки?'))return;
 powerRequest=true; $('powerStart').disabled=true;$('powerTrial').textContent='Проверяю состояние питания…';
 try{renderPower(await api('power/start?seconds='+$('powerSeconds').value,'POST'));syncPowerPolling();}
 catch(e){$('powerTrial').textContent=e.message;}
 finally{powerRequest=false;loadButtons(loadRunning);}
};
$('powerStop').onclick=async()=>{try{renderPower(await api('power/stop','POST'));syncPowerPolling();}catch(e){$('powerTrial').textContent=e.message;}};
function capText(value){return value===null?'Не предоставлено':value.toLocaleString('ru-RU')+' мВт·ч';}
function renderBattery(d){
 batteryLatest={battery:d.battery||[],batteryCapacity:d.batteryCapacity||[],batteryReport:d.batteryReport||[],batteryErrors:d.batteryErrors||{},batteryReportError:d.batteryReportError||null};
 if(collected)Object.assign(collected,batteryLatest);
 const rows=BatteryCheck.batteryRows(batteryLatest);
 const actual=batteryLatest.battery;
 const metric=(label,value)=>'<div class="battery-metric"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>';
 $('batterydata').innerHTML=rows.length?rows.map((r,i)=>{
  const grade=Assessment.battery(r.health),title=r.name||r.manufacturer||'Аккумулятор '+(i+1);
  return '<div class="battery-card"><div class="battery-title"><div><strong>'+esc(title)+'</strong><small>'+esc(r.source)+'</small></div><span class="battery-grade '+grade.kind+'">'+esc(grade.label)+'</span></div><div class="battery-layout"><div class="battery-gauge"><small>ЗДОРОВЬЕ АКБ</small><strong>'+esc(r.health===null?'—':r.health+'%')+'</strong><progress max="100" value="'+(r.health===null?0:Math.min(100,r.health))+'"></progress><p>'+esc(r.wear===null?'Износ неизвестен':'Износ '+r.wear+'%')+'</p></div><div class="battery-metrics">'+metric('ЦИКЛЫ ЗАРЯДА',BatteryCheck.cycleLabel(r.cycles))+metric('ПРОЕКТНАЯ ЁМКОСТЬ',capText(r.design))+metric('ФАКТИЧЕСКАЯ ЁМКОСТЬ',capText(r.full))+(r.health>100?'<small class="muted">Контроллер сообщил ёмкость выше номинальной.</small>':'')+'</div></div>'+gradeHTML(grade)+gradeHTML(Assessment.cycles(r.cycles))+'</div>';
 }).join(''):'<div class="line"><b class="unknown">Данные о здоровье АКБ недоступны</b><small>Без показаний контроллера нельзя рассчитать достоверный износ или число циклов.</small></div>';
 $('batterydata').innerHTML+=actual.map(x=>line(x.Name||'Текущий заряд', 'Заряд: '+(BatteryCheck.clean(x.EstimatedChargeRemaining,0)!==null&&Number(x.EstimatedChargeRemaining)<=100?x.EstimatedChargeRemaining+'%':'не предоставлен')+' · '+BatteryCheck.status(x.BatteryStatus))).join('');
 if(batteryLatest.batteryReportError)$('batteryStatus').textContent=batteryLatest.batteryReportError+(rows.length?' Доступные данные WMI показаны выше.':'');
 else $('batteryStatus').textContent=rows.length?'Источники показаний подписаны. Для нескольких аккумуляторов данные не объединяются без надёжной идентификации.':'В отчёте Windows нет сведений об установленных аккумуляторах.';
 const card=$('summary').querySelector('article:last-child');
 if(card){const healths=rows.filter(r=>r.health!==null);card.querySelector('h3').textContent=healths.length===1?healths[0].health+'%':healths.length>1?'Несколько АКБ':'—';card.querySelector('p')?.remove();const p=document.createElement('p');p.textContent=healths.length===1?'Износ '+healths[0].wear+'% · циклы '+BatteryCheck.cycleLabel(healths[0].cycles):'Подробнее в разделе АКБ';card.append(p);}
 renderVerdict();updateGuide();
}
function render(d){
 collected=d;comparison=null;$('compareResult').textContent='Характеристики обновлены. Нажмите «Сравнить».';let c=d.computer[0]||{},cpu=d.cpu[0]||{},n=d.nvidia?.rows||[],gpu=d.gpu.map(r=>r.Name).filter(Boolean).join(' / '),ram=d.ram.reduce((sum,r)=>sum+Number(r.Capacity||0),0)||c.TotalPhysicalMemory,cap=BatteryCheck.batteryRows(d).map(v=>v.health).filter(v=>v!==null);
 $('summary').innerHTML=[['ПРОЦЕССОР',cpu.Name,val(cpu.NumberOfCores)+' ядер · '+val(cpu.NumberOfLogicalProcessors)+' потоков'],['ВИДЕОКАРТА',n[0]?.name||gpu,n[0]?.memory?n[0].memory+' МиБ VRAM по NVIDIA':'VRAM может быть недоступна'],['ОПЕРАТИВНАЯ ПАМЯТЬ',gib(ram),d.ram.length+' обнаруженных модулей'],['АККУМУЛЯТОР',cap.length?cap.join(' / ')+'%':'—','Фактическая ёмкость от проектной']].map(([label,title,detail])=>'<article><small>'+esc(label)+'</small><h3>'+esc(title||'—')+'</h3><p>'+esc(detail)+'</p>'+gradeHTML(Assessment.identified(title==='—'||!title?'':title))+'</article>').join('');
 $('diskdata').innerHTML=(d.storage.length?d.storage.map(x=>line(x.FriendlyName+' · '+gb(x.Size),[x.MediaType,x.BusType,'Состояние: '+val(x.HealthStatus),'Наработка: '+val(x.PowerOnHours)+' ч','Износ: '+val(x.Wear)+'%','Температура: '+val(x.Temperature)+' °C','Некорр. чтение/запись: '+val(x.ReadErrorsUncorrected)+' / '+val(x.WriteErrorsUncorrected),x.CounterError?'Часть SMART недоступна':''].filter(Boolean).join(' · '),x.HealthStatus&&x.HealthStatus!=='Healthy'?'unknown':'')+gradeHTML(Assessment.disk(x))).join(''):d.disk.map(x=>line(x.Model+' · '+gb(x.Size),'Интерфейс: '+val(x.InterfaceType)+' · статус WMI: '+val(x.Status)+' (не полный SMART)')+gradeHTML(Assessment.result('unknown','Только общий статус, требуется SMART.'))).join(''))||missing();
 renderBattery(d);
 const names=[...new Set((d.nvidia?.rows||[]).map(x=>x.name).concat(d.gpu.map(x=>x.Name)).filter(Boolean))],previous=$('vramAdapter').value;
 $('vramAdapter').innerHTML=names.length?names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join(''):'<option value="">Не удалось определить адаптер</option>';
 if(names.includes(previous))$('vramAdapter').value=previous;
 $('sysdata').innerHTML=line([c.Manufacturer,c.Model].filter(Boolean).join(' ')||'Модель неизвестна',d.os.map(x=>x.Caption+' '+x.Version+' '+x.OSArchitecture).join(' / '))+d.ram.map(x=>line(x.Manufacturer+' · '+gib(x.Capacity), 'Скорость: '+val(x.ConfiguredClockSpeed||x.Speed)+' МТ/с · '+val(x.PartNumber))).join('')+d.gpu.map(x=>line(x.Name,'Драйвер: '+val(x.DriverVersion)+' · '+val(x.CurrentHorizontalResolution)+'×'+val(x.CurrentVerticalResolution)+' · '+val(x.CurrentRefreshRate)+' Гц')).join('')+n.map(x=>line(x.name,'NVIDIA VRAM '+val(x.memory)+' МиБ · драйвер '+val(x.driver))).join('')+Object.entries(d.errors||{}).map(([k,v])=>line(k,v,'unknown')).join('');
 $('eventsdata').innerHTML=(d.events.map(x=>line(x.Source+' · событие '+x.Id, x.Count+' раз · '+x.Last,'unknown')+gradeHTML(Assessment.eventAdvice(x))).join('')+d.devices.map(x=>line(x.Name,'Код ошибки устройства '+x.ConfigManagerErrorCode,'unknown')+gradeHTML(Assessment.deviceAdvice(x))).join(''))||((d.errors?.general||d.errors?.events||d.errors?.devices)?line('Нет данных журнала','Сведения недоступны; не считать это отсутствием ошибок.','unknown'):line('Не найдено в проверенном наборе','Это не означает, что проблем нет. Проверьте доступ к журналам.'));
}
$('scan').onclick=async()=>{$('scan').disabled=true;$('scanstatus').textContent='Считываю Windows, до 45 секунд…';scanSmart();refreshPower();refreshDisplay();try{render(await api('scan','POST'));$('scanstatus').textContent=collected.errors?.general?'Часть данных недоступна':'Сведения получены · '+new Date().toLocaleTimeString();}catch(e){$('scanstatus').textContent=e.message;}finally{$('scan').disabled=false;}};
$('batteryOnly').onclick=async()=>{$('batteryOnly').disabled=true;$('batteryStatus').textContent='Читаю аккумулятор и штатный отчёт Windows…';refreshPower();try{renderBattery(await api('battery','POST'));}catch(e){$('batteryStatus').textContent=e.message;}finally{$('batteryOnly').disabled=false;}};
const expectedSpec=()=>({cpu:$('expectCPU').value,gpu:$('expectGPU').value,ram:$('expectRAM').value,disk:$('expectDisk').value,diskKind:$('expectDiskKind').value});
function invalidateCompare(){comparison=null;$('compareResult').textContent='Параметры изменены. Нажмите «Сравнить».';renderVerdict();}
for(const id of ['expectCPU','expectGPU','expectRAM','expectDisk','expectDiskKind'])$(id).addEventListener('input',invalidateCompare);
$('acer').onclick=()=>{$('expectCPU').value='i5-11400H';$('expectGPU').value='RTX 3050';$('expectRAM').value=16;$('expectDisk').value=512;$('expectDiskKind').value='SSD';invalidateCompare();};
$('compare').onclick=()=>{
 if(!collected){$('compareResult').textContent='Сначала начните диагностику.';return;}
 comparison=Assessment.compareHardware(collected,expectedSpec());
 $('compareResult').innerHTML=comparison.map(x=>line(x.name+' · '+({ok:'СОВПАДАЕТ',bad:'ПРОВЕРИТЬ',unknown:'НЕТ ДАННЫХ'}[x.grade.kind]),x.grade.detail,x.grade.kind)).join('')||'Заполните ожидаемые характеристики.';
 renderVerdict();
};
const units={Temperature:'°C',Fan:' об/мин',Load:'%',Clock:' МГц',Power:' Вт',Voltage:' В',Throttle:''};
const sensorKey=x=>x.source+'|'+x.id+'|'+x.name+'|'+x.type;
function renderTrend(){
 const select=$('trendSelect'),old=select.value,series=Object.entries(sensorHistory).filter(([,v])=>['Temperature','Clock','Load','Power'].includes(v.type));
 select.innerHTML=series.length?series.map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v.name+' · '+v.type+' · '+v.source)+'</option>').join(''):'<option value="">Нет данных</option>';
 if(series.some(([k])=>k===old))select.value=old;
 const v=sensorHistory[select.value];if(!v||!v.points.length){$('trendGraph').textContent='Нет показаний. Включите мониторинг.';return;}
 const p=v.points,ys=p.map(x=>x.y),lo=Math.min(...ys),hi=Math.max(...ys),pad=Math.max(1,(hi-lo)*.1),min=lo-pad,max=hi+pad,t0=p[0].t,t1=p.at(-1).t;
 const xy=p.map(x=>[50+550*(x.t-t0)/Math.max(1,t1-t0),155-125*(x.y-min)/(max-min)]),points=xy.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
 $('trendGraph').innerHTML='<div class="actions"><strong>'+esc(p.at(-1).y.toFixed(1)+(units[v.type]||''))+'</strong><span class="muted">Мин '+esc(lo.toFixed(1))+' · макс '+esc(hi.toFixed(1))+' · '+p.length+' показаний</span></div><svg viewBox="0 0 640 185" role="img" aria-label="График '+esc(v.name)+'"><g stroke="#35516a" fill="none"><path d="M50 30H610M50 90H610M50 155H610"/></g><g fill="#a0b0c6" font-size="12"><text x="0" y="34">'+esc(max.toFixed(1))+'</text><text x="0" y="159">'+esc(min.toFixed(1))+'</text><text x="50" y="180">'+new Date(t0).toLocaleTimeString('ru-RU')+'</text><text x="550" y="180">'+new Date(t1).toLocaleTimeString('ru-RU')+'</text></g><polyline fill="none" stroke="#73efd3" stroke-width="3" points="'+points+'"/><circle fill="#73efd3" r="4" cx="'+xy.at(-1)[0].toFixed(2)+'" cy="'+xy.at(-1)[1].toFixed(2)+'"/></svg>';
}
$('trendSelect').onchange=renderTrend;
$('resetSensors').onclick=()=>{sensorHistory={};sensorMax={};sensorMin={};lastSensors=null;renderTrend();renderVerdict();sample();};
function sensorDisplay(x,v){return x.type==='Throttle'?(v===1?'Активен':'Не активен'):v.toFixed(1)+(units[x.type]||'');}
function throttleAssessment(rows){
 const f=rows.filter(x=>x.type==='Throttle');if(!f.length)return Assessment.result('unknown','Прямой флаг термотроттлинга не предоставлен. По одним частотам его не доказываем.');
 if(f.some(x=>x.value===1))return Assessment.result('warn','NVIDIA сообщает термическое ограничение частоты. Проверьте охлаждение и нагрузку.');
 return Assessment.result('info','Доступный флаг NVIDIA сейчас не активен. Это не исключает прошлое снижение частоты или троттлинг CPU.');
}
function renderSensorSnapshot(data,peaks=[]){lastSensors=data;const rows=lastSensors.rows||[];const now=Date.now();for(const x of rows){const key=sensorKey(x);sensorMax[key]=Math.max(sensorMax[key]??-Infinity,x.value);sensorMin[key]=Math.min(sensorMin[key]??Infinity,x.value);
 if(!sensorHistory[key])sensorHistory[key]={name:x.name,type:x.type,source:x.source,points:[]};
 const series=sensorHistory[key].points;series.push({t:now,y:x.value});if(series.length>120)series.shift();
 }for(const x of peaks){const k=sensorKey(x);if(Number.isFinite(x.min))sensorMin[k]=Math.min(sensorMin[k]??Infinity,x.min);if(Number.isFinite(x.max))sensorMax[k]=Math.max(sensorMax[k]??-Infinity,x.max);}
 renderTrend();$('throttleGrade').innerHTML=gradeHTML(throttleAssessment(rows));
 $('sensorrows').innerHTML=rows.length?rows.map(x=>{const k=x.source+'|'+x.id+'|'+x.name+'|'+x.type,u=units[x.type]||'';return '<tr><td>'+esc(x.name)+'<br><small class="muted">'+esc(x.source+' · '+x.type)+'</small></td><td>'+esc(sensorDisplay(x,x.value))+'</td><td>'+esc(sensorDisplay(x,sensorMin[k]))+'</td><td>'+esc(sensorDisplay(x,sensorMax[k]))+'</td><td>'+(x.type==='Temperature'?gradeHTML(Assessment.temperature({...x,value:sensorMax[k]})):x.type==='Throttle'?gradeHTML(throttleAssessment([{...x,value:sensorMax[k]}])):'<span class="grade info">Справочно</span>')+'</td></tr>'}).join(''):'<tr><td colspan="5">Датчики не предоставили данные. Не считайте это нормальной температурой.</td></tr>';
 $('sensorstatus').textContent=new Date().toLocaleTimeString()+' · '+rows.length+' показаний';if(gpuRun&&rows.some(r=>r.type==='Temperature'&&(/gpu|nvidia/i.test(r.id)&&r.value>=85||/cpu/i.test(r.id)&&r.value>=95)||r.type==='Throttle'&&r.value===1))stopGPU('Температурный порог или термотроттлинг');renderVerdict();updateGuide();
}
async function sample(){if(sensorBusy)return;sensorBusy=true;$('sensorstatus').textContent='Читаю датчики…';try{renderSensorSnapshot(await api('sensors'));}catch(e){$('sensorstatus').textContent=e.message;}finally{sensorBusy=false;}}
function setLive(on){live=on;clearInterval(sensorTimer);$('live').textContent=live?'Остановить мониторинг':'Включить мониторинг';if(live){sample();sensorTimer=setInterval(sample,5000);}}
$('refreshSensors').onclick=sample;$('live').onclick=()=>setLive(!live);
$('openMonitor').onclick=async()=>{if(!confirm('Открыть официальный LibreHardwareMonitor? На чужом компьютере требуется согласие владельца. Не устанавливайте драйверы и не отключайте защиту Windows без разрешения.'))return;const b=$('openMonitor');b.disabled=true;try{const d=await api('monitor','POST');$('sensorstatus').textContent=d.message;}catch(e){$('sensorstatus').textContent=e.message;}finally{b.disabled=false;}};
let taskStarting=false;
function loadButtons(running){
 loadRunning=running;const batteryWorking=Power.active(powerTrial);
 const blocked=running||batteryWorking||autoActive();
 for(const id of ['cpu','cpuDeep','ram','ramDeep','vram','compute','computeList'])$(id).disabled=blocked;
 $('powerStart').disabled=running||Power.active(powerTrial)||!!gpuRun||powerRequest||autoActive();
 $('stop').disabled=$('ramstop').disabled=$('vramstop').disabled=$('computestop').disabled=!running;
 $('gpu').disabled=blocked||!!gpuRun;
 if(autoActive()){autoLocked=true;for(const id of ['scan','smartOnly','batteryOnly','displayRefresh','openMonitor'])$(id).disabled=true;}
 else if(autoLocked){autoLocked=false;for(const id of ['scan','smartOnly','batteryOnly','displayRefresh','openMonitor'])$(id).disabled=false;}
 $('autoStart').disabled=autoActive()||running||batteryWorking||!!gpuRun||powerRequest; $('autoStartHero').disabled=running||batteryWorking||!!gpuRun||powerRequest;
}
function taskGroup(kind){return ['vram','compute'].includes(kind)?kind:kind.startsWith('cpu')?'cpu':'ram';}
async function scanNativeDevices(){
 $('computeList').disabled=true;$('computeListStatus').textContent='Получаю устройства без нагрузки…';
 try{
  const d=await api('gpuDevices','POST');nativeDevices=d.rows||[];
  $('computeAdapter').innerHTML=nativeDevices.length?nativeDevices.map(x=>'<option value="'+esc(x.index)+'" '+(x.software?'disabled':'')+'>'+esc(x.index+' · '+x.name+(x.software?' (программный адаптер)':''))+'</option>').join(''):'<option value="">Не удалось получить устройства</option>';
  const first=nativeDevices.find(x=>!x.software);if(first)$('computeAdapter').value=String(first.index);
  $('computeListStatus').textContent=d.error||('Аппаратных Vulkan-устройств: '+nativeDevices.filter(x=>!x.software).length);
 }catch(e){nativeDevices=[];$('computeAdapter').innerHTML='<option value="">Нет данных</option>';$('computeListStatus').textContent=e.message;}finally{$('computeList').disabled=$('cpu').disabled;}
}
$('computeList').onclick=scanNativeDevices;
function showCompute(t){
 const s=t?.native?.summary;const box=$('computeStats');if(!s||!s.runs){box.innerHTML='';return;}
 const fmt=v=>v==null?'—':Math.round(v).toLocaleString('ru-RU');
 const last=s.last||{};
 box.innerHTML=[['FP32 scalar, GFLOPS',fmt(last.scalar)],['FP32 vec4, GFLOPS',fmt(last.vec4)],['Сохранение скорости',s.retention===null?'Нужно 4 прохода':s.retention+'%']].map(([title,value])=>'<div><small>'+esc(title)+'</small><strong>'+esc(value)+'</strong></div>').join('');
}
async function taskStatus(){
 try{
  const d=await api('status');if(!d.kind)return;
  const group=taskGroup(d.kind),active=['running','finishing'].includes(d.state);
  if(group==='cpu'){$('cpuprog').max=d.duration;$('cpuprog').value=d.elapsed;}
  if(group==='vram'||group==='compute'){$(group+'prog').max=d.duration;$(group+'prog').value=d.elapsed;}
  const extra=d.native?.adapter?' · '+d.native.adapter+' · проходов: '+(group==='compute'?d.native.summary?.runs??0:d.native.passes):'';if(group==='compute')showCompute(d);
  const dest=$(group+'res');
  dest.textContent=active?(d.state==='finishing'?'Останавливаю…':'Выполняется · '+d.elapsed+' / '+d.duration+' с')+extra:d.state==='complete'?(group==='cpu'?'Завершено без ошибки вычисления (не гарантия стабильности)':group==='ram'?Math.round(d.results[0].bytes/1048576)+' МиБ, '+d.results[0].patterns+' шаблонов: ошибок сравнения нет':group==='compute'?'Нативный FP32-бенчмарк завершён. '+extra:'Короткая проверка Vulkan завершена. '+extra+' · 512 МиБ запрошено, не вся VRAM.'):'Остановлено · '+d.state+(d.error?' · '+d.error:'')+extra;
  if(!active){clearInterval(taskTimer);loadButtons(false);testLog[d.kind]=d;$(group+'grade').innerHTML=gradeHTML(group==='compute'?Assessment.compute(d):Assessment.task(d));renderVerdict();updateGuide();}
 }catch(e){clearInterval(taskTimer);loadButtons(false);$('cpures').textContent=e.message;}
}
async function startTask(kind){
 const group=taskGroup(kind);if(autoActive()||Power.active(powerTrial)||powerRequest){$(group+'res').textContent='Сначала завершите проверку питания.';return;}
 if(gpuRun||taskStarting||$('cpu').disabled){$(group+'res').textContent='Сначала завершите текущую нагрузку.';return;}
 let params='kind='+kind;
 if(group==='cpu'&&!confirm('Подключите зарядку, проверьте вентиляцию. Начать '+(kind==='cpuDeep'?60:20)+' секунд умеренной нагрузки? При перегреве нажмите Стоп.'))return;
 if(kind==='ramDeep'&&!confirm('Проверить до 512 МиБ доступной памяти 6 шаблонами? Закройте лишние приложения.'))return;
 if(group==='compute'){
  const device=nativeDevices.find(x=>String(x.index)===$('computeAdapter').value&&!x.software),seconds=$('computeSeconds').value;
  if(!device){$('computeres').textContent='Сначала получите список Vulkan-устройств.';return;}
  if(!confirm('Запустить повторные нативные проходы FP32 на '+device.name+' на '+seconds+' секунд? Следите за температурой и вентиляцией.'))return;
  params+='&adapter='+encodeURIComponent(device.name)+'&index='+device.index+'&seconds='+encodeURIComponent(seconds);
 }
 if(group==='vram'){
  const adapter=$('vramAdapter').value,index=$('vramIndex').value,seconds=$('vramSeconds').value;
  if(!adapter){$('vramres').textContent='Сначала запустите общую диагностику и выберите адаптер.';return;}
  if(!confirm('Запустить нативную проверку до 512 МиБ на Vulkan-устройстве '+index+' на '+seconds+' секунд? Убедитесь, что охлаждение работает. Следите за температурой и фактическим именем адаптера.'))return;
  params+='&adapter='+encodeURIComponent(adapter)+'&index='+encodeURIComponent(index)+'&seconds='+encodeURIComponent(seconds);
 }
 taskStarting=true;loadButtons(true);$(group+'res').textContent='Подготовка проверки…';
 try{
  await api('start?'+params,'POST');
  delete testLog[kind];$(group+'grade').innerHTML=gradeHTML(unknownGrade());renderVerdict();
  if(group==='cpu'||group==='vram'||group==='compute')setLive(true);
  clearInterval(taskTimer);taskTimer=setInterval(taskStatus,500);taskStatus();
 }catch(e){$(group+'res').textContent=e.message;loadButtons(false);}
 finally{taskStarting=false;}
}
for(const id of ['cpu','cpuDeep','ram','ramDeep','vram','compute'])$(id).onclick=()=>startTask(id);
for(const id of ['stop','ramstop','vramstop','computestop'])$(id).onclick=async()=>{try{await api('stop','POST');taskStatus();}catch(e){$('cpures').textContent=e.message;}};
function renderDisplay(data){
 displayLatest=data;
 const hz=x=>x==null?'—':x.toLocaleString('ru-RU',{maximumFractionDigits:2})+' Гц';
 const res=m=>m&&m.width&&m.height?m.width+' × '+m.height:'—';
 $('displayStatus').textContent=(data.errors||[]).join(' ')||(data.panels.length?'Активных дисплеев: '+data.panels.length:'Нет активных мониторов в WMI. Это не признак поломки.');
 $('displayPanels').innerHTML=data.panels.map((p,i)=>{
 const title=p.name||[p.manufacturer,p.product].filter(Boolean).join(' ')||'Дисплей '+(i+1);
 const items=[['Подключение',p.connection],['Диагональ (примерно)',p.inches==null?'—':p.inches+'″'],['Предпочтительный режим',res(p.preferred)+' · '+hz(p.preferred?.hz)],['Частоты при этом разрешении',p.listedHz.length?p.listedHz.map(hz).join(' / '):'—']];
 const tip=p.listedHz.some(n=>n>=119)?'В списке есть режим высокой частоты. Проверьте его выбор в Windows.':p.listedHz.length?'Если продавец обещает 120/144 Гц и выше, отдельно проверьте доступные режимы Windows; список WMI может быть неполным.':'Нет достаточных данных для оценки частоты или матрицы.';
 return '<article class="display-card"><h4>'+esc(title)+'</h4><small>'+esc([p.manufacturer,p.product].filter(Boolean).join(' '))+'</small><div class="display-meta">'+items.map(([a,b])=>'<div><small>'+esc(a)+'</small><strong>'+esc(b)+'</strong></div>').join('')+'</div><p>'+esc(tip)+'</p></article>';
 }).join('')||missing();
 $('displayModes').innerHTML='<h4>Текущие режимы видеоконтроллеров</h4>'+(data.controllers.map(c=>line(c.name||'Видеоконтроллер',res(c)+' · '+hz(c.hz))).join('')||missing());
}
async function refreshDisplay(){
 if(displayBusy)return;displayBusy=true;$('displayRefresh').disabled=true;$('displayStatus').textContent='Считываю дисплеи…';
 try{renderDisplay(await api('display'));}
 catch(e){renderDisplay({panels:[],controllers:[],errors:[e.message]});}
 finally{displayBusy=false;$('displayRefresh').disabled=false;}
}
$('displayRefresh').onclick=refreshDisplay;
let pixelIndex=0,pixelActive=false,pixelVisited=new Set(),pixelFull=new Set(),pixelMarks={},helpTimer;
const pixelPatterns=DisplayCheck.patterns;
function renderPixelReview(){
 testLog.pixel={visited:[...pixelVisited],full:[...pixelFull],marks:{...pixelMarks}};
 $('pixelstatus').textContent='Просмотрено '+pixelVisited.size+'/'+pixelPatterns.length+' · полноэкранно '+pixelFull.size+'. Оцените каждый просмотренный образец.';
 $('pixelgrade').innerHTML=gradeHTML(DisplayCheck.review(testLog.pixel));
 $('pixelResults').innerHTML=pixelPatterns.map(p=>'<div class="pixel-review"><div><b>'+esc(p.label)+'</b><small>'+esc(p.hint)+(pixelFull.has(p.id)?' · полный экран':pixelVisited.has(p.id)?' · окно':' · не просмотрено')+'</small></div><div class="opts">'+[['ok','ОК'],['problem','Дефект'],['skip','Не знаю']].map(([v,t])=>'<button data-pixel="'+p.id+'" data-value="'+v+'" aria-pressed="'+(pixelMarks[p.id]===v)+'" class="'+(pixelMarks[p.id]===v?'chosen':'')+'"'+(pixelVisited.has(p.id)?'':' disabled')+'>'+t+'</button>').join('')+'</div></div>').join('');
 renderVerdict();updateGuide();
}
function showPixel(){
 const o=$('pixelOverlay'),p=pixelPatterns[pixelIndex];o.className='pixel-'+p.id;
 pixelVisited.add(p.id);if(document.fullscreenElement===o)pixelFull.add(p.id);
 $('pixelhelp').textContent=(pixelIndex+1)+'/'+pixelPatterns.length+' · '+p.label+' · '+p.hint+' / 1 ОК · 2 дефект · 3 не знаю · ← назад · пробел далее · Esc выход';
 $('pixelhelp').hidden=false;clearTimeout(helpTimer);helpTimer=setTimeout(()=>$('pixelhelp').hidden=true,3200);
}
async function closePixel(){
 if(!pixelActive)return;pixelActive=false;clearTimeout(helpTimer);$('pixelOverlay').hidden=true;
 if(document.fullscreenElement===$('pixelOverlay'))try{await document.exitFullscreen();}catch{}
 renderPixelReview();$('pixels').focus();
}
function nextPixel(){if(++pixelIndex>=pixelPatterns.length){closePixel();return;}showPixel();}
$('pixels').onclick=async()=>{
 if(pixelVisited.size&&!confirm('Начать новый осмотр? Предыдущие отметки экрана будут сброшены.'))return;
 pixelIndex=0;pixelVisited.clear();pixelFull.clear();pixelMarks={};pixelActive=true;
 const o=$('pixelOverlay');o.hidden=false;o.focus();try{await o.requestFullscreen();}catch{}
 if(pixelActive){showPixel();o.focus();}
};
$('pixelOverlay').onclick=nextPixel;
$('pixelResults').onclick=e=>{const b=e.target.closest('button[data-pixel]');if(!b||b.disabled||!pixelVisited.has(b.dataset.pixel))return;pixelMarks[b.dataset.pixel]=b.dataset.value;renderPixelReview();};
document.addEventListener('keydown',e=>{
 if(!pixelActive||e.repeat)return;
 const m={Digit1:'ok',Numpad1:'ok',Digit2:'problem',Numpad2:'problem',Digit3:'skip',Numpad3:'skip'}[e.code];
 if(m){e.preventDefault();pixelMarks[pixelPatterns[pixelIndex].id]=m;nextPixel();}
 else if(e.code==='Escape'){e.preventDefault();closePixel();}
 else if(e.code==='ArrowLeft'){e.preventDefault();pixelIndex=Math.max(0,pixelIndex-1);showPixel();}
 else if(['Space','ArrowRight','Enter'].includes(e.code)){e.preventDefault();nextPixel();}
});
document.addEventListener('fullscreenchange',()=>{if(pixelActive&&!document.fullscreenElement)closePixel();});
let keyState=InputCheck.keyboard(),pointerState=InputCheck.pointer(),portState=InputCheck.ports(),keyActive=false,activePointerId=null,filePortId=null;
const keyLabel=k=>[...InputCheck.rows.flat(),...InputCheck.numpad.flat()].find(x=>x[0]===k)?.[1]||k;
function keyStats(){
 const iso=$('keyiso').checked,num=$('keynum').checked,wanted=InputCheck.expected(iso,num);
 $('keycount').textContent='Основные: '+wanted.filter(k=>keyState.released.has(k)).length+'/'+wanted.length+' · всего отпущено '+keyState.released.size+' · максимум одновременно '+keyState.peak+' · автоповторы ОС '+keyState.repeat;
 const missing=wanted.filter(k=>!keyState.released.has(k)).map(keyLabel);
 $('keyMissing').textContent=missing.length?'Осталось: '+missing.join(', '):'Все основные клавиши зарегистрированы. Проверьте дополнительные и физическую работу.';
 $('keygrade').innerHTML=gradeHTML(InputCheck.keyboardReview(keyState,iso,num,$('keymanual').value));
 for(const k of $('keys').querySelectorAll('[data-key]')){
  k.classList.toggle('held',keyState.held.has(k.dataset.key));
  k.classList.toggle('tested',keyState.released.has(k.dataset.key));
  k.classList.toggle('down-only',keyState.seen.has(k.dataset.key)&&!keyState.released.has(k.dataset.key));
 }
 renderVerdict();updateGuide();
}
function buildKeyboard(){
 const iso=$('keyiso').checked,num=$('keynum').checked;
 const keyboardRows=layout=>layout.map(row=>'<div class="keyboard-row">'+row.filter(([code])=>iso||code!=='IntlBackslash').map(([code,label,width])=>'<span class="keyboard-key key-size-'+(Math.round((width||1)*4))+(InputCheck.optional.has(code)?' optional':'')+'" data-key="'+esc(code)+'" title="'+esc(code)+'">'+esc(label)+'</span>').join('')+'</div>').join('');
 $('keys').innerHTML='<div class="keyboard-main">'+keyboardRows(InputCheck.rows)+'</div>'+(num?'<div class="keyboard-num">'+keyboardRows(InputCheck.numpad)+'</div>':'');
 keyStats();
}
function stopKeys(){
 keyActive=false;InputCheck.clearHeld(keyState);$('keylast').textContent='Тест остановлен. Нажмите «Начать / продолжить».';
 $('keyarea').classList.remove('capture');keyStats();
}
$('keyStart').onclick=()=>$('keyarea').focus();
$('keyStop').onclick=()=>{$('keyStop').focus();stopKeys();};
$('keyarea').addEventListener('focus',()=>{keyActive=true;$('keyarea').classList.add('capture');$('keylast').textContent='Активно · Esc с отпусканием — выход';});
$('keyarea').addEventListener('blur',stopKeys);
$('keyarea').addEventListener('keydown',e=>{
 if(!keyActive)return;
 if(!e.ctrlKey&&!e.altKey&&!e.metaKey||['ControlLeft','ControlRight','AltLeft','AltRight','MetaLeft','MetaRight'].includes(e.code))e.preventDefault();
 InputCheck.keyDown(keyState,e.code,e.repeat);$('keylast').textContent=(e.code||'Не определена')+(e.repeat?' · автоповтор':' · нажата');
 keyStats();
});
$('keyarea').addEventListener('keyup',e=>{
 if(!keyActive)return;InputCheck.keyUp(keyState,e.code);$('keylast').textContent=(e.code||'Не определена')+' · отпущена';keyStats();
 if(e.code==='Escape')$('keyStop').focus();
});
window.addEventListener('blur',()=>{if(keyActive){InputCheck.clearHeld(keyState);keyStats();}InputCheck.cancel(pointerState);activePointerId=null;});
$('keyreset').onclick=()=>{keyState=InputCheck.keyboard();$('keymanual').value='';$('keylast').textContent='Щёлкните сюда';keyStats();};
$('keyiso').onchange=$('keynum').onchange=()=>{$('keymanual').value='';buildKeyboard();};
$('keymanual').onchange=keyStats;
function mouseInfo(){
 const s=pointerState,items=[['Зоны',s.zones.size+'/9'],['Левый клик',s.clicks[0]||0],['Правый клик',s.clicks[2]||0],['Колесо ↑↓',s.wheels.y],['Гориз. прокрутка',s.wheels.x],['Перетаскивание',s.drags]];
 $('mouseinfo').innerHTML=items.map(([a,b])=>'<div><small>'+esc(a)+'</small><strong>'+esc(b)+'</strong></div>').join('');
 for(const z of $('touchGrid').children)z.classList.toggle('tested',s.zones.has(z.dataset.zone));
 $('mousegrade').innerHTML=gradeHTML(InputCheck.pointerReview(s,$('mousemanual').value));
}
function pointerPos(e){const r=$('toucharea').getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];}
$('touchGrid').innerHTML=Array.from({length:9},(_,i)=>'<span data-zone="'+(i%3)+','+Math.floor(i/3)+'">'+(i+1)+'</span>').join('');
$('toucharea').addEventListener('pointermove',e=>{
 if(e.isPrimary===false||activePointerId!==null&&activePointerId!==e.pointerId)return;
 const [x,y]=pointerPos(e),prior=pointerState.zones.size;InputCheck.move(pointerState,x,y);const dot=$('touchDot');dot.hidden=x<0||x>1||y<0||y>1;dot.style.left=(x*100)+'%';dot.style.top=(y*100)+'%';if(pointerState.zones.size!==prior){mouseInfo();renderVerdict();}
});
$('toucharea').addEventListener('pointerdown',e=>{
 if(e.isPrimary===false||activePointerId!==null)return;const [x,y]=pointerPos(e);activePointerId=e.pointerId;InputCheck.move(pointerState,x,y);InputCheck.down(pointerState,e.button,x,y);try{$('toucharea').setPointerCapture(e.pointerId);}catch{}mouseInfo();
});
$('toucharea').addEventListener('pointerup',e=>{if(activePointerId!==e.pointerId)return;InputCheck.up(pointerState,e.button);activePointerId=null;mouseInfo();renderVerdict();});
for(const event of ['pointercancel','lostpointercapture'])$('toucharea').addEventListener(event,e=>{if(activePointerId===e.pointerId){InputCheck.cancel(pointerState);activePointerId=null;mouseInfo();}});
$('toucharea').addEventListener('pointerleave',()=>{$('touchDot').hidden=true;});
$('toucharea').addEventListener('contextmenu',e=>e.preventDefault());
$('toucharea').addEventListener('wheel',e=>{e.preventDefault();InputCheck.wheel(pointerState,e.deltaX,e.deltaY);mouseInfo();renderVerdict();},{passive:false});
$('mousereset').onclick=()=>{pointerState=InputCheck.pointer();activePointerId=null;$('touchDot').hidden=true;$('mousemanual').value='';mouseInfo();renderVerdict();};
$('mousemanual').onchange=()=>{mouseInfo();renderVerdict();};
const portHelp={'USB-A':'Вставьте флешку в этот порт и проверьте чтение.', 'USB-C':'Проверьте заявленные функции подходящим устройством/кабелем (данные, видео, зарядка — только если заявлены).','HDMI':'Подключите монитор, проверьте картинку и звук.','DisplayPort/miniDP':'Подключите внешний дисплей.','Аудио 3,5 мм':'Проверьте наушники и микрофон, если разъём комбинированный.','Картридер':'Проверьте чтение своей карты памяти.','Ethernet':'Подключите кабель, проверьте наличие соединения.','Разъём питания':'Проверьте стабильность питания, не раскачивая разъём.','Wi-Fi':'Проверьте доступ к известной сети с разрешения владельца.','Bluetooth':'Проверьте подключение своего устройства.'};
function renderPorts(){
 $('portRows').innerHTML=portState.map(p=>'<div class="port-row"><div><b>'+esc(p.label)+'</b><small>'+esc(portHelp[p.type])+'</small>'+(p.readBytes!=null?'<small>Чтение выборки: '+esc(p.readBytes)+' байт; порт подтверждает пользователь.</small>':p.readError?'<small class="unknown">Выборка не прочитана. Проверьте файл и флешку.</small>':'')+'</div><div class="port-actions">'+(p.type.startsWith('USB')?'<button data-read="'+esc(p.id)+'" class="secondary"'+(p.status==='absent'?' disabled':'')+'>Прочитать файл</button>':'')+'<select data-port="'+esc(p.id)+'" aria-label="'+esc(p.label)+': результат"><option value="">Не проверено</option>'+[['ok','ОК'],['problem','Проблема'],['absent','Нет на ноутбуке']].map(([v,t])=>'<option value="'+v+'"'+(p.status===v?' selected':'')+'>'+t+'</option>').join('')+'</select></div></div>').join('');
 $('portgrade').innerHTML=gradeHTML(InputCheck.portReview(portState,$('portConfirmed').checked));renderVerdict();
}
$('portType').innerHTML=InputCheck.types.map(t=>'<option>'+esc(t)+'</option>').join('');
$('portAdd').onclick=()=>{if(InputCheck.addPort(portState,$('portType').value)){$('portConfirmed').checked=false;renderPorts();}};
$('portRows').onchange=e=>{const p=portState.find(x=>x.id===e.target.dataset.port);if(!p||!['','ok','problem','absent'].includes(e.target.value))return;p.status=e.target.value;if(p.status==='absent'){p.readBytes=null;p.readError=false;}renderPorts();};
$('portRows').onclick=e=>{const b=e.target.closest('button[data-read]');if(!b||b.disabled)return;filePortId=b.dataset.read;$('portFile').value='';$('portFile').click();};
$('portFile').onchange=async()=>{
 const p=portState.find(x=>x.id===filePortId),f=$('portFile').files?.[0];filePortId=null;if(!p||!f)return;
 try{const size=Math.min(f.size,65536);const data=await f.slice(0,size).arrayBuffer();if(!size||data.byteLength!==size)throw Error('Пустой файл');if(p.status!=='absent'){p.readBytes=size;p.readError=false;}}
 catch{if(p.status!=='absent'){p.readBytes=null;p.readError=true;}}
 $('portFile').value='';renderPorts();
};
$('portConfirmed').onchange=renderPorts;
async function audioContext(){ac??=new AudioContext();await ac.resume();return ac;}
document.querySelectorAll('[data-channel]').forEach(b=>b.onclick=async()=>{try{const a=await audioContext(),o=a.createOscillator(),gain=a.createGain(),pan=a.createStereoPanner();o.frequency.value=440;pan.pan.value=Number(b.dataset.channel);gain.gain.setValueAtTime(.035,a.currentTime);gain.gain.exponentialRampToValueAtTime(.001,a.currentTime+1.1);o.connect(gain).connect(pan).connect(a.destination);o.start();o.stop(a.currentTime+1.2);}catch(e){$('micstatus').textContent=e.message;}});
function stopMic(){if(mediaStream){mediaStream.getTracks().forEach(t=>t.stop());mediaStream=null;}cancelAnimationFrame(micFrame);$('micmeter').value=0;$('mic').textContent='Микрофон';}
$('mic').onclick=async()=>{if(mediaStream){stopMic();$('micstatus').textContent='Остановлен';return;}try{mediaStream=await navigator.mediaDevices.getUserMedia({audio:true});const a=await audioContext(),source=a.createMediaStreamSource(mediaStream),an=a.createAnalyser();source.connect(an);const dat=new Float32Array(an.fftSize);$('mic').textContent='Стоп микрофон';$('micstatus').textContent='Говорите; запись не ведётся';function tick(){if(!mediaStream)return;an.getFloatTimeDomainData(dat);$('micmeter').value=Math.min(1,Math.sqrt(dat.reduce((s,n)=>s+n*n,0)/dat.length)*5);micFrame=requestAnimationFrame(tick);}tick();}catch(e){stopMic();$('micstatus').textContent='Нет доступа: '+e.message;}};
function stopCam(){if(camStream)camStream.getTracks().forEach(t=>t.stop());camStream=null;$('camview').srcObject=null;$('camview').hidden=true;$('camera').textContent='Камера (предпросмотр)';}
$('camera').onclick=async()=>{if(camStream){stopCam();$('camstatus').textContent='Остановлена';return;}try{camStream=await navigator.mediaDevices.getUserMedia({video:true});$('camview').srcObject=camStream;$('camview').hidden=false;$('camera').textContent='Стоп камера';$('camstatus').textContent='Только локальный предпросмотр; видео не сохраняется';}catch(e){stopCam();$('camstatus').textContent='Нет доступа: '+e.message;}};
const checks=[['Экран','Битые пиксели, полосы, засветы, яркость, мерцание'],['Клавиатура','Все клавиши, подсветка, Fn, Enter, пробел'],['Тачпад и мышь','Клики, прокрутка, жесты'],['Звук','Левый и правый каналы, микрофон, наушники'],['Камера','Изображение и индикатор'],['Порты и Wi-Fi','USB с флешкой, HDMI и зарядка, сеть, Bluetooth'],['Корпус','Петли, винты, следы влаги, трещины, экран при движении крышки'],['Аккумулятор','Проверить несколько минут без зарядки, отсутствие вздутия'],['Под нагрузкой','Нет артефактов, резких выключений, скрежета вентилятора'],['Документы и блокировки','Модель, серийный номер, чек, гарантия, BIOS/BitLocker/учётная запись продавца']];
const marks={};$('checks').innerHTML=checks.map(([a,b],i)=>'<div class="check"><div><b>'+esc(a)+'</b><small>'+esc(b)+'</small></div><div class="opts">'+[['ok','ОК'],['problem','Проблема'],['skip','Не знаю']].map(([v,t])=>'<button data-check="'+i+'" data-value="'+v+'" aria-pressed="false">'+t+'</button>').join('')+'</div></div>').join('');
function setManual(i,value){
 if(!checks[i]||!['ok','problem','skip'].includes(value))return;marks[i]=value;
 for(const x of $('checks').querySelectorAll('[data-check="'+i+'"]')){const active=x.dataset.value===value;x.classList.toggle('chosen',active);x.setAttribute('aria-pressed',String(active));}
 const count=Object.values(marks).filter(x=>x!=='skip').length,problems=Object.values(marks).filter(x=>x==='problem').length;$('score').textContent=count+'/10';$('scorebar').style.width=count*10+'%';$('scoretext').textContent=problems?'Отмечено проблем: '+problems:'Отмечены '+count+' из 10 пунктов.';renderVerdict();
}
$('checks').onclick=e=>{const b=e.target.closest('button[data-check]');if(b)setManual(Number(b.dataset.check),b.dataset.value);};
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function stopGPU(reason='Остановлено'){if(!gpuRun)return;const r=gpuRun;gpuRun=null;cancelAnimationFrame(r.frame);clearTimeout(r.timer);r.gl.deleteProgram(r.program);r.gl.deleteBuffer(r.buffer);$('gpu').disabled=false;$('gpustop').disabled=true;loadButtons(loadRunning);const dur=(performance.now()-r.begin)/1000;$('gpures').textContent=reason+' · '+r.frames+' кадров · '+(r.frames/Math.max(.1,dur)).toFixed(1)+' кадр/с · '+r.renderer;testLog.gpu={reason,frames:r.frames,seconds:dur,renderer:r.renderer};$('gpugrade').innerHTML=gradeHTML(verdictItems().find(x=>x[0]==='GPU / WebGL')[1]);renderVerdict();}
$('gpu').onclick=()=>{if($('cpu').disabled||Power.active(powerTrial)||powerRequest){$('gpures').textContent='Сначала завершите текущую нагрузку или проверку АКБ.';return;}const duration=Number($('gpuSeconds').value)===60?60:15;
 if(duration===60&&(!(lastSensors?.rows||[]).some(x=>x.type==='Temperature'&&/gpu|nvidia/i.test(x.id)&&x.value>0&&x.value<80)||(!Number.isFinite(Date.parse(lastSensors?.timestamp||''))||Date.now()-Date.parse(lastSensors.timestamp)>20000))){$('gpures').textContent='Для 60 секунд сначала обновите доступные температуры GPU (ниже 80°C).';return;}
 if(gpuRun||!confirm('Запустить WebGL-сцену на '+duration+' секунд? Следите за артефактами и температурой.'))return;delete testLog.gpu;$('gpugrade').innerHTML=gradeHTML(unknownGrade());renderVerdict();const canvas=$('gpuCanvas');canvas.width=duration===60?1280:720;canvas.height=duration===60?720:360;canvas.hidden=false;try{const gl=canvas.getContext('webgl',{powerPreference:'high-performance',antialias:false});if(!gl)throw Error('WebGL недоступен');const v=compile(gl,gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}');const f=compile(gl,gl.FRAGMENT_SHADER,'precision mediump float;uniform float t;uniform vec2 size;void main(){vec2 p=(gl_FragCoord.xy-size*.5)/size.y;float a=0.;for(int i=0;i<20;i++){float q=float(i);vec2 c=vec2(sin(t*.45+q*.9),cos(t*.32+q*.7))*.55;float d=length(p-c);a+=.012/max(.017,abs(d-.11-.04*sin(t+q)));}vec3 col=vec3(.04,.12,.19)+a*vec3(.1,.45,.54)+.12*sin(vec3(1.,2.,3.)+t+length(p)*10.);gl_FragColor=vec4(col,1.);}');const p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));gl.deleteShader(v);gl.deleteShader(f);gl.useProgram(p);const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);const a=gl.getAttribLocation(p,'p');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'Адаптер не раскрыт браузером';const r=gpuRun={gl,program:p,buffer:b,renderer,begin:performance.now(),frames:0};$('gpu').disabled=true;$('gpustop').disabled=false;loadButtons(loadRunning);setLive(true);gl.uniform2f(gl.getUniformLocation(p,'size'),canvas.width,canvas.height);const uniform=gl.getUniformLocation(p,'t');function frame(now){if(gpuRun!==r)return;const s=(now-r.begin)/1000;if(s>=duration){stopGPU('Сцена завершена');return;}gl.uniform1f(uniform,s);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);r.frames++;$('gpures').textContent=s.toFixed(1)+' / '+duration+' с · '+renderer;r.frame=requestAnimationFrame(frame);}r.frame=requestAnimationFrame(frame);r.timer=setTimeout(()=>stopGPU('Сцена завершена по таймеру'),duration*1000+500);}catch(e){$('gpures').textContent=e.message;$('gpu').disabled=false;$('gpustop').disabled=true;}};
$('gpustop').onclick=()=>stopGPU();$('gpuCanvas').addEventListener('webglcontextlost',e=>{e.preventDefault();stopGPU('WebGL-контекст потерян, нужна проверка');});
function applyAutoStep(x){
 const data=x.data;if(!data)return;
 if(x.id==='inventory')render(data);
 else if(x.id==='smart')renderSmart(data);
 else if(x.id==='battery')renderBattery(data);
 else if(x.id==='display')renderDisplay(data);
 else if(x.id==='power')renderPower({sample:data,trial:powerTrial,starting:false});
 else if(x.id==='sensors')renderSensorSnapshot(data);
 else if(data.task){
  const task=data.task,group=taskGroup(task.kind||({ram:'ramDeep',cpu:'cpuDeep',compute:'compute',vram:'vram'}[x.id]));
  if(task.kind)testLog[task.kind]=task;
  $(group+'res').textContent=x.detail;$(group+'grade').innerHTML=gradeHTML(group==='compute'?Assessment.compute(task):Assessment.task(task));
  if(group==='compute')showCompute(task);
  if(data.sensors?.rows)renderSensorSnapshot(data.sensors,data.peaks||[]);
 }
}
function renderAuto(run){
 if(!run)return;
 if(autoRunId!==run.id){
  autoRunId=run.id;autoApplied=new Set();for(const k of ['cpu','cpuDeep','ram','ramDeep','compute','vram'])delete testLog[k];
  sensorMax={};sensorMin={};sensorHistory={};lastSensors=null;
 }
 autoState=run;$('autoPanel').hidden=false;
 const done=run.steps.filter(x=>['done','skipped','cancelled'].includes(x.state)).length;
 $('autoCount').textContent=done+'/'+run.steps.length;$('autoProgress').max=run.steps.length;$('autoProgress').value=done;
 $('autoStatus').textContent=run.state==='running'?'Выполняется: '+(run.steps.find(x=>x.id===run.current)?.label||'Подготовка'):run.state==='cancelling'?'Остановка… '+run.reason:run.state==='cancelled'?'Автотест остановлен. '+run.reason:'Автотест завершён.';
 $('autoSteps').innerHTML=run.steps.map((x,i)=>{
  const label=x.state==='running'?'В процессе':x.state==='pending'?'Ожидает':x.state==='skipped'?'Пропущено':x.state==='cancelled'?'Остановлено':Assessment.labels[x.kind]||'Нет данных';
  const peaks=(x.data?.peaks||[]).filter(r=>r.type==='Temperature'&&Number.isFinite(r.max)).map(r=>r.name+': '+r.max.toFixed(1)+' °C').slice(0,8);
  return '<article class="auto-step '+esc(x.state)+'"><span class="auto-number">'+String(i+1).padStart(2,'0')+'</span><div><b>'+esc(x.label)+'</b><p>'+esc(x.detail)+'</p>'+(peaks.length?'<small>Пики: '+esc(peaks.join(' · '))+'</small>':'')+'</div><span class="grade '+esc(x.kind||'unknown')+'">'+esc(label)+'</span></article>';
 }).join('');
 const q=run.summary;const summary=$('autoSummary');summary.hidden=autoActive();
 summary.innerHTML=q?'<article class="mode-summary '+esc(q.kind)+'"><small>ИТОГ АВТОТЕСТА</small><h3>'+esc(q.title)+'</h3><p>'+esc(q.detail)+'</p><div class="advice-counts"><span class="grade info">Получено результатов: '+q.completed+'/'+q.total+'</span><span class="grade warn">Риски: '+q.risks+'</span><span class="grade unknown">Без подтверждения: '+q.missing+'</span></div>'+(run.selectedGPU?'<p>Выбранная GPU: '+esc(run.selectedGPU)+'</p>':'')+'</article>':'';
 $('autoManual').innerHTML=run.manual.map(x=>'<li>'+esc(x)+'</li>').join('');
 $('autoStop').disabled=run.state!=='running';
 for(const x of run.steps)if(x.state==='done'&&x.data&&!autoApplied.has(x.id)){autoApplied.add(x.id);applyAutoStep(x);}
 loadButtons(loadRunning);renderVerdict();
}
async function pollAuto(){
 if(autoPollBusy)return;
 autoPollBusy=true;try{const {run}=await api('auto');if(run)renderAuto(run);}catch(e){if(autoActive())$('autoStatus').textContent='Связь с автотестом потеряна. Нагрузки будут остановлены, если окно не восстановит связь.';}
 finally{autoPollBusy=false;if(!autoActive()&&autoTimer){clearInterval(autoTimer);autoTimer=null;}}
}
function autoPolling(){if(!autoTimer)autoTimer=setInterval(pollAuto,1500);}
async function beginAuto(){
 $('autoPanel').hidden=false;$('autoPanel').scrollIntoView({block:'start'});
 if(autoActive())return;
 if(gpuRun||loadRunning||taskStarting||Power.active(powerTrial)||powerRequest){$('autoStatus').textContent='Сначала завершите текущую нагрузку.';return;}
 if(!confirm('Сохраните работу, подключите штатную зарядку, обеспечьте вентиляцию и получите разрешение владельца ноутбука. Автотест последовательно запустит доступные проверки с контролем температур и питания. Начать?'))return;
 $('autoStart').disabled=true;$('autoStatus').textContent='Запускаю последовательность…';
 try{const {run}=await api('auto/start?confirm=1&gpu='+encodeURIComponent($('expectGPU').value),'POST');renderAuto(run);autoPolling();}
 catch(e){$('autoStatus').textContent=e.message;}finally{loadButtons(loadRunning);}
}
$('autoStartHero').onclick=$('autoStart').onclick=beginAuto;
$('autoStop').onclick=async()=>{try{renderAuto((await api('auto/stop','POST')).run);}catch(e){$('autoStatus').textContent=e.message;}};
$('autoScreen').onclick=()=>{$('screen').scrollIntoView({block:'start'});};
$('autoGuide').onclick=()=>$('guideStart').click();
$('autoExport').onclick=()=>$('exportHtml').click();
$('export').onclick=()=>{const report={app:'LaptopCheck 1.9',autoTest:autoState,display:displayLatest,power:powerSample,powerTrial,purchase:Assessment.purchaseAdvice(verdictItems()),purchaseMode:purchaseResult(),history:sensorHistory,assessments:verdictItems(),smart:smartLatest,minSensors:sensorMin,battery:batteryLatest,time:new Date().toISOString(),hardware:collected,sensors:lastSensors,maxSensors:sensorMax,tests:testLog,guide:guideVisited,keyboard:InputCheck.keyboardSnapshot(keyState,$('keyiso').checked,$('keynum').checked,$('keymanual').value),mouse:{moves:pointerState.moves,zones:[...pointerState.zones],clicks:pointerState.clicks,wheels:pointerState.wheels,drags:pointerState.drags,manual:$('mousemanual').value},ports:{confirmed:$('portConfirmed').checked,rows:portState},expected:expectedSpec(),comparison,checklist:checks.map(([name],i)=>({name,result:marks[i]||'not_checked'})),notes:$('notes').value};const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='LaptopCheck-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
$('exportHtml').onclick=()=>{
 const board=verdictItems().map(([name,g])=>'<tr><th>'+esc(name)+'</th><td>'+esc(g.label||Assessment.labels[g.kind])+'</td><td>'+esc(g.detail)+'</td></tr>').join('');
 const modeResult=purchaseResult();
 const details=[['Автоматическая диагностика',autoState?$('autoStatus').innerText+'\n'+$('autoSteps').innerText+'\n'+$('autoSummary').innerText+'\nРучные проверки:\n'+autoState.manual.join('\n'):'Автотест не проводился.'],['Итог режима перед покупкой',modeResult.title+'\n'+modeResult.detail+'\nПодтверждено: '+modeResult.complete+'/'+modeResult.total+'\n'+modeResult.steps.map(x=>x.title+' — '+stepLabel(x.state)+'\n'+x.requirements.map(q=>q.label+': '+q.detail).join('\n')).join('\n\n')],['Рекомендации перед покупкой',$('purchaseAdvice').innerText],['Характеристики',$('summary').innerText],['Сверка с объявлением',$('compareResult').innerText],['АКБ',$('batterydata').innerText],['Проверка питания',$('powerMetrics').innerText+'\n'+$('powerTrial').innerText+'\n'+$('powerChart').innerText],['Диски',$('diskdata').innerText+'\n'+$('smartStatus').innerText+'\n'+$('smartData').innerText],['Датчики',$('sensorrows').innerText],['Системные ошибки',$('eventsdata').innerText],['CPU',$('cpures').innerText],['RAM',$('ramres').innerText],['GPU',$('gpures').innerText],['GPU FP32 / Vulkan',$('computeres').innerText+'\n'+$('computeStats').innerText+'\n'+$('computegrade').innerText],['VRAM',$('vramres').innerText],['Термотроттлинг',$('throttleGrade').innerText],['Дисплеи и визуальный тест',$('displayStatus').innerText+'\n'+$('displayPanels').innerText+'\n'+$('displayModes').innerText+'\n'+$('pixelstatus').innerText+'\n'+$('pixelgrade').innerText+'\n'+pixelPatterns.map(p=>p.label+': '+({ok:'ОК',problem:'Дефект',skip:'Не знаю'}[pixelMarks[p.id]]||'Не проверено')).join('\n')],['Клавиатура',$('keycount').innerText+'\n'+$('keyMissing').innerText+'\n'+$('keygrade').innerText],['Тачпад / мышь',$('mouseinfo').innerText+'\n'+$('mousegrade').innerText],['Порты и связь',portState.map(p=>p.label+': '+({ok:'ОК',problem:'Проблема',absent:'Нет на ноутбуке'}[p.status]||'Не проверено')+(p.readBytes!=null?' · прочитано: '+p.readBytes+' байт':'')).join('\n')+'\n'+$('portgrade').innerText],['Осмотр',checks.map(([name],i)=>name+': '+({ok:'ОК',problem:'Проблема',skip:'Не знаю'}[marks[i]]||'Не проверено')).join('\n')],['Заметки',$('notes').value]];
 const html='<!doctype html><meta charset="utf-8"><title>LaptopCheck 1.9 — отчёт</title><style>body{font:15px system-ui;max-width:1000px;margin:40px auto;padding:20px;color:#17233a}h1{font-size:30px}h2{border-bottom:1px solid #ccc;padding-bottom:7px}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px;border:1px solid #ccc}th{width:24%}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;background:#f4f6f9;padding:14px}</style><h1>LaptopCheck 1.9 — отчёт</h1><p>'+esc(new Date().toLocaleString('ru-RU'))+'</p><p>Оценки ориентировочные, отсутствие ошибок не гарантирует исправность.</p><table>'+board+'</table>'+details.map(([title,body])=>'<h2>'+esc(title)+'</h2><pre>'+esc(body||'Не проверено')+'</pre>').join('');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));a.download='LaptopCheck-'+new Date().toISOString().slice(0,10)+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
const guideSteps=Purchase.steps;
let guideIndex=0,guideActive=false,guideStarted=false,guideVisited={};
const stateLabels={ready:'Подтверждено',warning:'Внимание',problem:'Проблема',pending:'Не завершено',skipped:'Пропущено'};
const stepLabel=v=>stateLabels[v]||'Не проверено';
const guideGrade=(kind,detail)=>Assessment.result(kind,detail);
function purchaseEvidence(){
 const verdict=new Map(verdictItems()),get=name=>verdict.get(name)||unknownGrade(),d=collected,rows=smartLatest?.rows||[];
 const spec=get('Сверка с объявлением'),specFields=new Set((comparison||[]).map(x=>x.name)),ex=expectedSpec();
 const compareAll=spec.kind==='ok'&&['CPU','GPU','RAM','Накопитель'].every(k=>specFields.has(k))&&!!ex.disk&&!!ex.cpu&&!!ex.gpu&&!!ex.ram;
 const danger=(...gs)=>gs.find(g=>g?.kind==='bad')||gs.find(g=>g?.kind==='warn');
 const storageWarning=danger(get('Накопители / SMART'),...rows);
 const diskCount=(d?.disk||[]).length||d?.storage?.length||0;
 const smartComplete=rows.length>0&&diskCount>0&&rows.length>=diskCount&&!smartLatest.error&&rows.every(x=>x.kind==='ok');
 const hwEvent=get('Системные ошибки'),events=danger(hwEvent)||(!d||d.errors?.general||d.errors?.events||d.errors?.devices?guideGrade('unknown','Журнал событий или устройства прочитаны не полностью.'):hwEvent);
 const gpu=testLog.gpu,webgl=get('GPU / WebGL');
 const ranWebGL=gpu&&/^Сцена завершена(?: по таймеру)?$/.test(gpu.reason)&&gpu.seconds>=14&&gpu.frames>0;
 const actualAdapter=x=>x?.state==='complete'&&typeof x.native?.adapter==='string'?x.native.adapter:'';
 const checkGPU=x=>ex.gpu&&x?(Assessment.compareHardware({gpu:[{Name:x}]}, {gpu:ex.gpu})[0]?.grade||unknownGrade()):unknownGrade();
 const gpuMatchGrades=[checkGPU(actualAdapter(testLog.compute)),checkGPU(actualAdapter(testLog.vram))],gpuRisk=danger(...gpuMatchGrades);
 const panel=displayLatest?.panels?.length===1&&displayLatest.panels[0].preferred?.width&&displayLatest.panels[0].preferred?.height&&displayLatest.panels[0].preferred?.hz?guideGrade('info','Получен предпочтительный режим одного активного дисплея; сравните с объявлением вручную.'):guideGrade('unknown','Нет однозначных данных об одном активном дисплее и его режиме.');
 const sensed=lastSensors?.rows||[],cpuTemp=sensed.some(x=>x.type==='Temperature'&&/^(?:\/)?(?:cpu|intelcpu|amdcpu)(?:\/|$)/i.test(x.id)&&Assessment.temperature(x).kind!=='unknown'),gpuTemp=sensed.some(x=>x.type==='Temperature'&&/^(?:\/)?(?:nvidia|gpu(?:-[a-z]+)?|nvidiagpu|atigpu|intelgpu|amdgpu)(?:\/|$)/i.test(x.id)&&Assessment.temperature(x).kind!=='unknown');
 const tempGrade=get('Температуры · пик'),goodTemps=cpuTemp&&gpuTemp;
 const e={
  spec:danger(spec)|| (compareAll?spec:guideGrade('unknown','Нужна актуальная сверка CPU, GPU, RAM и объёма накопителя.')),
  events,disk:storageWarning||(smartComplete?guideGrade('ok','Детальные SMART-данные получены; известных предупреждений нет.'):get('Накопители / SMART')),
  storageSmart:danger(...rows)|| (smartComplete?guideGrade('ok','SMART без критических показателей по '+rows.length+' обнаруженным устройствам.'):guideGrade('unknown','Детальные сведения не получены для всех обнаруженных накопителей.')),
  battery:get('АКБ'),power:get('Питание / автономность'),
  temperatures:danger(tempGrade)||(goodTemps?guideGrade('ok','Есть идентифицированные датчики CPU и GPU; обнаруженных пороговых предупреждений нет.'):guideGrade('unknown','Датчики температуры CPU или GPU недоступны.')),
  cpu:get('CPU'),cpuDeep:Assessment.task(testLog.cpuDeep),ram:get('RAM'),ramDeep:Assessment.task(testLog.ramDeep),
  webgl:danger(webgl)||(ranWebGL?webgl:guideGrade('unknown','WebGL-сцена не завершилась по таймеру.')),
  compute:get('GPU / Vulkan FP32'),vram:get('VRAM / Vulkan'),gpuMatch:gpuRisk||(gpuMatchGrades.every(g=>g.kind==='ok')?guideGrade('ok','Оба нативных теста выполнены на заявленной модели GPU.'):guideGrade('unknown','Оба нативных теста на указанной GPU ещё не подтверждены.')),
  panel,display:get('Экран · визуальный осмотр'),keyboard:get('Клавиатура'),pointer:get('Тачпад / мышь'),ports:get('Порты и связь')
 };
 for(let i=0;i<checks.length;i++)e['manual'+i]=marks[i]==='ok'?guideGrade('ok','Вы отметили без видимого дефекта.'):marks[i]==='problem'?guideGrade('bad','Вы отметили проблему.'):guideGrade('unknown','Ручная проверка не подтверждена.');
 return e;
}
function purchaseResult(){return Purchase.evaluate(purchaseEvidence(),guideVisited);}
function modeSummary(result,full=false){
 const list=(items,label)=>items.length?'<h4>'+esc(label)+' · '+items.length+'</h4><ul>'+items.map(x=>'<li><b>'+esc(x.label)+'</b>: '+esc(x.detail)+'</li>').join('')+'</ul>':'';
 return '<article class="mode-summary '+esc(result.kind)+'"><small>ИТОГ ПРОВЕРКИ ПЕРЕД ПОКУПКОЙ</small><h3>'+esc(result.title)+'</h3><p>'+esc(result.detail)+'</p><div class="advice-counts"><span class="grade ok">Подтверждено этапов: '+result.complete+'/'+result.total+'</span><span class="grade '+(result.risks.length?'warn':'info')+'">Риски: '+result.risks.length+'</span><span class="grade unknown">Без подтверждения: '+result.missing.length+'</span></div>'+(full?list(result.risks,'Что выяснить перед оплатой')+list(result.missing,'Что ещё не проверено'):'')+'</article>';
}
function guideBusy(){return autoActive()||loadRunning||taskStarting||!!gpuRun||Power.active(powerTrial)||powerRequest;}
function updateGuide(){
 if(!guideStarted)return;
 const r=purchaseResult(),summary=$('purchaseModeSummary');summary.hidden=false;summary.innerHTML=modeSummary(r);
 if(!guideActive)return;
 const final=guideIndex>=guideSteps.length,s=guideSteps[guideIndex],step=r.steps[guideIndex],busy=guideBusy();
 $('guideTitle').textContent=final?'Итог · решение перед покупкой':(guideIndex+1)+' / '+guideSteps.length+' · '+s.title;
 $('guideProgress').textContent=r.complete+'/'+r.total;$('guideProgressBar').max=r.total;$('guideProgressBar').value=r.complete;
 $('guideProgressText').textContent='Риски: '+r.risks.length+' · без подтверждения: '+r.missing.length+' показателей';
 $('guideTrack').innerHTML=r.steps.map((x,i)=>'<button data-guide-step="'+i+'" class="step-button '+x.state+(guideIndex===i?' current':'')+'"'+(busy?' disabled':'')+'><span>'+String(i+1).padStart(2,'0')+'</span><b>'+esc(x.title)+'</b><small>'+esc(stepLabel(x.state))+'</small></button>').join('');
 $('guideInfo').hidden=final;$('guideStatus').hidden=final;$('guideEvidence').hidden=final;$('guideManual').hidden=final;$('guideActions').hidden=final;$('guideFinal').hidden=!final;
 if(final){$('guideFinal').innerHTML=modeSummary(r,true)+'<div class="actions"><button data-guide-export="html" class="primary">Сохранить HTML-отчёт</button><button data-guide-export="json" class="secondary">Сохранить JSON</button></div>';}
 else{
  $('guideInfo').textContent=s.description;
  $('guideStatus').innerHTML='<span class="grade '+({ready:'ok',problem:'bad',warning:'warn',pending:'unknown',skipped:'unknown'}[step.state])+'">'+esc(stepLabel(step.state))+'</span>'+(busy?'<p class="muted">Идёт проверка. Дождитесь окончания или остановите её в соответствующем разделе.</p>':'');
  $('guideEvidence').innerHTML=step.requirements.map(x=>'<div class="guide-requirement"><div><b>'+esc(x.label)+'</b><p>'+esc(x.detail)+'</p></div><span class="grade '+esc(x.kind)+'">'+esc(Assessment.labels[x.kind])+'</span></div>').join('');
  $('guideManual').innerHTML=(s.manual||[]).map(i=>'<div class="guide-manual-row"><div><b>'+esc(checks[i][0])+'</b><small>'+esc(checks[i][1])+'</small></div><div class="opts">'+[['ok','ОК'],['problem','Проблема'],['skip','Не знаю']].map(([v,t])=>'<button data-guide-manual="'+i+'" data-value="'+v+'" aria-pressed="'+(marks[i]===v)+'" class="'+(marks[i]===v?'chosen':'')+'">'+t+'</button>').join('')+'</div></div>').join('');
  $('guideActions').innerHTML=s.actions.map((x,i)=>'<button class="'+(i===0?'primary':'secondary')+'" data-guide-action="'+i+'">'+esc(x.label)+'</button>').join('');
 }
 $('guidePrev').disabled=guideIndex===0||busy;$('guideShowResult').disabled=busy;$('guideShowResult').hidden=final;
 const pending=!final&&step.state==='pending'||!final&&step.state==='skipped';
 $('guideNext').disabled=busy||pending;$('guideDockNext').disabled=busy||pending;
 $('guideNext').textContent=final?'Завершить':guideIndex===guideSteps.length-1?'Показать итог':'Далее';
 $('guideDockNext').textContent=$('guideNext').textContent;
 $('guideSkip').disabled=busy||final;$('guideDockSkip').disabled=busy||final;$('guideSkip').hidden=final;$('guideDockSkip').hidden=final;
 $('guideDockText').textContent=final?'Итог · '+r.complete+'/'+r.total:'Этап '+(guideIndex+1)+'/'+guideSteps.length+' · '+s.title+' · '+stepLabel(step.state);
}
function closeGuide(){guideActive=false;$('guide').hidden=$('guideDock').hidden=true;document.body.classList.remove('guide-on');$('guideStart').textContent='Продолжить «Перед покупкой»';}
function guideMove(kind){
 if(guideBusy())return;if(guideIndex>=guideSteps.length){closeGuide();$('verdict').scrollIntoView({block:'start'});return;}
 const s=guideSteps[guideIndex],status=purchaseResult().steps[guideIndex].state;
 if(kind==='next'&&['pending','skipped'].includes(status))return;
 guideVisited[s.id]=kind;guideIndex++;updateGuide();$('guide').scrollIntoView({block:'start'});
}
$('guideStart').onclick=()=>{guideStarted=true;guideActive=true;$('guide').hidden=$('guideDock').hidden=false;document.body.classList.add('guide-on');updateGuide();$('guide').scrollIntoView({block:'start'});};
$('guideClose').onclick=closeGuide;
$('guidePrev').onclick=()=>{if(!guideBusy()){guideIndex=Math.max(0,guideIndex-1);updateGuide();}};
$('guideNext').onclick=$('guideDockNext').onclick=()=>guideMove('next');
$('guideSkip').onclick=$('guideDockSkip').onclick=()=>guideMove('skip');
$('guideHome').onclick=()=>$('guide').scrollIntoView({block:'start'});
$('guideShowResult').onclick=()=>{if(!guideBusy()){guideIndex=guideSteps.length;updateGuide();$('guide').scrollIntoView({block:'start'});}};
$('guideTrack').onclick=e=>{const b=e.target.closest('button[data-guide-step]');if(!b||guideBusy())return;const i=Number(b.dataset.guideStep);if(i>=0&&i<guideSteps.length){guideIndex=i;updateGuide();}};
$('guideManual').onclick=e=>{const b=e.target.closest('button[data-guide-manual]');if(b)setManual(Number(b.dataset.guideManual),b.dataset.value);};
$('guideActions').onclick=e=>{
 const b=e.target.closest('button[data-guide-action]'),action=guideSteps[guideIndex]?.actions[Number(b?.dataset.guideAction)];if(!action)return;
 if(['cpuDeep','gpu'].includes(action.button)&&purchaseEvidence().temperatures.kind!=='ok'){$('sensors').scrollIntoView({block:'start'});$('sensorstatus').textContent='Для режима перед покупкой сначала подтвердите доступность температур CPU и GPU и отсутствие пороговых предупреждений.';return;}
 $(action.section)?.scrollIntoView({block:'center'});if(action.button&&!$(action.button).disabled)$(action.button).click();updateGuide();
};
$('guideFinal').onclick=e=>{const b=e.target.closest('button[data-guide-export]');if(b)$(b.dataset.guideExport==='html'?'exportHtml':'export').click();};
buildKeyboard();mouseInfo();renderPorts();renderVerdict();renderTrend();
api('auto').then(({run})=>{if(run){renderAuto(run);if(autoActive())autoPolling();}}).catch(()=>{});
async function exit(){if(!confirm('Закрыть диагностику? Несохранённые результаты будут потеряны.'))return;stopGPU();stopMic();stopCam();setLive(false);clearInterval(taskTimer);try{await api('exit','POST');}catch{}document.body.textContent='Диагностика завершена. Закройте вкладку.';}
$('exit').onclick=$('exit2').onclick=exit;
window.addEventListener('pagehide',()=>{stopGPU();stopMic();stopCam();fetch('/api/stop',{method:'POST',headers:{'X-Check-Token':token},keepalive:true}).catch(()=>{});});
