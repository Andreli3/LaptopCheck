const {test}=require('node:test'),a=require('node:assert/strict'),A=require('../app/assessment.js');
const d={cpu:[{Name:'Intel Core i5-11400H @ 2.70GHz'}],gpu:[{Name:'NVIDIA GeForce RTX 3050 Laptop GPU'}],ram:[{Capacity:16*1073741824}],storage:[{Size:512000000000,MediaType:'SSD',BusType:'NVMe'}],disk:[]};
test('spec matching confirms actual model and disk medium',()=>{
 const r=A.compareHardware(d,{cpu:'i5-11400H',gpu:'RTX 3050',ram:'16',disk:'512',diskKind:'SSD'});
 a.equal(r.length,4);a.ok(r.every(x=>x.grade.kind==='ok'));
});
test('suffix mismatch is not counted as same product; hard drive vs SSD',()=>{
 const wrong=structuredClone(d);wrong.gpu[0].Name='NVIDIA GeForce RTX 3050 Ti Laptop GPU';wrong.cpu[0].Name='Intel Core i5-11400HE';wrong.storage[0].MediaType='HDD';wrong.storage[0].BusType='SATA';
 const r=A.compareHardware(wrong,{cpu:'i5-11400H',gpu:'RTX 3050',disk:'512',diskKind:'SSD'});
 a.ok(r.every(x=>x.grade.kind==='bad'));
});
test('unknown media or missing GPU is not approved',()=>{
 const unknown=structuredClone(d);delete unknown.storage[0].MediaType;delete unknown.storage[0].BusType;unknown.gpu=[];
 const r=A.compareHardware(unknown,{gpu:'RTX 3050',disk:'512',diskKind:'SSD'});
 a.ok(r.every(x=>x.grade.kind==='unknown'));
});
