const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateSubjectResult,
  calculateStudentResult,
  assignClassRanks,
  getGrade
} = require('../src/services/calculationService');

describe('Result Calculation Engine Tests', () => {
  test('getGrade correctly assigns standard CBSE grades', () => {
    assert.strictEqual(getGrade(95), 'A1');
    assert.strictEqual(getGrade(85), 'A2');
    assert.strictEqual(getGrade(75), 'B1');
    assert.strictEqual(getGrade(65), 'B2');
    assert.strictEqual(getGrade(55), 'C1');
    assert.strictEqual(getGrade(45), 'C2');
    assert.strictEqual(getGrade(35), 'D');
    assert.strictEqual(getGrade(25), 'E');
  });

  test('calculateSubjectResult computes pass status when marks >= passing marks', () => {
    const subject = {
      id: 'sub_1',
      code: 'MTH101',
      name: 'Mathematics',
      maxTheoryMarks: 80,
      maxPracticalMarks: 20,
      totalMaxMarks: 100,
      passingMarks: 33,
      isCompulsory: true
    };

    const marksData = {
      st1: 18,
      st2: 17,
      st3: 19,
      finalTheory: 60,
      practical: 18,
      isAbsent: false
    };

    const result = calculateSubjectResult(marksData, subject);

    assert.strictEqual(result.obtainedTotal, 78);
    assert.strictEqual(result.maxTotal, 100);
    assert.strictEqual(result.status, 'PASS');
    assert.strictEqual(result.isAbsent, false);
  });

  test('calculateSubjectResult marks student as ABSENT and 0 marks when isAbsent is true', () => {
    const subject = {
      id: 'sub_2',
      code: 'SCI101',
      name: 'Science',
      totalMaxMarks: 100,
      passingMarks: 33
    };

    const marksData = {
      st1: 15,
      st2: 14,
      st3: 15,
      finalTheory: 50,
      practical: 15,
      isAbsent: true
    };

    const result = calculateSubjectResult(marksData, subject);

    assert.strictEqual(result.status, 'ABSENT');
    assert.strictEqual(result.obtainedTotal, 0);
  });

  test('calculateSubjectResult marks FAIL when obtained marks < passing marks', () => {
    const subject = {
      id: 'sub_3',
      code: 'ENG101',
      name: 'English',
      totalMaxMarks: 100,
      passingMarks: 33
    };

    const marksData = {
      finalTheory: 20,
      practical: 5,
      isAbsent: false
    };

    const result = calculateSubjectResult(marksData, subject);

    assert.strictEqual(result.obtainedTotal, 25);
    assert.strictEqual(result.status, 'FAIL');
  });

  test('calculateStudentResult evaluates FAIL when any compulsory subject is failed', () => {
    const student = {
      id: 'std_test',
      fullName: 'Test Student',
      enrollmentNumber: 'ENR-TEST',
      currentClassId: 'class_10'
    };

    const subjectResults = [
      { subjectName: 'Mathematics', obtainedTotal: 85, maxTotal: 100, status: 'PASS' },
      { subjectName: 'Science', obtainedTotal: 28, maxTotal: 100, status: 'FAIL' }, // Failed
      { subjectName: 'English', obtainedTotal: 75, maxTotal: 100, status: 'PASS' }
    ];

    const grandResult = calculateStudentResult(student, subjectResults, { passingPercentage: 33 });

    assert.strictEqual(grandResult.grandTotalObtained, 188);
    assert.strictEqual(grandResult.grandTotalMax, 300);
    assert.strictEqual(grandResult.percentage, 62.67);
    assert.strictEqual(grandResult.overallStatus, 'FAIL'); // Crucial: must be FAIL because of failed subject
    assert.strictEqual(grandResult.failedSubjects.length, 1);
    assert.strictEqual(grandResult.failedSubjects[0], 'Science');
  });

  test('assignClassRanks correctly sorts by percentage and handles ties', () => {
    const results = [
      { studentId: 's1', percentage: 75, grandTotalObtained: 375, overallStatus: 'PASS' },
      { studentId: 's2', percentage: 92, grandTotalObtained: 460, overallStatus: 'PASS' },
      { studentId: 's3', percentage: 85, grandTotalObtained: 425, overallStatus: 'PASS' },
      { studentId: 's4', percentage: 92, grandTotalObtained: 460, overallStatus: 'PASS' }, // Tie with s2
      { studentId: 's5', percentage: 40, grandTotalObtained: 200, overallStatus: 'FAIL' }  // Fail
    ];

    const ranked = assignClassRanks(results);

    const s2 = ranked.find(r => r.studentId === 's2');
    const s4 = ranked.find(r => r.studentId === 's4');
    const s3 = ranked.find(r => r.studentId === 's3');
    const s1 = ranked.find(r => r.studentId === 's1');
    const s5 = ranked.find(r => r.studentId === 's5');

    assert.strictEqual(s2.rank, 1);
    assert.strictEqual(s4.rank, 1); // Same rank due to tie
    assert.strictEqual(s3.rank, 3);
    assert.strictEqual(s1.rank, 4);
    assert.strictEqual(s5.rank, null); // Failed student gets no rank
  });
});
