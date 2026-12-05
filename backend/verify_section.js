const fs = require('fs');
const content = fs.readFileSync('src/controllers/feePaymentController.js', 'utf8');

// Get the exact section from the file
const startIdx = content.indexOf("    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);");
if (startIdx === -1) {
  console.log('Start marker not found');
  process.exit(1);
}

const endIdx = content.indexOf("  } catch (error) {\n    return res.status(500).json({ success: false, message: error.message });\n  }\n}", startIdx);
if (endIdx === -1) {
  console.log('End marker not found');
  process.exit(1);
}

const actualSection = content.substring(startIdx, endIdx + "  } catch (error) {\n    return res.status(500).json({ success: false, message: error.message });\n  }\n}".length);

console.log('Actual section length:', actualSection.length);
console.log('--- Actual Section ---');
console.log(actualSection);
console.log('--- End ---');

const expectedOldSection = `    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);
    if (isStudent) q = q.where('studentId', '==', req.user.studentId);
    else if (studentId) q = q.where('studentId', '==', studentId);
    if (sessionId) q = q.where('sessionId', '==', sessionId);
    if (status) q = q.where('status', '==', status);

    const snap = await q.get();
    let records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Populate class and section names for local mode (Firestore)
    if (records.length > 0) {
      const classIds = [...new Set(records.map(r => r.classId).filter(Boolean))];
      const sectionIds = [...new Set(records.map(r => r.sectionId).filter(Boolean))];

      if (classIds.length > 0 || sectionIds.length > 0) {
        try {
          const [classesSnap, sectionsSnap] = await Promise.all([
            classIds.length > 0 ? db.collection(COLLECTIONS.CLASSES).where('__name__', 'in', classIds).get() : Promise.resolve({ docs: [] }),
            sectionIds.length > 0 ? db.collection(COLLECTIONS.SECTIONS).where('__name__', 'in', sectionIds).get() : Promise.resolve({ docs: [] })
          ]);
          const classMap = new Map(classesSnap.docs.map(d => [d.id, d.data().name]));
          const sectionMap = new Map(sectionsSnap.docs.map(d => [d.id, d.data().name]));

          records = records.map(r => ({
            ...r,
            className: r.classId ? classMap.get(r.classId) : '',
            sectionName: r.sectionId ? sectionMap.get(r.sectionId) : ''
          }));
        } catch (err) {
          console.warn('[FeePayment] Failed to populate class/section names in local mode:', err.message);
        }
      }
    }

    if (search) {
      const searchLower = search.toLowerCase();
      records = records.filter(
        (r) =>
          (r.receiptNumber && r.receiptNumber.toLowerCase().includes(searchLower)) ||
          (r.studentName && r.studentName.toLowerCase().includes(searchLower)) ||
          (r.studentEnrollment && r.studentEnrollment.toLowerCase().includes(searchLower))
      );
    }

    records.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return res.json({ success: true, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}`;

console.log('Match:', actualSection === expectedOldSection);
if (actualSection !== expectedOldSection) {
  console.log('Mismatch found!');
  console.log('Expected length:', expectedOldSection.length);
  console.log('Actual length:', actualSection.length);
}