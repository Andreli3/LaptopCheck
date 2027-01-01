'use strict';
(function(root,factory){const P=factory();if(typeof module==='object'&&module.exports)module.exports=P;else root.Purchase=P;})(globalThis,()=>{
 const req=(id,label,info=false)=>({id,label,info});
 const manual=(i,label)=>req('manual'+i,label);
 const steps=[
 {id:'inspect',title:'Корпус и документы',description:'Сначала осмотрите ноутбук без нагрузки. Сверьте модель, документы и право продавца распоряжаться устройством. Уточните блокировки, повреждения, петли и следы жидкости.',actions:[{label:'Открыть чек-лист',section:'checklist'}],manual:[6,9],requirements:[manual(6,'Корпус, петли, крышка'),manual(9,'Документы и блокировки')]},
 {id:'spec',title:'Сверка с объявлением',description:'Запишите CPU, GPU, RAM, объём SSD/HDD и заявленный тип. Считайте конфигурацию и нажмите «Сравнить». Смотрите на каждый параметр, а не только на название ноутбука.',actions:[{label:'Считать характеристики',section:'hardware',button:'scan'},{label:'Открыть сверку',section:'compareResult'}],requirements:[req('spec','Совпадение всех основных характеристик'),req('events','Системные ошибки и драйверы',true)]},
 {id:'storage',title:'Накопители',description:'Прочитайте расширенный SMART. Критические ошибки, ошибки чтения или износ требуют пояснения продавца. Не проверяйте диск записью или форматированием.',actions:[{label:'Прочитать SMART',section:'smartOnly',button:'smartOnly'}],requirements:[req('disk','Предупреждения Windows и SMART'),req('storageSmart','Детальные SMART-данные всех обнаруженных дисков')]},
 {id:'battery',title:'АКБ и зарядка',description:'Считайте ёмкость, износ и циклы. С разрешения владельца проверьте переход на батарею на 2 минуты, затем снова подключите зарядку. Сохраните работу заранее; не запускайте нагрузку.',actions:[{label:'Считать АКБ',section:'battery-panel',button:'batteryOnly'},{label:'Проверить переход питания',section:'powerPanel',button:'powerStart'}],manual:[7],requirements:[req('battery','Здоровье батареи'),req('power','Подтверждённое переключение питания'),manual(7,'АКБ, отсутствие вздутия')]},
 {id:'sensors',title:'Температуры и охлаждение',description:'Поставьте ноутбук на твёрдую поверхность, подключите штатную зарядку, проверьте вентиляцию. Сначала получите датчики CPU/GPU. Если температуры не видны, откройте дополнительный монитор; тяжёлую нагрузку не запускайте вслепую.',actions:[{label:'Обновить датчики',section:'sensors',button:'refreshSensors'},{label:'Дополнительный монитор',section:'sensors',button:'openMonitor'}],requirements:[req('temperatures','Доступные температуры CPU/GPU, пики и троттлинг')]},
 {id:'cpu',title:'CPU под нагрузкой',description:'С доступными датчиками запустите 60 секунд умеренной нагрузки. Дождитесь результата. При резком перегреве, шуме, зависании или артефактах сразу остановите тест.',actions:[{label:'Проверить CPU · 60 с',section:'load',button:'cpuDeep'}],requirements:[req('cpu','Все зарегистрированные CPU-тесты'),req('cpuDeep','Завершённый 60-секундный CPU-тест')]},
 {id:'ram',title:'Оперативная память',description:'Запустите расширенную проверку доступного блока до 512 МиБ. Это выявляет часть ошибок, но не заменяет полную загрузочную диагностику RAM.',actions:[{label:'Расширенная проверка RAM',section:'load',button:'ramDeep'}],requirements:[req('ram','Все зарегистрированные RAM-тесты'),req('ramDeep','Расширенный тест RAM')]},
 {id:'gpu',title:'Видеокарта и нагрев',description:'Выберите фактический адаптер продавца. Проверьте WebGL, FP32 Vulkan и часть видеопамяти. Убедитесь, что измерения относятся к нужной GPU; остановите тест при перегреве или артефактах.',actions:[{label:'WebGL-сцена',section:'gpu',button:'gpu'},{label:'Список Vulkan-адаптеров',section:'computePanel',button:'computeList'},{label:'Открыть FP32',section:'computePanel'},{label:'Открыть тест VRAM',section:'vramPanel'}],manual:[8],requirements:[req('webgl','Завершённая WebGL-сцена',true),req('compute','Нативные FP32-проходы',true),req('vram','Тест части видеопамяти'),req('gpuMatch','Нативные тесты на заявленной GPU'),manual(8,'Работа под нагрузкой без замеченных дефектов')]},
 {id:'display',title:'Экран',description:'Отключите внешний экран. Считайте данные матрицы, осмотрите девять изображений в полном экране. Проверьте заявленные разрешение/частоту в Windows и при движении крышки.',actions:[{label:'Считать дисплей',section:'displayRefresh',button:'displayRefresh'},{label:'9 визуальных тестов',section:'pixels',button:'pixels'}],manual:[0],requirements:[req('panel','Сведения об активном дисплее',true),req('display','Девять проверенных изображений'),manual(0,'Экран, яркость, мерцание')]},
 {id:'input',title:'Клавиатура и тачпад',description:'Проверьте основные клавиши на карте, Fn и подсветку вручную. Отключите внешнюю мышь, проверьте все девять зон тачпада, клики, прокрутку и перетаскивание.',actions:[{label:'Карта клавиш',section:'keyStart',button:'keyStart'},{label:'Проверка тачпада',section:'toucharea'}],manual:[1,2],requirements:[req('keyboard','Клавиатура: нажатие и отпускание'),req('pointer','Тачпад и кнопки'),manual(1,'Дополнительные клавиши'),manual(2,'Жесты и плавность')]},
 {id:'ports',title:'Разъёмы и связь',description:'Добавьте каждый физический разъём. Проверьте USB с флешкой, видео/звук, сеть и Bluetooth. Отметьте отсутствующие порты и подтвердите полный список.',actions:[{label:'Проверить разъёмы',section:'portRows'}],manual:[5],requirements:[req('ports','Все заявленные физические разъёмы'),manual(5,'Порты, сеть, зарядка')]},
 {id:'media',title:'Динамики, микрофон, камера',description:'Прослушайте оба канала, проверьте голос по индикатору и изображение камеры. Запись не ведётся. Проверьте звук в наушниках, если порт есть.',actions:[{label:'Открыть звук и камеру',section:'mic'}],manual:[3,4],requirements:[manual(3,'Звук, микрофон и наушники'),manual(4,'Камера и индикатор')]}
 ];
 const known=new Set(['ok','warn','bad','unknown','info']);
 function evaluate(evidence={},visited={}){
  const risks=[],missing=[];
  const measured=steps.map(s=>{
   const requirements=s.requirements.map(r=>{
    const v=evidence[r.id],kind=known.has(v?.kind)?v.kind:'unknown';
    const good=kind==='ok'||kind==='info'&&r.info;
    const entry={id:r.id,label:r.label,kind:good?kind:kind==='info'?'unknown':kind,detail:typeof v?.detail==='string'?v.detail:'Нет подтверждённых данных.'};
    if(kind==='bad'||kind==='warn')risks.push({...entry,step:s.id});
    else if(!good)missing.push({...entry,step:s.id});
    return entry;
   });
   const bad=requirements.some(r=>r.kind==='bad'),warn=requirements.some(r=>r.kind==='warn'),pending=requirements.some(r=>r.kind==='unknown');
   return {id:s.id,title:s.title,state:bad?'problem':warn?'warning':pending?(visited[s.id]==='skip'?'skipped':'pending'):'ready',requirements};
  });
  const bad=risks.some(x=>x.kind==='bad'),warn=risks.length>0,complete=measured.filter(s=>s.state==='ready').length;
  return {kind:bad?'bad':warn?'warn':missing.length?'unknown':'ok',
   title:bad?'Есть серьёзные риски':warn?'Есть риски, нужна дополнительная проверка':missing.length?'Недостаточно данных':'Можно рассматривать покупку',
   detail:bad?'Не оплачивайте ноутбук, пока не выясните причины и возможную стоимость ремонта.':warn?'Разберитесь с предупреждениями и уточните цену ремонта или обслуживания; решение принимать рано.':missing.length?'Отсутствующие показания и пропущенные проверки не подтверждают исправность.':'В указанных проверках не выявлены тревожные признаки. Это не гарантия исправности или рекомендации купить по любой цене.',
   complete,total:steps.length,steps:measured,risks,missing};
 }
 return {steps,evaluate};
});
