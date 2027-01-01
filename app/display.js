'use strict';
(function(root,factory){const D=factory();if(typeof module==='object'&&module.exports)module.exports=D;else root.DisplayCheck=D;})(globalThis,()=>{
 const patterns=[
  {id:'white',label:'Белый',hint:'Тёмные точки, пятна, желтизна'},
  {id:'black',label:'Чёрный',hint:'Светящиеся точки и сильные засветы по краям'},
  {id:'red',label:'Красный',hint:'Точки другого цвета, неработающие субпиксели'},
  {id:'green',label:'Зелёный',hint:'Точки другого цвета, неработающие субпиксели'},
  {id:'blue',label:'Синий',hint:'Точки другого цвета, неработающие субпиксели'},
  {id:'gray',label:'Серый',hint:'Неравномерность, выгорание, следы изображения'},
  {id:'darkgray',label:'Тёмно-серый',hint:'Пятна, полосы, неравномерная подсветка'},
  {id:'gradient',label:'Градации яркости',hint:'Резкие ступени, цветные полосы, потеря деталей'},
  {id:'grid',label:'Сетка',hint:'Пропадающие линии, искривление, артефакты'}
 ];
 const arr=x=>Array.isArray(x)?x:[];
 const str=x=>typeof x==='string'?x.trim().slice(0,120):'';
 const number=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max?x:null;
 const conn={0:'VGA',4:'DVI',5:'HDMI',6:'LVDS / DSI',10:'DisplayPort',11:'eDP · встроенный',12:'UDI внешний',13:'UDI встроенный',15:'Miracast',16:'Проводной непрямой',2147483648:'Внутреннее подключение'};
 function mode(m){
  if(!m||m.interlaced!==false)return null;
  const width=number(m.width,1,16384),height=number(m.height,1,16384);
  const n=number(m.numerator,1,65535),d=number(m.denominator,1,65535),hz=n&&d?number(n/d,10,1000):null;
  return width&&height?{width,height,hz:hz===null?null:Math.round(hz*100)/100}:null;
 }
 function normalize(raw){
  const panels=arr(raw?.panels).slice(0,16).filter(p=>p&&typeof p==='object').map(p=>{
   const w=number(p.widthCm,1,255),h=number(p.heightCm,1,255),modes=arr(p.modes).slice(0,256).map(mode);
   const i=number(p.preferredIndex,0,modes.length-1),preferred=Number.isInteger(i)?modes[i]:null;
   const listedHz=preferred?[...new Set(modes.filter(m=>m&&m.width===preferred.width&&m.height===preferred.height&&m.hz!==null).map(m=>m.hz))].sort((a,b)=>a-b):[];
   return {name:str(p.name),manufacturer:str(p.manufacturer),product:str(p.product),connection:conn[p.connection]||'Не определён',inches:w&&h?Math.round(Math.hypot(w,h)/2.54*10)/10:null,preferred,listedHz,modeCount:modes.filter(Boolean).length};
  });
  const controllers=arr(raw?.controllers).slice(0,16).filter(c=>c&&typeof c==='object').map(c=>({name:str(c.name),width:number(c.width,1,16384),height:number(c.height,1,16384),hz:number(c.hz,10,1000)}));
  return {panels,controllers,errors:arr(raw?.errors).filter(x=>typeof x==='string').slice(0,8).map(x=>x.slice(0,240))};
 }
 function review(log){
  const visited=new Set(arr(log?.visited)),full=new Set(arr(log?.full)),marks=log?.marks||{};
  const bad=patterns.filter(p=>visited.has(p.id)&&marks[p.id]==='problem').length;
  const ok=patterns.filter(p=>visited.has(p.id)&&full.has(p.id)&&marks[p.id]==='ok').length;
  if(bad)return {kind:'bad',detail:'Вы отметили дефекты на '+bad+' из '+patterns.length+' тестовых изображений. Уточните причину и стоимость ремонта.'};
  if(ok===patterns.length)return {kind:'ok',detail:'Все '+ok+' изображений осмотрены в полноэкранном режиме и отмечены вами без видимых дефектов. Это не измерение матрицы.'};
  return {kind:'unknown',detail:'Полноэкранно осмотрено и отмечено без дефектов: '+ok+'/'+patterns.length+'. Сам просмотр не подтверждает исправность.'};
 }
 return {patterns,normalize,review};
});
