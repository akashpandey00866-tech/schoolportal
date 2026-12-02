const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected, withMongoTransaction } = require('../config/database');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const { recordAudit } = require('../services/auditService');

async function getClasses(req, res) {
  try {
    if (isMongoConnected()) {
      const [classes, sections] = await Promise.all([
        ClassModel.find({}).sort({ gradeLevel: 1, name: 1 }),
        Section.find({ isActive: { $ne: false } }).sort({ name: 1 }),
      ]);

      const secByClass = new Map();
      for (const s of sections) {
        const sObj = s.toJSON();
        const cid = String(sObj.classId);
        if (!secByClass.has(cid)) secByClass.set(cid, []);
        secByClass.get(cid).push(sObj);
      }

      const data = classes.map((c) => {
        const cObj = c.toJSON();
        return {
          ...cObj,
          sectionsList: secByClass.get(cObj.id) || [],
        };
      });

      return res.json({ success: true, count: data.length, data });
    }

    const classSnap = await db.collection(COLLECTIONS.CLASSES).get();
    const sectionSnap = await db.collection(COLLECTIONS.SECTIONS).get();

    const sections = sectionSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    const classes = classSnap.docs.map((doc) => {
      const classData = doc.data();
      const classSections = sections.filter((s) => s.classId === doc.id && s.isActive !== false);
      return {
        id: doc.id,
        ...classData,
        sectionsList: classSections,
      };
    });

    classes.sort((a, b) => (a.gradeLevel || 0) - (b.gradeLevel || 0));

    return res.json({ success: true, count: classes.length, data: classes });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function getClassById(req, res) {
  try {
    const { id } = req.params;

    if (isMongoConnected()) {
      const cls = await ClassModel.findById(id);
      if (!cls) {
        return res.status(404).json({ success: false, message: 'Class not found.' });
      }
      const sections = await Section.find({ classId: cls._id }).sort({ name: 1 });
      return res.json({
        success: true,
        data: {
          ...cls.toJSON(),
          sectionsList: sections.map((s) => s.toJSON()),
        },
      });
    }

    const docSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
    if (!docSnap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    const sectionsSnap = await db.collection(COLLECTIONS.SECTIONS).where('classId', '==', id).get();
    const sections = sectionsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    return res.json({
      success: true,
      data: {
        id: docSnap.id,
        ...docSnap.data(),
        sectionsList: sections,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function createClass(req, res) {
  try {
    const { name, gradeLevel, defaultSection = 'A' } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Class name is required (e.g. Class 10).' });
    }
    const cleanName = String(name).trim();

    if (isMongoConnected()) {
      const existing = await ClassModel.findOne({ name: cleanName });
      if (existing) {
        return res.status(409).json({ success: false, message: 'Class with this name already exists.' });
      }

      const result = await withMongoTransaction(async (session) => {
        const [createdClass] = await ClassModel.create(
          [{ name: cleanName, gradeLevel: Number(gradeLevel || 0), isActive: true }],
          session ? { session } : {}
        );

        let createdSection = null;
        if (defaultSection) {
          const [sec] = await Section.create(
            [
              {
                classId: createdClass._id,
                name: String(defaultSection).trim().toUpperCase(),
                roomNumber: '101',
                classTeacherId: null,
                isActive: true,
              },
            ],
            session ? { session } : {}
          );
          createdSection = sec.toJSON();
        }

        await recordAudit(
          req,
          {
            action: 'CREATE_CLASS',
            module: 'classes',
            entityType: 'class',
            entityId: createdClass._id.toString(),
            recordReference: cleanName,
            newValues: { name: cleanName, gradeLevel: Number(gradeLevel || 0) },
          },
          { session }
        );

        return {
          ...createdClass.toJSON(),
          sectionsList: createdSection ? [createdSection] : [],
        };
      });

      return res.status(201).json({
        success: true,
        message: 'Class created successfully.',
        data: result,
      });
    }

    const classData = {
      name: cleanName,
      gradeLevel: Number(gradeLevel || 0),
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const classRef = await db.collection(COLLECTIONS.CLASSES).add(classData);

    let createdSection = null;
    if (defaultSection) {
      const sectionData = {
        classId: classRef.id,
        name: String(defaultSection).trim().toUpperCase(),
        roomNumber: '101',
        classTeacherId: null,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      const secRef = await db.collection(COLLECTIONS.SECTIONS).add(sectionData);
      createdSection = { id: secRef.id, ...sectionData };
    }

    await recordAudit(req, {
      action: 'CREATE_CLASS',
      module: 'classes',
      entityType: 'class',
      entityId: classRef.id,
      recordReference: cleanName,
      newValues: { classId: classRef.id, name: cleanName, gradeLevel: Number(gradeLevel || 0) },
    });

    return res.status(201).json({
      success: true,
      message: 'Class created successfully.',
      data: {
        id: classRef.id,
        ...classData,
        sectionsList: createdSection ? [createdSection] : [],
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateClass(req, res) {
  try {
    const { id } = req.params;
    const { name, gradeLevel, isActive } = req.body;

    if (isMongoConnected()) {
      const existing = await ClassModel.findById(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Class not found.' });
      }
      const prev = existing.toJSON();
      if (name !== undefined) existing.name = String(name).trim();
      if (gradeLevel !== undefined) existing.gradeLevel = Number(gradeLevel);
      if (isActive !== undefined) existing.isActive = Boolean(isActive);
      await existing.save();

      await recordAudit(req, {
        action: 'UPDATE_CLASS',
        module: 'classes',
        entityType: 'class',
        entityId: id,
        recordReference: existing.name,
        previousValues: prev,
        newValues: existing.toJSON(),
      });

      return res.json({ success: true, message: 'Class updated successfully.', data: existing.toJSON() });
    }

    const classRef = db.collection(COLLECTIONS.CLASSES).doc(id);
    const snap = await classRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    const prev = snap.data();
    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (gradeLevel !== undefined) updates.gradeLevel = Number(gradeLevel);
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    await classRef.update(updates);

    await recordAudit(req, {
      action: 'UPDATE_CLASS',
      module: 'classes',
      entityType: 'class',
      entityId: id,
      previousValues: prev,
      newValues: updates,
    });

    return res.json({ success: true, message: 'Class updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function deleteClass(req, res) {
  try {
    const { id } = req.params;

    if (isMongoConnected()) {
      const existing = await ClassModel.findById(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Class not found.' });
      }
      existing.isActive = false;
      await existing.save();

      await recordAudit(req, {
        action: 'DEACTIVATE_CLASS',
        module: 'classes',
        entityType: 'class',
        entityId: id,
        recordReference: existing.name,
      });

      return res.json({ success: true, message: 'Class deactivated successfully.' });
    }

    const classRef = db.collection(COLLECTIONS.CLASSES).doc(id);
    const snap = await classRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    await classRef.update({ isActive: false });

    await recordAudit(req, {
      action: 'DEACTIVATE_CLASS',
      module: 'classes',
      entityType: 'class',
      entityId: id,
    });

    return res.json({ success: true, message: 'Class deactivated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function addSection(req, res) {
  try {
    const { id } = req.params;
    const { name, roomNumber, classTeacherId } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Section name is required (e.g. A, B, C).' });
    }
    const cleanSecName = String(name).trim().toUpperCase();

    if (isMongoConnected()) {
      const cls = await ClassModel.findById(id);
      if (!cls) {
        return res.status(404).json({ success: false, message: 'Class not found.' });
      }
      const dup = await Section.findOne({ classId: cls._id, name: cleanSecName });
      if (dup) {
        return res.status(409).json({ success: false, message: 'Section already exists in this class.' });
      }
      const created = await Section.create({
        classId: cls._id,
        name: cleanSecName,
        roomNumber: roomNumber ? String(roomNumber) : '',
        classTeacherId: classTeacherId || null,
        isActive: true,
      });

      await recordAudit(req, {
        action: 'ADD_SECTION',
        module: 'sections',
        entityType: 'section',
        entityId: created._id.toString(),
        recordReference: `${cls.name} - ${cleanSecName}`,
        newValues: created.toJSON(),
      });

      return res.status(201).json({
        success: true,
        message: 'Section added successfully.',
        data: created.toJSON(),
      });
    }

    const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
    if (!classSnap.exists) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }

    const sectionData = {
      classId: id,
      name: cleanSecName,
      roomNumber: roomNumber ? String(roomNumber) : '',
      classTeacherId: classTeacherId || null,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const secRef = await db.collection(COLLECTIONS.SECTIONS).add(sectionData);

    await recordAudit(req, {
      action: 'ADD_SECTION',
      module: 'sections',
      entityType: 'section',
      entityId: secRef.id,
      newValues: { sectionId: secRef.id, classId: id, name: cleanSecName },
    });

    return res.status(201).json({
      success: true,
      message: 'Section added successfully.',
      data: { id: secRef.id, ...sectionData },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

async function updateSection(req, res) {
  try {
    const { sectionId } = req.params;
    const { name, roomNumber, classTeacherId, isActive } = req.body;

    if (isMongoConnected()) {
      const existing = await Section.findById(sectionId);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Section not found.' });
      }
      const prev = existing.toJSON();
      if (name !== undefined) existing.name = String(name).trim().toUpperCase();
      if (roomNumber !== undefined) existing.roomNumber = String(roomNumber);
      if (classTeacherId !== undefined) existing.classTeacherId = classTeacherId || null;
      if (isActive !== undefined) existing.isActive = Boolean(isActive);
      await existing.save();

      await recordAudit(req, {
        action: 'UPDATE_SECTION',
        module: 'sections',
        entityType: 'section',
        entityId: sectionId,
        previousValues: prev,
        newValues: existing.toJSON(),
      });

      return res.json({ success: true, message: 'Section updated successfully.', data: existing.toJSON() });
    }

    const secRef = db.collection(COLLECTIONS.SECTIONS).doc(sectionId);
    const snap = await secRef.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, message: 'Section not found.' });
    }

    const prev = snap.data();
    const updates = {};
    if (name !== undefined) updates.name = String(name).trim().toUpperCase();
    if (roomNumber !== undefined) updates.roomNumber = String(roomNumber);
    if (classTeacherId !== undefined) updates.classTeacherId = classTeacherId || null;
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    await secRef.update(updates);

    await recordAudit(req, {
      action: 'UPDATE_SECTION',
      module: 'sections',
      entityType: 'section',
      entityId: sectionId,
      previousValues: prev,
      newValues: updates,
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
  updateSection,
};
