const {test}=require('node:test'),a=require('node:assert/strict'),D=require('../app/display.js');
const mode=(w,h,n,d=1,interlaced=false)=>({width:w,height:h,numerator:n,denominator:d,interlaced});
test('monitor data identifies connection, size and advertised same-resolution rates',()=>{
 const r=D.normalize({panels:[{name:'B156',manufacturer:'AUO',product:'1234',connection:11,widthCm:34,heightCm:19,preferredIndex:0,modes:[mode(1920,1080,144),mode(1920,1080,60),mode(1280,720,240)]}],controllers:[{name:'Intel',width:1920,height:1080,hz:60}]});
 a.equal(r.panels[0].connection,'eDP · встроенный');a.equal(r.panels[0].inches,15.3);a.equal(r.panels[0].preferred.hz,144);a.deepEqual(r.panels[0].listedHz,[60,144]);a.equal(r.controllers[0].hz,60);
});
test('unknowns and invalid EDID values are not interpreted as valid or native mode',()=>{
 const p=D.normalize({panels:[{connection:null,widthCm:0,heightCm:20,preferredIndex:65535,modes:[mode(1920,1080,60,0),mode(1920,1080,60,1,true)]}],controllers:[{width:1920,height:1080,hz:4294967295}]}).panels[0];
 a.equal(p.inches,null);a.equal(p.preferred,null);a.deepEqual(p.listedHz,[]);a.equal(p.connection,'Не определён');
 a.equal(D.normalize({controllers:[{width:1920,height:1080,hz:0}]}).controllers[0].hz,null);
 a.deepEqual(D.normalize(null).panels,[]);
});
test('review does not count unvisited or windowed patterns as passed',()=>{
 const v=D.patterns.map(x=>x.id), marks=Object.fromEntries(v.map(x=>[x,'ok']));
 a.equal(D.review({visited:v,full:[],marks}).kind,'unknown');
 a.equal(D.review({visited:v,full:v,marks}).kind,'ok');
 a.equal(D.review({visited:v,full:v,marks:{...marks,black:'problem'}}).kind,'bad');
 a.equal(D.review({visited:[],full:[],marks:{black:'problem'}}).kind,'unknown');
 a.equal(D.review({visited:v,full:v,marks:{...marks,black:'skip'}}).kind,'unknown');
});
test('multiple displays are not merged or matched to video controller',()=>{
 const r=D.normalize({panels:[{name:'A',connection:5},{name:'B',connection:2147483648}],controllers:[{name:'GPU',width:1920,height:1080,hz:120}]});
 a.equal(r.panels.length,2);a.equal(r.panels[1].connection,'Внутреннее подключение');a.equal(r.panels[0].preferred,null);a.equal(r.controllers[0].hz,120);
});
