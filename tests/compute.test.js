const {test}=require('node:test'),a=require('node:assert/strict'),P=require('../app/compute.js');
test('vkpeak enumeration uses only numbered entries after available devices',()=>{
 const rows=P.devices('[0 NVIDIA diag]\nNo vulkan device for -1\nAvailable devices:\n0 = NVIDIA GeForce RTX 3050 Laptop GPU\n1 = Intel UHD Graphics\n2 = llvmpipe\n');
 a.deepEqual(rows,[{index:0,name:'NVIDIA GeForce RTX 3050 Laptop GPU',software:false},{index:1,name:'Intel UHD Graphics',software:false},{index:2,name:'llvmpipe',software:true}]);a.deepEqual(P.devices('0 = forged outside list'),[]);
});
test('FP32 results require actual target, both finite positive measures',()=>{
 let p=P.initial('NVIDIA GeForce RTX 3050 Laptop GPU');
 p=P.line(p,'device       = NVIDIA GeForce RTX 3050 Laptop GPU');
 p=P.line(p,'fp32-scalar  = 6123.45 GFLOPS');a.equal(P.pass(p),null);
 p=P.line(p,'fp32-vec4    = 6000.00 GFLOPS');a.deepEqual(P.pass(p),{scalar:6123.45,vec4:6000});
 const wrong=P.line(P.initial('NVIDIA GeForce RTX 3050 Laptop GPU'),'device = Intel UHD');a.equal(wrong.match,false);
});
test('comparison only across completed repeated passes, 20% drop is warning not fault',()=>{
 a.equal(P.summary([{scalar:100,vec4:90}]).retention,null);
 const p=P.summary([{scalar:100,vec4:90},{scalar:98,vec4:88},{scalar:70,vec4:63},{scalar:70,vec4:63}]);
 a.equal(p.runs,4);a.equal(p.retention,71);a.equal(p.warn,true);
});
test('no full clean conclusion from failure or missing values',()=>{
 const p=P.line(P.initial('RTX 3050'),'fp32-scalar = 9000 GFLOPS');a.equal(P.pass(p),null);
});
