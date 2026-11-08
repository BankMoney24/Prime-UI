import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const cache={};
const window={};
const ctx=vm.createContext({window,localStorage:{getItem:k=>cache[k]||null,setItem:(k,v)=>cache[k]=v},Date,Intl,JSON,Math,Number,String,Array,Object,console});
vm.runInContext(fs.readFileSync(new URL('../tim-industrial-core.js',import.meta.url),'utf8'),ctx);
const E=window.PrimeTIMIndustrialEngine;
let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('PASS',name)};

test('Every industry has distinct job types and handover checks',()=>{
  for(const key of Object.keys(E.INDUSTRIES)){
    E.selectIndustry(key);let o=E.operationPack();
    assert.ok(o.focus&&o.handover&&o.checks.length>=3,key);
    assert.equal(o.jobs.length,3,key);
    assert.ok(o.jobs.some(j=>j[3]),key);
    assert.ok(o.jobs.every(j=>j[0]&&j[1]&&j[2]),key);
    assert.ok(E.state().handovers.length>=1&&E.state().usageLog.length>=1,key);
  }
});
test('High-risk jobs require their own evidence reference in marine and steel',()=>{
  for(const key of ['maritime','steel']){
    E.selectIndustry(key);const p=E.state(),r=p.requests[0];
    const highRisk=E.operationPack().jobs.find(j=>j[3]);
    const data={kitId:p.kits[0].id,personId:'eng1',assetRef:E.profile().refs[0],due:E.iso(7),workType:highRisk[0]};
    let fail=E.requestKit(data);assert.equal(fail.ok,false,key);assert.match(fail.error,/reference/i);
    const valid=E.requestKit({...data,controlRef:'DEMO-PLAN-43'});assert.equal(valid.ok,true,valid.error);
    assert.equal(valid.record.workType,highRisk[0]);
    E.approveRequest(valid.record.id,'Approved','');
    valid.record.controlRef='';
    const denied=E.issueKit({requestId:valid.record.id,codes:p.kits[0].toolIds,storesSignature:'Stores',receiverSignature:'Lead'});
    assert.equal(denied.ok,false);assert.match(denied.error,/reference/i);
  }
});
test('Registration cannot silently make critical gear a basic tool',()=>{
  E.selectIndustry('maritime');let p=E.state();
  let sling=E.registerTool({name:'Chain sling (2 t)',serial:'DEMO-LIFT-NEW',category:'Lifting',site:E.profile().sites[0]});
  assert.equal(sling.ok,true,sling.error);assert.equal(sling.tool.requiresCertificate,true);assert.equal(sling.tool.lifting,true);
  assert.ok(E.toolBlocks(sling.tool).some(x=>/Certification/.test(x)));
  let gas=E.registerTool({name:'Portable gas detector',serial:'DEMO-GAS-NEW',category:'Safety',site:E.profile().sites[0]});
  assert.equal(gas.ok,true);assert.equal(gas.tool.requiresCalibration,true);
  E.selectIndustry('construction');let safe=E.registerTool({name:'Field safety gear',serial:'DEMO-SAFETY-NEW',category:'Safety',site:E.profile().sites[0]});
  assert.equal(safe.ok,true);assert.equal(safe.tool.requiresCertificate,true);
  assert.equal(safe.tool.status,'Quarantined');
});
test('New lifting equipment has a certificate and inspection recovery path',()=>{
  E.selectIndustry('maritime');const site=E.profile().sites[0];
  const reg=E.registerTool({name:'New chain sling',serial:'LIFT-RECOVERY-001',category:'Lifting',site});
  const tool=reg.tool;assert.equal(reg.ok,true);
  assert.equal(E.recordCertificate({toolId:tool.id,issuer:'Demo examiner',certificate:'CFT-001',nextDue:E.iso(120)}).ok,false,'Lifting rating required');
  const cert=E.recordCertificate({toolId:tool.id,issuer:'Demo examiner',certificate:'CFT-001',nextDue:E.iso(120),rating:'2 t (demo)'});
  assert.equal(cert.ok,true,cert.error);assert.equal(tool.certificateRef,'CFT-001');
  assert.equal(E.toolBlocks(tool).some(x=>/Certification/.test(x)),false);
  const inspected=E.inspectTool({toolId:tool.id,result:'Passed',notes:'Identity and condition checked',inspector:'Demo inspector'});
  assert.equal(inspected.ok,true);assert.equal(E.toolBlocks(tool).length,0,JSON.stringify(E.toolBlocks(tool)));
});
test('Usage thresholds block further release until maintenance completion',()=>{
  E.selectIndustry('steel');const t=E.state().tools[0];t.hours=294;t.serviceAtHours=0;t.intervalHours=300;
  let usage=E.recordUsage({toolId:t.id,hours:8,operator:'Aisha Bello',workRef:'FAB-028'});
  assert.equal(usage.ok,true,usage.error);assert.ok(E.toolBlocks(t).some(x=>/Usage-hour/.test(x)));
  let wo=E.openWorkOrder({toolId:t.id,description:'Usage threshold service',assignedTo:'Maintenance team'});
  assert.equal(wo.ok,true);let closed=E.closeWorkOrder({id:wo.workorder.id,evidence:'Serviced according to fictional job card',hours:2});
  assert.equal(closed.ok,true);assert.equal(t.serviceAtHours,302);
  assert.ok(!E.toolBlocks(t).some(x=>/Usage-hour/.test(x)));
  assert.equal(t.hours,302,'Labour hours must not be added to equipment run hours');
});
test('Shift handover requires two leads and acknowledgement of open tool cases',()=>{
  E.selectIndustry('maritime');const p=E.state();
  const fields={site:E.profile().sites[1],from:'Outgoing lead',to:'Incoming lead',notes:'Outstanding toolbox and inspection review needed.'};
  let declined=E.shiftHandover(fields);assert.equal(declined.ok,false);assert.match(declined.error,/Acknowledge/i);
  let done=E.shiftHandover({...fields,acknowledgeOpen:'yes'});assert.equal(done.ok,true,done.error);
  assert.ok(done.handover.openIssues>=1);assert.ok(p.handovers.some(x=>x.id===done.handover.id));
  assert.equal(p.tools.filter(x=>x.holder).length,2,'Handover cannot reassign equipment');
});
test('New operations respect demo roles and offline review queue',()=>{
  E.selectIndustry('aviation');E.setRole('Viewer');
  assert.equal(E.recordUsage({toolId:E.state().tools[0].id,hours:2,operator:'Tech',workRef:'TASK-45'}).ok,false);
  assert.equal(E.shiftHandover({site:E.profile().sites[0],from:'One',to:'Two',notes:'All tools accounted for',acknowledgeOpen:'yes'}).ok,false);
  E.setRole('Admin');E.setOnline(false);
  const before=E.state().tools[0].hours;let r=E.recordUsage({toolId:E.state().tools[0].id,hours:2,operator:'Tech',workRef:'TASK-45'});
  assert.equal(r.queued,true);assert.equal(E.state().tools[0].hours,before);
  assert.equal(E.state().offlineQueue[0].action,'recordUsage');
  E.setOnline(true);
});

console.log(`\n${passed} TIM operations tests passed.`);
