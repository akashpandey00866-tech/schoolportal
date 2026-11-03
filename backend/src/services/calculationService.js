/**
 * Calculation Service for School Management & Result Publication Portal
 * Handles subject-wise marks calculation, grand totals, percentage, grade,
 * pass/fail evaluation, absent status, and class-level rank determination.
 */

const CALCULATION_VERSION = 'v1.0.0-cbse-standard';

/**
 * Standard CBSE / ICSE style grade scale
 */
function getGrade(percentage) {
  if (percentage >= 91) return 'A1';
  if (percentage >= 81) return 'A2';
  if (percentage >= 71) return 'B1';
  if (percentage >= 61) return 'B2';
  if (percentage >= 51) return 'C1';
  if (percentage >= 41) return 'C2';
  if (percentage >= 33) return 'D';
  return 'E';
}

/**
 * Calculate subject-level outcome based on ST tests, final exam, practical, and subject rules
 * @param {Object} marksData - { st1, st2, st3, finalTheory, practical, isAbsent }
 * @param {Object} subject - { code, name, maxTheoryMarks, maxPracticalMarks, totalMaxMarks, passingMarks, isCompulsory }
 * @param {Object} rules - { passingPercentage, stMethod }
 */
function calculateSubjectResult(marksData, subject, rules = {}) {
  const passingMarks = subject.passingMarks ?? Math.ceil((subject.totalMaxMarks || 100) * 0.33);
  const totalMaxMarks = subject.totalMaxMarks || (Number(subject.maxTheoryMarks || 80) + Number(subject.maxPracticalMarks || 20));

  if (marksData.isAbsent) {
    return {
      subjectId: subject.id,
      subjectName: subject.name,
      subjectCode: subject.code,
      st1Marks: marksData.st1 ?? 0,
      st2Marks: marksData.st2 ?? 0,
      st3Marks: marksData.st3 ?? 0,
      finalTheoryMarks: 0,
      practicalMarks: 0,
      obtainedTotal: 0,
      maxTotal: totalMaxMarks,
      passingMarks,
      isAbsent: true,
      status: 'ABSENT',
      grade: 'E'
    };
  }

  const st1 = Number(marksData.st1 ?? 0);
  const st2 = Number(marksData.st2 ?? 0);
  const st3 = Number(marksData.st3 ?? 0);
  const finalTheory = Number(marksData.finalTheory ?? marksData.theoryMarks ?? 0);
  const practical = Number(marksData.practical ?? marksData.practicalMarks ?? 0);

  // ST contribution calculation: default best 2 of 3 scaled or raw
  // In many schools: ST tests are out of 20 or 25, Final Theory is out of 60/70/80, Practical out of 20/30
  // If subjects specify maxTheoryMarks + maxPracticalMarks = 100:
  // We can compute ST component as best 2 average (or weighted 10-20% internal assessment),
  // or simply sum if entered directly. Let's make it robust:
  // By default: internal assessment = best 2 of (st1, st2, st3) converted/added, or direct sum
  let internalAssessment = 0;
  if (rules.stMethod === 'BEST_OF_3') {
    const sortedST = [st1, st2, st3].sort((a, b) => b - a);
    internalAssessment = (sortedST[0] + sortedST[1]) / 2;
  } else if (rules.stMethod === 'AVERAGE') {
    internalAssessment = (st1 + st2 + st3) / 3;
  } else {
    // Standard direct weighted internal: 10% of best 2 STs + Final + Practical
    // Or if ST is recorded for information and Final Theory + Practical constitutes the exam:
    internalAssessment = Math.round(([st1, st2, st3].reduce((acc, v) => acc + v, 0)) / 3);
  }

  // Obtained total = finalTheory + practical (or + internal if subject max allows)
  // To avoid exceeding totalMaxMarks:
  let obtainedTotal = finalTheory + practical;
  if (rules.includeStInTotal && totalMaxMarks > (Number(subject.maxTheoryMarks || 0) + Number(subject.maxPracticalMarks || 0))) {
    obtainedTotal += Math.round(internalAssessment);
  }
  
  if (obtainedTotal > totalMaxMarks) {
    obtainedTotal = totalMaxMarks;
  }

  const subjectPercentage = totalMaxMarks > 0 ? (obtainedTotal / totalMaxMarks) * 100 : 0;
  const isPass = obtainedTotal >= passingMarks;

  return {
    subjectId: subject.id,
    subjectName: subject.name,
    subjectCode: subject.code,
    isCompulsory: subject.isCompulsory !== false,
    st1Marks: st1,
    st2Marks: st2,
    st3Marks: st3,
    finalTheoryMarks: finalTheory,
    practicalMarks: practical,
    obtainedTotal,
    maxTotal: totalMaxMarks,
    passingMarks,
    isAbsent: false,
    status: isPass ? 'PASS' : 'FAIL',
    grade: getGrade(subjectPercentage)
  };
}

/**
 * Calculate complete student result record from an array of subject calculations
 */
function calculateStudentResult(student, subjectResults, schoolSettings = {}) {
  const passingPercentage = Number(schoolSettings.passingPercentage || 33);

  let grandTotalObtained = 0;
  let grandTotalMax = 0;
  const failedSubjects = [];

  for (const sub of subjectResults) {
    grandTotalObtained += Number(sub.obtainedTotal || 0);
    grandTotalMax += Number(sub.maxTotal || 100);

    if (sub.status === 'FAIL' || sub.status === 'ABSENT') {
      failedSubjects.push(sub.subjectName);
    }
  }

  const percentage = grandTotalMax > 0
    ? Number(((grandTotalObtained / grandTotalMax) * 100).toFixed(2))
    : 0;

  // Failing any compulsory subject marks overall result as FAIL
  let overallStatus = 'PASS';
  if (failedSubjects.length > 0 || percentage < passingPercentage) {
    overallStatus = 'FAIL';
  }

  const grade = getGrade(percentage);

  return {
    studentId: student.id,
    enrollmentNumber: student.enrollmentNumber || student.enrollmentNo || '',
    studentName: student.fullName || student.name || '',
    rollNumber: student.rollNumber || '',
    classId: student.currentClassId || student.classId,
    sectionId: student.currentSectionId || student.sectionId,
    sessionId: student.currentSessionId || student.sessionId,
    subjectResults,
    grandTotalObtained,
    grandTotalMax,
    percentage,
    grade,
    overallStatus,
    failedSubjects,
    failedSubjectCount: failedSubjects.length,
    rank: null, // Computed at class batch level
    calculationVersion: CALCULATION_VERSION,
    calculatedAt: new Date().toISOString()
  };
}

/**
 * Calculate and assign ranks to passed students in the same class & section
 */
function assignClassRanks(resultsList) {
  // Filter students who passed
  const passedStudents = resultsList.filter(r => r.overallStatus === 'PASS');

  // Sort descending by percentage, then grandTotalObtained
  passedStudents.sort((a, b) => {
    if (b.percentage !== a.percentage) {
      return b.percentage - a.percentage;
    }
    return b.grandTotalObtained - a.grandTotalObtained;
  });

  // Assign ranks with tie handling
  let currentRank = 1;
  for (let i = 0; i < passedStudents.length; i++) {
    if (i > 0) {
      const prev = passedStudents[i - 1];
      const curr = passedStudents[i];
      if (curr.percentage === prev.percentage && curr.grandTotalObtained === prev.grandTotalObtained) {
        curr.rank = prev.rank;
      } else {
        curr.rank = i + 1;
      }
    } else {
      passedStudents[0].rank = 1;
    }
  }

  // Create lookup
  const rankMap = new Map();
  passedStudents.forEach(s => rankMap.set(s.studentId, s.rank));

  return resultsList.map(r => ({
    ...r,
    rank: rankMap.get(r.studentId) || null
  }));
}

module.exports = {
  CALCULATION_VERSION,
  getGrade,
  calculateSubjectResult,
  calculateStudentResult,
  assignClassRanks
};
