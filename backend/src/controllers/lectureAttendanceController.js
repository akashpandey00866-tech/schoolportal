const Attendance = require('../models/Attendance');
const Lecture = require('../models/LectureAttendance');
const Session = require('../models/AcademicSession');
const Section = require('../models/Section');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const ClassModel = require('../models/Class');
const Subject = require('../models/Subject');
const { isMongoConnected } = require('../config/database');
const { recordAudit } = require('../services/auditService');
const { validId, allowedSubject, validRoster, validSlot } = require('../services/lecturePolicy');

function fail(res, code, message) { return res.status(code).json({ success:false, message }); }
const conflict = res => fail(res,409,'This period or roster changed. Refresh before saving again.');
const send = (res,data) => res.json({success:true,data});
const today = () => new Date(Date.now()+19800000).toISOString().slice(0,10);

async function staffOptions(user, session, fullDay = false) {
  const admin = user.isOwner || ['admin','super_admin'].includes(user.role);
  const teacher = !admin && user.role === 'teacher' && await Teacher.findOne({
    ...(user.teacherId ? { _id:user.teacherId } : {userId:user._id || user.uid}), status:'active',
  }).select('assignedClasses assignedSubjects status').lean();
  if (!teacher && !admin) return [];
  const [classes,sections,subjects] = await Promise.all([
    ClassModel.find({isActive:true}).select('name').sort({gradeLevel:1}).lean(),
    Section.find({isActive:true}).select('name classId classTeacherId isActive').sort({name:1}).lean(),
    Subject.find({isActive:true,sessionId:{$in:[session._id,null]}}).select('name classId isActive').sort({name:1}).lean(),
  ]);
  const byClass = rows => {
    const groups = new Map();
    for (const row of rows) {
      const key = String(row.classId);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    return groups;
  };
  const sectionsByClass = byClass(sections);
  const subjectsByClass = byClass(subjects);
  const options = [];
  for (const cls of classes) {
    const classId = String(cls._id);
    for (const section of sectionsByClass.get(classId) || []) {
      const isClassTeacher = Boolean(teacher && String(section.classTeacherId)===String(teacher._id));
      if (fullDay && !admin && !isClassTeacher) continue;
      const available = (subjectsByClass.get(classId) || []).filter(s =>
        (admin || fullDay || allowedSubject(teacher,section,s)));
      if (available.length) options.push({
        isClassTeacher,
        classId, sectionId:String(section._id), label:cls.name+' / '+section.name,
        subjects:available.map(s => ({id:String(s._id),name:s.name})),
      });
    }
  }
  return options;
}

// One immutable daily record owns the subject snapshot. A specific period takes
// precedence over the general mark for that subject, regardless of save order.
async function withGeneral(sheets, scope, studentId, subjects) {
  const query = Attendance.find({...scope, 'generalSubjects.0': {$exists:true}})
    .select('date classId sectionId generalSubjects ' + (studentId ? 'records.$' : 'records'));
  const days = await query.lean();
  const allowed = subjects && new Set(subjects.map(s=>s.id));
  const key = (sheet,id) => [sheet.sectionId,sheet.date,id].join('/');
  const marked = new Set(sheets.map(s=>key(s,s.subjectId?._id || s.subjectId)));
  const result = [...sheets];
  for (const day of days) {
    const records = day.records.map(({studentId,status})=>({studentId,status}));
    for (const subject of day.generalSubjects) {
      const id = String(subject.subjectId);
      if ((allowed && !allowed.has(id)) || marked.has(key(day,id))) continue;
      result.push({
        classId:day.classId, sectionId:day.sectionId,
        _id:String(day._id)+'-'+id, date:day.date, general:true, period:null, records,
        subjectId:studentId ? {_id:id,name:subject.name} : id,
      });
    }
  }
  return result.sort((a,b)=>b.date.localeCompare(a.date) || b.period-a.period);
}

async function markGeneral(req,res) {
  const {user,body} = req;
  if (!isMongoConnected()) return fail(res,503,'General attendance requires MongoDB.');
  const {classId,sectionId,sessionId,date,records} = body;
  if ((!user.isOwner && !['admin','super_admin','teacher'].includes(user.role)) || !validId(sectionId)) {
    return fail(res,403,'Only the class teacher or an admin can mark a full day.');
  }
  const session = await Session.findOne({isActive:true,isArchived:{$ne:true}}).lean();
  if (!session || String(session._id)!==sessionId ||
      !validSlot({date,period:1,revision:0},session,today()) || body.subjectId) {
    return fail(res,400,'Select a valid day in the active session. Use Lectures for individual subjects.');
  }
  const options = await staffOptions(user,session,true);
  const option = options.find(o=>o.classId===classId && o.sectionId===sectionId);
  if (!option) return fail(res,403,'Select a section with active subjects where you are the class teacher or admin.');
  const scope = {classId,sectionId,sessionId};
  const roster = await Student.find({...scope,status:'active'}).select('_id').lean();
  if (!validRoster(records,roster)) return fail(res,400,'Refresh and mark each active student exactly once.');
  const generalSubjects = option.subjects.map(({id,name})=>({subjectId:id,name}));
  try {
    // The unique class/section/date index arbitrates simultaneous submissions.
    const saved = await Attendance.create({...scope,date,generalSubjects,markedBy:user._id || user.uid,
      records:records.map(({studentId,status,remarks})=>({
        studentId,status,remarks:typeof remarks==='string' ? remarks : '',
      })),
    });
    await recordAudit(req,{action:'MARK_GENERAL_ATTENDANCE',module:'attendance',entityType:'attendance',
      entityId:String(saved._id),newValues:{...scope,date,generalSubjects,records:saved.records}});
    return send(res,saved.toJSON());
  } catch (err) {
    if (err.code===11000) return fail(res,409,'Attendance already submitted for this section and date. The register is locked.');
    throw err;
  }
}

function ownRows(docs, studentId) {
  return docs.map(sheet => ({
    date:sheet.date, general:!!sheet.general, period:sheet.period, subjectId:sheet.subjectId?._id,
    subjectName:sheet.subjectId?.name || 'Archived subject',
    status:sheet.records.find(r => String(r.studentId) === studentId)?.status,
  })).filter(r => r.status);
}

async function lectureRegister(req,res) {
  res.set('Cache-Control','private, no-store');
  try {
    if (!isMongoConnected()) return fail(res,503,'Lecture records require MongoDB. Daily attendance is separate.');
    const writing = req.method === 'POST';
    const input = writing ? req.body || {} : req.query;
    const session = await Session.findOne({isActive:true,isArchived:{$ne:true}}).select('name startDate endDate').lean();
    if (!session) return fail(res,409,'No active academic session.');
    const sessionId = String(session._id);
    const base = {sessionId,sessionName:session.name,start:session.startDate?.slice(0,10),end:session.endDate?.slice(0,10),today:today()};
    if (req.user.role === 'student') {
      const studentId = String(req.user.studentId || '');
      if (writing || !validId(studentId)) return fail(res,403,'Student profile required.');
      const scope = {sessionId,'records.studentId':studentId};
      const docs = await Lecture.find(scope)
        .select('date sectionId period subjectId records.$').populate('subjectId','name').sort({date:-1,period:-1}).lean();
      return send(res,{...base,rows:ownRows(await withGeneral(docs,scope,studentId),studentId)});
    }
    // The day picker lists all subjects for the section. It cannot grant
    // permission to read or mark individual lectures.
    if (!writing && input.mode === 'day' && input.sectionId === undefined) {
      return send(res,{...base,options:await staffOptions(req.user,session,true)});
    }
    const options = await staffOptions(req.user,session);
    if (!writing && input.sectionId === undefined) return send(res,{...base,options});
    const option = options.find(o => o.sectionId === input.sectionId);
    if (!option) return fail(res,403,'This section is not assigned to you.');
    const { classId, sectionId, subjects } = option;
    const scope = {classId,sectionId,sessionId};
    const roster = await Student.find({...scope,status:'active'}).select('fullName rollNumber').sort({rollNumber:1}).lean();
    if (!writing) {
      const sheets = await Lecture.find({...scope,subjectId:{$in:subjects.map(s=>s.id)}})
        .select('date sectionId period subjectId records revision').sort({date:-1,period:-1}).lean();
      return send(res,{...base,option,sheets:await withGeneral(sheets,scope,null,subjects),roster:roster.map(row=>({id:String(row._id),name:row.fullName,roll:row.rollNumber}))});
    }
    const {subjectId, date, period, revision, records} = input;
    if (!subjects.some(s => s.id === subjectId)) return fail(res,403,'This subject is not assigned to you.');
    if (input.sessionId !== sessionId || input.classId !== classId) return conflict(res);
    if (!validSlot(input,session,base.today) || !validRoster(records,roster)) {
      return fail(res,400,'Check the date, period and complete current roster.');
    }
    const key = {...scope,date,period};
    const actor = req.user._id || req.user.uid;
    const values = records.map(({studentId,status})=>({studentId,status}));
    const previous = await Lecture.findOne(key).lean();
    if ((previous?.revision || 0) !== revision || (previous && String(previous.subjectId) !== subjectId)) return conflict(res);
    if (previous && previous.records.some(row=>!values.some(v=>v.studentId===String(row.studentId)))) return conflict(res);
    const saved = previous
      ? await Lecture.findOneAndUpdate({...key,subjectId,revision},{$set:{records:values,updatedBy:actor},$inc:{revision:1}},{returnDocument:'after',runValidators:true})
      : await Lecture.create({...key,subjectId,records:values,markedBy:actor,updatedBy:actor});
    if (!saved) return conflict(res);
    await recordAudit(req,{action:previous?'UPDATE_LECTURE_ATTENDANCE':'MARK_LECTURE_ATTENDANCE',
      module:'attendance',entityType:'lectureAttendance',entityId:String(saved._id),
      previousValues:previous?.records || null,newValues:{...key,subjectId,records:values}});
    return send(res,{revision:saved.revision});
  } catch (error) {
    if (error.code === 11000) return conflict(res);
    return fail(res,500,'Could not process lecture attendance. Refresh to check the register.');
  }
}
// Preserve old daily subject tags and include the same effective marks as the dashboards.
async function subjectRecords(user, filter) {
  const legacy = await Attendance.find({...filter, 'generalSubjects.0':{$exists:false}}).lean();
  const session = await Session.findOne(filter.sessionId ? {_id:filter.sessionId} :
    {isActive:true,isArchived:{$ne:true}}).lean();
  if (!session) return legacy;
  const options = await staffOptions(user,session);
  const sections = options.filter(option =>
    (!filter.classId || option.classId===filter.classId) &&
    (!filter.sectionId || option.sectionId===filter.sectionId));
  const scopes = sections.map(option=>({
    sectionId:option.sectionId,
    subjectId:{$in:option.subjects.filter(s=>!filter.subjectId || filter.subjectId===s.id).map(s=>s.id)},
  }));
  if (!scopes.length) return legacy;
  const scope = {sessionId:session._id,date:filter.date};
  const periods = await Lecture.find({...scope,$or:scopes}).lean();
  const permitted = new Map(scopes.map(item=>[item.sectionId,new Set(item.subjectId.$in)]));
  const combined = await withGeneral(periods,{...scope,sectionId:{$in:[...permitted.keys()]}});
  return [...legacy,...combined.filter(row=>permitted.get(String(row.sectionId))?.has(String(row.subjectId)))]
    .sort((a,b)=>a.date.localeCompare(b.date));
}

module.exports = { lectureRegister, markGeneral, subjectRecords };
