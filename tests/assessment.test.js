const {test}=require('node:test'),a=require('node:assert/strict'),A=require('../app/assessment.js');
test('battery: missing never healthy, low capacity is concern, calibration above 100',()=>{
 a.equal(A.battery(null).kind,'unknown');a.equal(A.battery(85).kind,'ok');a.equal(A.battery(65).kind,'warn');a.equal(A.battery(55).kind,'bad');a.equal(A.battery(110).kind,'warn');
});
test('cycle count zero is ambiguous and there is no universal cycle limit',()=>{
 a.equal(A.cycles(0).kind,'unknown');a.equal(A.cycles(null).kind,'unknown');a.equal(A.cycles(350).kind,'info');
});
test('disk missing info never reports healthy',()=>{
 a.equal(A.disk({HealthStatus:'Healthy',Wear:null,ReadErrorsUncorrected:null,WriteErrorsUncorrected:null}).kind,'unknown');
 a.equal(A.disk({HealthStatus:'Healthy',Wear:4,ReadErrorsUncorrected:0,WriteErrorsUncorrected:0}).kind,'ok');
 a.equal(A.disk({HealthStatus:'Healthy',Wear:4,ReadErrorsUncorrected:2,WriteErrorsUncorrected:0}).kind,'bad');
 a.equal(A.disk({HealthStatus:'Unhealthy',Wear:0}).kind,'bad');a.equal(A.disk({HealthStatus:'Warning',Wear:0}).kind,'warn');
 a.equal(A.disk({HealthStatus:'Healthy',Wear:100,ReadErrorsUncorrected:0,WriteErrorsUncorrected:0}).kind,'bad');
 a.equal(A.disk({HealthStatus:'Healthy',Wear:80,ReadErrorsUncorrected:0,WriteErrorsUncorrected:0}).kind,'warn');
});
test('temperature context: CPU, GPU, SSD distinct; ACPI not CPU',()=>{
 const x=(id,value,source='LHM')=>A.temperature({id,value,source,type:'Temperature'});
 a.equal(x('/intelcpu/0/temperature/0',95).kind,'bad');
 a.equal(x('/amdcpu/0/temperature/0',85).kind,'warn');
 a.equal(x('nvidia/0',85).kind,'bad');
 a.equal(x('disk/0',70,'Storage').kind,'bad');
 a.equal(x('ACPI',100,'ACPI (не обязательно CPU)').kind,'unknown');
 a.equal(x('nvidia/0',45).kind,'ok');
 a.equal(x('nvidia/0',0).kind,'unknown');
});
test('tests: skipped/stopped/thermal/error/complete differ',()=>{
 a.equal(A.task(null).kind,'unknown');a.equal(A.task({state:'stopped'}).kind,'unknown');
 a.equal(A.task({state:'thermal'}).kind,'bad');a.equal(A.task({state:'error'}).kind,'bad');
 a.equal(A.task({state:'complete',results:[{ok:true}]}).kind,'ok');
 a.equal(A.task({state:'complete',results:[]}).kind,'unknown');
});
test('hardware only identified, unknown parts never green',()=>{
 a.equal(A.identified('RTX 3050').kind,'info');a.equal(A.identified('').kind,'unknown');
});
test('purchase guidance never certifies device on incomplete checks',()=>{
 const r=A.purchaseAdvice([['SSD',A.result('bad','Ошибки данных')],['АКБ',A.result('warn','Износ')],['CPU',A.result('unknown','Не проверено')]]);
 a.equal(r.kind,'bad');a.deepEqual(r.priorities.map(x=>x[0]),['SSD','АКБ','CPU']);
 a.equal(A.purchaseAdvice([['CPU',A.result('ok','20s')],['GPU',A.result('unknown','Нет данных')]]).kind,'unknown');
 a.equal(A.purchaseAdvice([['CPU',A.result('ok','20s')]]).kind,'info');
});
test('event explanations are not false hardware failure claims',()=>{
 a.equal(A.eventAdvice({Source:'Microsoft-Windows-Kernel-Power',Id:41}).kind,'warn');
 a.match(A.eventAdvice({Source:'Microsoft-Windows-Kernel-Power',Id:41}).detail,/неожиданное/);
 a.equal(A.deviceAdvice({ConfigManagerErrorCode:22}).kind,'info');
 a.equal(A.deviceAdvice({ConfigManagerErrorCode:28}).kind,'warn');
});
