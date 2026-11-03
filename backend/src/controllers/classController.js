const { db, COLLECTIONS } = require('../config/firebase');
const { logAudit } = require('../services/auditService');

async function getClasses(req, res) {
  try {
    const classSnap = await db.collection(COLLECTIONS.CLASSES).get();
    const sectionSnap = await db.collection(COLLECTIONS.SECTIONS).get();

    const sections = sectionSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    const classes = classSnap.docs.map(doc => {
      const classData = doc.data();
      const classSections = sections.filter(s => s.classId === doc.id && s.isActive !== false);
      return {
        id: doc.id,
        ...classData,
        sectionsList: classSections
      };
    });

    // Sort by gradeLevel
    classes.sort((a, b) => (a.gradeLevel || 0) - (b.gradeLevel || 0));

    return res.json({ success: true, count: classes.length, data: classes });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getClassById(req, res) {
  try {
    const { id } = req.params;
    const docSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
    if (!docSnap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    const sectionsSnap = await db.collection(COLLECTIONS.SECTIONS).where('classId', '==', id).get();
    const sections = sectionsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    return res.json({
      success: true,
      data: {
        id: docSnap.id,
        ...docSnap.data(),
        sectionsList: sections
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createClass(req, res) {
  try {
    const { name, gradeLevel, defaultSection = 'A' } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: 'Class name is required (e.g. Class 10).' });
    }

    const classData = {
      name: name.trim(),
      gradeLevel: Number(gradeLevel || 0),
      isActive: true,
      createdAt: new Date().toISOString()
    };

    const classRef = await db.collection(COLLECTIONS.CLASSES).add(classData);

    // Create default section
    let createdSection = null;
    if (defaultSection) {
      const sectionData = {
        classId: classRef.id,
        name: String(defaultSection).trim().toUpperCase(),
        roomNumber: '101',
        classTeacherId: null,
        isActive: true,
        createdAt: new Date().toISOString()
      };
      const secRef = await db.collection(COLLECTIONS.SECTIONS).add(sectionData);
      createdSection = { id: secRef.id, ...sectionData };
    }

    await logAudit(req, {
      action: 'CREATE_CLASS',
      resource: 'classes',
      details: { classId: classRef.id, name, gradeLevel }
    });

    return res.status(201).json({
      success: true,
      message: 'Class created successfully.',
      data: {
        id: classRef.id,
        ...classData,
        sectionsList: createdSection ? [createdSection] : []
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateClass(req, res) {
  try {
    const { id } = req.params;
    const { name, gradeLevel, isActive } = req.body;

    const classRef = db.collection(COLLECTIONS.CLASSES).doc(id);
    const snap = await classRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (gradeLevel !== undefined) updates.gradeLevel = Number(gradeLevel);
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    await classRef.update(updates);

    await logAudit(req, {
      action: 'UPDATE_CLASS',
      resource: 'classes',
      details: { classId: id, updates }
    });

    return res.json({ success: true, message: 'Class updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteClass(req, res) {
  try {
    const { id } = req.params;
    const classRef = db.collection(COLLECTIONS.CLASSES).doc(id);
    const snap = await classRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    // Soft delete: set isActive to false
    await classRef.update({ isActive: false });

    await logAudit(req, {
      action: 'DEACTIVATE_CLASS',
      resource: 'classes',
      details: { classId: id }
    });

    return res.json({ success: true, message: 'Class deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function addSection(req, res) {
  try {
    const { id } = req.params; // classId
    const { name, roomNumber, classTeacherId } = req.body;

    if (!name) {
      return res.status(400).json({ success: false, message: 'Section name is required (e.g. A, B, C).' });
    }

    const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
    if (!classSnap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    const sectionData = {
      classId: id,
      name: name.trim().toUpperCase(),
      roomNumber: roomNumber ? String(roomNumber) : '',
      classTeacherId: classTeacherId || null,
      isActive: true,
      createdAt: new Date().toISOString()
    };

    const secRef = await db.collection(COLLECTIONS.SECTIONS).add(sectionData);

    await logAudit(req, {
      action: 'ADD_SECTION',
      resource: 'sections',
      details: { sectionId: secRef.id, classId: id, name }
    });

    return res.status(201).json({
      success: true,
      message: 'Section added successfully.',
      data: { id: secRef.id, ...sectionData }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateSection(req, res) {
  try {
    const { sectionId } = req.params;
    const { name, roomNumber, classTeacherId, isActive } = req.body;

    const secRef = db.collection(COLLECTIONS.SECTIONS).doc(sectionId);
    const snap = await secRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Section not found.' });
    }

    const updates = {};
    if (name !== undefined) updates.name = name.trim().toUpperCase();
    if (roomNumber !== undefined) updates.roomNumber = String(roomNumber);
    if (classTeacherId !== undefined) updates.classTeacherId = classTeacherId || null;
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    await secRef.update(updates);

    await logAudit(req, {
      action: 'UPDATE_SECTION',
      resource: 'sections',
      details: { sectionId, updates }
    });

    return res.json({ success: true, message: 'Section updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getClasses,
  getClassById,
  createClass,
  updateClass,
  deleteClass,
  addSection,
  updateSection
};
