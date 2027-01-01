const {test}=require('node:test'),a=require('node:assert/strict'),I=require('../app/input.js');
test('keyboard uses physical positions, ignores repeat, tracks activation and release',()=>{
 const s=I.keyboard();
 I.keyDown(s,'KeyA');I.keyDown(s,'KeyA',true);I.keyDown(s,'KeyB');
 a.equal(s.peak,2);a.equal(s.presses.KeyA,1);a.equal(s.repeat,1);
 I.keyUp(s,'KeyA');I.keyUp(s,'KeyB');a.equal(s.released.size,2);a.equal(s.held.size,0);
 I.keyDown(s,'Unidentified');a.equal(s.seen.size,2);
});
test('blur clears held keys without pretending release; later repeat does not confirm new press',()=>{
 const s=I.keyboard();I.keyDown(s,'KeyA');I.clearHeld(s);I.keyUp(s,'KeyA');I.keyDown(s,'KeyB',true);
 a.equal(s.released.size,0);a.equal(s.seen.size,1);a.equal(s.held.size,0);
});
test('common layout, optional ISO and numpad, explicit manual report required',()=>{
 const s=I.keyboard();const keys=I.expected(false,false);
 a.ok(keys.includes('KeyA'));a.ok(keys.includes('ArrowUp'));a.ok(!keys.includes('Numpad0'));a.ok(I.expected(true,true).includes('IntlBackslash'));a.ok(I.expected(true,true).includes('Numpad0'));
 for(const k of keys){I.keyDown(s,k);I.keyUp(s,k);}
 a.equal(I.keyboardReview(s,false,false,'').kind,'unknown');
 a.equal(I.keyboardReview(s,false,false,'ok').kind,'ok');
 a.equal(I.keyboardReview(s,true,true,'ok').kind,'unknown');
 a.equal(I.keyboardReview(s,false,false,'problem').kind,'bad');
});
test('pointer zones and drag require actual observed movement and release',()=>{
 const s=I.pointer();I.move(s,.1,.1);I.down(s,0,.1,.1);I.move(s,.9,.9);I.up(s,0);
 a.equal(s.zones.size,2);a.equal(s.clicks[0],1);a.equal(s.drags,1);
 I.down(s,2,.9,.9);I.cancel(s);I.up(s,2);a.equal(s.clicks[2],undefined);I.wheel(s,3,-4);a.equal(s.wheels.x,1);a.equal(s.wheels.y,1);
 a.equal(I.pointerReview(s,'').kind,'unknown');a.equal(I.pointerReview(s,'problem').kind,'bad');
});
test('port check differentiates absent, unknown and manual fault',()=>{
 let p=I.ports();a.equal(I.portReview(p).kind,'unknown');
 for(const x of p)x.status='absent';a.equal(I.portReview(p).kind,'unknown');
 p[0].status='ok';a.equal(I.portReview(p).kind,'unknown');
 a.equal(I.portReview(p,true).kind,'ok');
 p[1].status='problem';a.equal(I.portReview(p,true).kind,'bad');
 const n=I.addPort(p,'USB-A');a.equal(n.label,'USB-A 2');a.equal(n.status,'');a.equal(I.portReview(p,true).kind,'bad');
});
