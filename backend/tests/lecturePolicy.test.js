const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validSlot,validRoster,allowedSubject} = require('../src/services/lecturePolicy');

const id='1'.repeat(24);
const section={_id:'a',classId:'c',classTeacherId:'t',isActive:true};
const subject={_id:'math',classId:'c',isActive:true};
const teacher={_id:'other',status:'active',assignedClasses:[{classId:'c',sectionId:'a',subjectId:'math'}]};

test('subject teachers stay within their assignment, section reassignment revokes class access',()=>{
  assert.ok(allowedSubject(teacher,section,subject));
  assert.ok(!allowedSubject(teacher,{...section,_id:'b'},subject));
  assert.ok(!allowedSubject(teacher,section,{...subject,_id:'history'}));
  const owner={...teacher,_id:'t',assignedClasses:[]};
  assert.ok(!allowedSubject(owner,section,subject));
  assert.ok(allowedSubject({...teacher,assignedClasses:[{classId:'c',sectionId:'a'}],assignedSubjects:['math']},section,subject));
  assert.ok(!allowedSubject(owner,{...section,classTeacherId:'new'},subject));
  assert.ok(!allowedSubject({...owner,status:'inactive'},section,subject));
  assert.ok(!allowedSubject(owner,section,{...subject,classId:'x'}));
});

test('require every active student exactly once',()=>{
  const roster=[{_id:id},{_id:'2'.repeat(24)}];
  const [a,b]=roster.map(s=>({studentId:s._id,status:'LATE'}));
  assert.ok(validRoster([a,b],roster));
  for(const records of [[a],[b,b],[a,{...b,status:'INVALID'}],[a,{...b,studentId:'3'.repeat(24)}],[]]){
    assert.ok(!validRoster(records,roster));
  }
});

test('reject invalid slots, future dates and session mismatches',()=>{
  const valid=patch=>validSlot({date:'2026-10-01',revision:0,period:2,...patch},
    {startDate:'2026-04-01',endDate:'2027-03-31'},'2026-11-01');
  assert.ok(valid({}));
  for(const patch of [{date:'2026-09-31'},{date:'2026-11-02'},{date:'2026-03-31'},{revision:-1},{period:21},{period:1.1}]) assert.ok(!valid(patch));
});

test('projection is weighted by lectures and handles impossible targets and empty records',async()=>{
  const {project,bySubject}=await import('../../frontend/src/attendance/components/lectureMath.mjs');
  const rows=Array.from({length:10},(_,i)=>({subjectId:i<6?'science':'math',status:i<7?'PRESENT':'ABSENT'}));
  assert.deepEqual(project(rows,75,2),{count:7,total:10,rate:70,after:75,need:2});
  assert.equal(project(rows,100).need,Infinity);
  assert.equal(project([],75,1).after,100);
  assert.equal(project([]).rate,null);
  assert.equal(project(bySubject(rows).find(g=>g.id==='math').rows).need,8);
  assert.equal(project([{status:'LATE'},{status:'HALF_DAY'}],100).need,0);
});
