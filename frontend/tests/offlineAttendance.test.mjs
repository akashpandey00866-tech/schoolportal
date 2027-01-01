import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayScope, saveDayDraft, readDayDraft, clearDayDraft } from '../src/attendance/utils/dayDraft.mjs';
import { smallerPhoto } from '../src/services/smallerPhoto.mjs';

test('draft restores only matching account, day, roster and allowed marks', t => {
  let item = null;
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    setItem:(_,v)=>{item=v;},getItem:()=>item,removeItem:()=>{item=null;},
  }});
  t.after(()=>{delete globalThis.sessionStorage;});
  const filters={sessionId:'s',classId:'c',sectionId:'a',date:'2027-01-01'};
  const key=dayScope({id:'t'},filters);
  const roster=[{id:'r'}];
  const statuses=['PRESENT'];
  assert.ok(saveDayDraft(key,{r:'PRESENT'}));
  assert.equal(readDayDraft(dayScope({id:'other'},filters),roster,statuses),null);
  assert.deepEqual(readDayDraft(key,roster,statuses),{r:'PRESENT'});
  assert.equal(readDayDraft(key,[{id:'other'}],statuses),null);
  saveDayDraft(key,{r:'BAD'});
  assert.equal(readDayDraft(key,roster,statuses),null);
  saveDayDraft(key,{r:'PRESENT'});
  item=JSON.stringify({...JSON.parse(item),expires:1});
  assert.equal(readDayDraft(key,roster,statuses),null);
  clearDayDraft();
  assert.equal(item,null);
});
test('small images skip conversion',async()=>{
  const file={size:1024};
  assert.equal(await smallerPhoto(file),file);
});
