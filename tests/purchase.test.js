const {test}=require('node:test'),a=require('node:assert/strict'),P=require('../app/purchase.js');
const all=()=>Object.fromEntries(P.steps.flatMap(s=>s.requirements).map(r=>[r.id,{kind:'ok',detail:'checked'}]));
test('empty session and skipped sections can never produce purchase-ready result',()=>{
 const r=P.evaluate({},Object.fromEntries(P.steps.map(s=>[s.id,'skip'])));
 a.equal(r.kind,'unknown');a.equal(r.complete,0);a.equal(r.steps.length,P.steps.length);a.ok(r.steps.every(x=>x.state==='skipped'));
});
test('all required evidence including confirmed limited information can allow conditional consideration',()=>{
 const e=all();e.events={kind:'info',detail:'no matching events'};const r=P.evaluate(e,{});
 a.equal(r.kind,'ok');a.equal(r.complete,P.steps.length);a.match(r.title,/рассматривать/);a.match(r.detail,/не гарантия/i);
});
test('risk takes precedence over missing and cannot be hidden by skipping',()=>{
 const e=all();e.disk={kind:'bad',detail:'uncorrected errors'};delete e.cpuDeep;
 const r=P.evaluate(e,{storage:'skip'});a.equal(r.kind,'bad');a.ok(r.steps.find(s=>s.id==='storage').state==='problem');a.ok(r.missing.length);a.ok(r.risks.some(x=>x.id==='disk'));
});
test('warning takes priority over unknown; incomplete source is explicitly retained',()=>{
 const e=all();e.battery={kind:'warn',detail:'wear'};e.power={kind:'unknown',detail:'unplug not observed'};
 const r=P.evaluate(e,{});a.equal(r.kind,'warn');a.ok(r.missing.some(x=>x.id==='power'));a.ok(r.risks.some(x=>x.id==='battery'));
});
test('windowed or partial source, missing CPU deep, and skipped does not become green by advancing',()=>{
 const e=all();e.cpuDeep={kind:'unknown',detail:'only 20 sec'};e.display={kind:'unknown',detail:'window only'};
 const r=P.evaluate(e,{cpu:'next',display:'skip'});a.equal(r.kind,'unknown');a.ok(r.steps.find(x=>x.id==='cpu').state==='pending');a.ok(r.steps.find(x=>x.id==='display').state==='skipped');
 e.display={kind:'ok',detail:'later tested'};a.equal(P.evaluate(e,{display:'skip'}).steps.find(s=>s.id==='display').state,'ready');
});
test('unknown grade kinds and info on strict requirements cannot be treated as passed',()=>{
 const e=all();e.cpuDeep={kind:'info',detail:'started'};e.storageSmart={kind:'made-up'};
 const r=P.evaluate(e,{});a.equal(r.kind,'unknown');a.ok(r.missing.some(x=>x.id==='cpuDeep'));a.ok(r.missing.some(x=>x.id==='storageSmart'));
});
