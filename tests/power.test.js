const {test}=require('node:test'),a=require('node:assert/strict'),P=require('../app/power.js');
const s=(t,ac='Online',percent=70,rate=-12000,rest={})=>P.normalize({powerLine:ac,windowsPercent:percent,present:true,critical:false,status:ac==='Offline'?'Discharging':'Charging',rate,remaining:35000,full:50000,...rest},t);
test('unknowns and sentinel values do not become zero or healthy',()=>{
 const d=P.normalize({powerLine:'Unknown',windowsPercent:255,remaining:4294967295,full:0,rate:null,Voltage:0,estimatedSeconds:-1},0);
 a.equal(d.ac,'unknown');a.equal(d.percent,null);a.equal(d.remaining,null);a.equal(d.rate,null);a.equal(d.estimatedSeconds,null);
 a.equal(P.normalize({powerLine:'Online',present:false,windowsPercent:100,remaining:100,full:100},0).percent,null);
 a.equal(P.normalize({powerLine:'Offline',present:true,remaining:24000,full:30000},0).percent,80);
});
test('start requires seen AC, actual battery, saved charge above 35%',()=>{
 for(const bad of [s(0,'Offline'),s(0,'Online',34),s(0,'Online',70,0,{present:false}),s(0,'Unknown')])a.throws(()=>P.begin(bad,120,0));
});
test('full safe switching test with median draw and reconnect',()=>{
 let t=P.begin(s(0),120,0);a.equal(t.state,'waiting_unplug');
 t=P.step(t,s(5000,'Offline'),5000);a.equal(t.state,'observing');
 for(let i=1;i<=24;i++)t=P.step(t,s(5000+i*5000,'Offline',70-Math.floor(i/12),-12000,{remaining:35000-i*16}),5000+i*5000);
 a.equal(t.state,'waiting_reconnect');a.equal(t.summary.observedSeconds,120);a.equal(t.summary.drop,2);a.equal(t.summary.medianWatts,12);a.ok(t.summary.hoursAtRate>2);
 t=P.step(t,s(130000,'Online',68,15000),130000);a.equal(t.state,'complete');a.equal(t.grade,'ok');
});
test('early reconnection, lost samples, low charge, and big drop handled conservatively',()=>{
 let t=P.step(P.begin(s(0),120,0),s(5000,'Offline'),5000);
 a.equal(P.step(t,s(10000,'Online'),10000).state,'incomplete');
 a.equal(P.step(t,s(30000,'Offline'),30000).state,'incomplete');
 a.equal(P.step(t,s(10000,'Offline',20),10000).state,'warning');
 let q=t;for(let i=1;i<=24;i++)q=P.step(q,s(5000+i*5000,'Offline',70-Math.floor(i/2)),5000+i*5000);
 a.equal(q.state,'waiting_reconnect');q=P.step(q,s(130000,'Online',58,5000),130000);a.equal(q.state,'complete');a.equal(q.grade,'warn');
});
test('timeout stops waiting and no reconnect is incomplete, not good',()=>{
 let t=P.begin(s(0),120,0);a.equal(P.step(t,s(61000),61000).state,'incomplete');
 t=P.step(P.begin(s(0),120,0),s(5000,'Offline'),5000);
 for(let i=1;i<=24;i++)t=P.step(t,s(5000+i*5000,'Offline',68),5000+i*5000);
 a.equal(P.step(t,s(190000,'Offline',67),190000).state,'incomplete');
});
test('conflicting no-battery flags cannot authorize an unplug test',()=>{
 const d=P.normalize({powerLine:'Online',present:true,status:'NotPresent',windowsPercent:70},0);a.equal(d.present,null);a.throws(()=>P.begin(d,120,0));
});
