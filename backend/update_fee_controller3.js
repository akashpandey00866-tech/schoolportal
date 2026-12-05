const fs = require('fs');

// Read the exact content from the file
const filePath = 'src/controllers/feePaymentController.js';
const content = fs.readFileSync(filePath, 'utf8');

// Find the exact section to replace
const startMarker = "    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);";
const endMarker = "  } catch (error) {\n    return res.status(500).json({ success: false, message: error.message });\n  }\n}";

const startIdx = content.indexOf(startMarker);
const endIdx = content.indexOf(endMarker, content.indexOf(startMarker)) + endMarker.length;

if (startIdx === -1 || endIdx === -1) {
  console.log('Markers not found');
  process.exit(1);
}

const oldSection = content.substring(startIdx, endIdx + endMarker.length);

const newSection = `    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);
    if (isStudent) q = q.where('studentId', '==', req.user.studentId);
    else if (studentId) q = q.where('studentId', '==', studentId);
    if (sessionId) q = q.where('sessionId', '==', sessionId);
    if (status) q = q.where('status', '==', status);
    if (classId) q = q.where('classId', '==', classId);
    if (sectionId) q = q.where('sectionId', '==', sectionId);
    if (paymentMethod) q = q.where('paymentMethod', '==', paymentMethod);
    if (fromDate) q = q.where('paymentDate', '>=', fromDate);
    if (toDate) q = q.where('paymentDate', '<=', toDate);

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
    
    // Apply pagination
    const totalDocs = records.length;
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 50));
    const skip = (pageNum - 1) * limitNum;
    records = records.slice(skip, skip + limitNum);
    
    return res.json({ 
      success: true, 
      data: records,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalDocs,
        totalPages: Math.ceil(totalDocs / limitNum)
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}`;

const oldSection = content.substring(content.indexOf("    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);"), content.indexOf("  } catch (error) {", content.indexOf("    let q = db.collection(COLLECTIONS.FEE_PAYMENTS);")) + "  } catch (error) {\n    return res.status(500).json({ success: false, message: error.message });\n  }\n}");

if (content.includes(oldSection)) {
  const newContent = content.replace(oldSection, newSection);
  fs.writeFileSync(filePath, newContent);
  console.log('Successfully updated!');
} else {
  console.log('Old section not found');
}