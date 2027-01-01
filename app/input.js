'use strict';
(function(root,factory){const I=factory();if(typeof module==='object'&&module.exports)module.exports=I;else root.InputCheck=I;})(globalThis,()=>{
 const rows=[
  [['Escape','Esc'],...Array.from({length:12},(_,i)=>['F'+(i+1),'F'+(i+1)]),['Delete','Del']],
  [['Backquote','` / Ё'],...Array.from({length:10},(_,i)=>['Digit'+((i+1)%10),String((i+1)%10)]),['Minus','-'],['Equal','='],['Backspace','Backspace',2]],
  [['Tab','Tab',1.5],...Array.from('QWERTYUIOP',(v,i)=>['Key'+v,v+' / '+'ЙЦУКЕНГШЩЗ'[i]]),['BracketLeft','[ / Х'],['BracketRight','] / Ъ'],['Backslash','\\',1.5]],
  [['CapsLock','Caps',1.75],...Array.from('ASDFGHJKL',(v,i)=>['Key'+v,v+' / '+'ФЫВАПРОЛД'[i]]),['Semicolon','; / Ж'],['Quote',"' / Э"],['Enter','Enter',2.25]],
  [['ShiftLeft','Shift L',2],['IntlBackslash','<>'],...Array.from('ZXCVBNM',(v,i)=>['Key'+v,v+' / '+'ЯЧСМИТЬ'[i]]),['Comma',', / Б'],['Period','. / Ю'],['Slash','/'],['ShiftRight','Shift R',2]],
  [['ControlLeft','Ctrl L',1.4],['MetaLeft','Win L',1.2],['AltLeft','Alt L',1.2],['Space','Пробел',5],['AltRight','Alt R',1.2],['MetaRight','Win R',1.2],['ContextMenu','Menu',1.2],['ControlRight','Ctrl R',1.4]],
  [['Home','Home'],['PageUp','PgUp'],['PageDown','PgDn'],['End','End'],['Insert','Ins'],['PrintScreen','PrtSc'],['Pause','Pause'],['ArrowLeft','←'],['ArrowUp','↑'],['ArrowDown','↓'],['ArrowRight','→']]
 ];
 const numpad=[
  [['NumLock','Num'],['NumpadDivide','/'],['NumpadMultiply','*'],['NumpadSubtract','−']],
  [['Numpad7','7'],['Numpad8','8'],['Numpad9','9'],['NumpadAdd','+']],
  [['Numpad4','4'],['Numpad5','5'],['Numpad6','6']],
  [['Numpad1','1'],['Numpad2','2'],['Numpad3','3'],['NumpadEnter','Enter']],
  [['Numpad0','0',2],['NumpadDecimal','.']]
 ];
 const optional=new Set(['MetaLeft','MetaRight','ContextMenu','Home','End','PageUp','PageDown','Insert','PrintScreen','Pause','Delete',...Array.from({length:12},(_,i)=>'F'+(i+1))]);
 function expected(iso=false,num=false){return rows.flat().map(x=>x[0]).filter(c=>!optional.has(c)&&(iso||c!=='IntlBackslash')).concat(num?numpad.flat().map(x=>x[0]):[]);}
 const valid=c=>typeof c==='string'&&/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(c)&&!['Unidentified','Process'].includes(c);
 function keyboard(){return {seen:new Set(),released:new Set(),held:new Set(),presses:Object.create(null),peak:0,repeat:0};}
 function keyDown(s,code,repeat=false){
  if(!valid(code))return;
  if(repeat||s.held.has(code)){s.repeat++;return;}
  if(s.seen.size>=200&&!s.seen.has(code))return;
  s.seen.add(code);s.held.add(code);s.presses[code]=(s.presses[code]||0)+1;s.peak=Math.max(s.peak,s.held.size);
 }
 function keyUp(s,code){if(s.held.delete(code))s.released.add(code);}
 function clearHeld(s){s.held.clear();}
 function keyboardReview(s,iso,num,manual){
  const wanted=expected(iso,num),completed=wanted.filter(k=>s.released.has(k)).length;
  if(manual==='problem')return {kind:'bad',detail:'Вы отметили неисправность клавиатуры. Уточните конкретную клавишу и стоимость замены.'};
  if(completed===wanted.length&&manual==='ok')return {kind:'ok',detail:'Основные клавиши выбранной раскладки нажаты и отпущены; дополнительные функции подтверждены вручную.'};
  return {kind:'unknown',detail:'Проверено полных нажатий основных клавиш: '+completed+'/'+wanted.length+'. Системные и дополнительные клавиши проверяются отдельно.'};
 }
 function keyboardSnapshot(s,iso,num,manual){const wanted=expected(iso,num);return {iso,num,manual,pressed:[...s.seen],released:[...s.released],presses:{...s.presses},peak:s.peak,repeat:s.repeat,missing:wanted.filter(k=>!s.released.has(k))};}
 function pointer(){return {moves:0,zones:new Set(),clicks:Object.create(null),wheels:{x:0,y:0},drags:0,downAt:null};}
 function move(s,x,y){if(![x,y].every(Number.isFinite)||x<0||x>1||y<0||y>1)return;
  s.moves++;s.zones.add(Math.min(2,Math.floor(x*3))+','+Math.min(2,Math.floor(y*3)));if(s.downAt&&s.downAt.button===0&&Math.hypot(x-s.downAt.x,y-s.downAt.y)>.05)s.downAt.drag=true;
 }
 function down(s,button,x,y){if([0,1,2,3,4].includes(button)&&Number.isFinite(x)&&Number.isFinite(y))s.downAt={button,x,y,drag:false};}
 function up(s,button){if(!s.downAt||s.downAt.button!==button)return;s.clicks[button]=(s.clicks[button]||0)+1;if(s.downAt.drag)s.drags++;s.downAt=null;}
 function cancel(s){s.downAt=null;}
 function wheel(s,x,y){if(Number.isFinite(x)&&x!==0)s.wheels.x++;if(Number.isFinite(y)&&y!==0)s.wheels.y++;}
 function pointerReview(s,manual){
  if(manual==='problem')return {kind:'bad',detail:'Вы отметили проблему с указателем, тачпадом или кнопками.'};
  if(manual==='ok'&&s.zones.size===9&&s.clicks[0]&&s.clicks[2]&&s.wheels.y&&s.drags)return {kind:'ok',detail:'Наблюдались движение по всей сетке, два клика, прокрутка и перетаскивание; жесты подтверждены вручную. Источник указателя браузер не определяет.'};
  return {kind:'unknown',detail:'Посещено зон: '+s.zones.size+'/9. Нужны левый и правый клик, вертикальная прокрутка, перетаскивание и ручная оценка.'};
 }
 const types=['USB-A','USB-C','HDMI','DisplayPort/miniDP','Аудио 3,5 мм','Картридер','Ethernet','Разъём питания','Wi-Fi','Bluetooth'];
 function ports(){return types.map(type=>({type,id:type+'-1',label:type+(type.startsWith('USB')?' 1':''),status:'',readBytes:null}));}
 function addPort(list,type){if(!types.includes(type)||list.length>=30)return null;const n=list.filter(p=>p.type===type).length+1,p={type,id:type+'-'+n,label:type+' '+n,status:'',readBytes:null};list.push(p);return p;}
 function portReview(list,inventory=false){const problems=list.filter(p=>p.status==='problem').length,ok=list.filter(p=>p.status==='ok').length;
  if(problems)return {kind:'bad',detail:'Отмечены неисправные разъёмы/интерфейсы: '+problems+'.'};
  if(inventory&&ok>0&&list.every(p=>p.status==='ok'||p.status==='absent'))return {kind:'ok',detail:'Все указанные присутствующие интерфейсы отмечены вами ОК ('+ok+').'};
  return {kind:'unknown',detail:'Отмечено исправными: '+ok+'. Подтвердите полный список разъёмов и проверьте оставшиеся.'};
 }
 return {rows,numpad,optional,expected,keyboard,keyDown,keyUp,clearHeld,keyboardReview,keyboardSnapshot,pointer,move,down,up,cancel,wheel,pointerReview,types,ports,addPort,portReview};
});
