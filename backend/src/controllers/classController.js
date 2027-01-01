const { isMongoConnected, withMongoTransaction } = require('../config/database');
const { publicErrorMessage } = require('../utils/errorResponse');
const ClassModel = require('../models/Class');
const Teacher = require('../models/Teacher');
const { validId } = require('../services/lecturePolicy');

async function validTeacher(id) {
  if (id == null || id === '') return true;
  return validId(id) && Boolean(await Teacher.exists({ _id:id, status:'active' }));
}

const Section = require('../models/Section');
const { recordAudit } = require('../services/auditService');

async function getClasses(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function getClassById(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { id } = req.params;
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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function createClass(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { name, gradeLevel, defaultSection = 'A' } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Class name is required (e.g. Class 10).' });
    }
    const cleanName = String(name).trim();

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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateClass(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { id } = req.params;
    const { name, gradeLevel, isActive } = req.body;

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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function deleteClass(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { id } = req.params;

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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function addSection(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { id } = req.params;
    const { name, roomNumber, classTeacherId } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Section name is required (e.g. A, B, C).' });
    }
    const cleanSecName = String(name).trim().toUpperCase();

    const cls = await ClassModel.findById(id);
    if (!cls) {
      return res.status(404).json({ success: false, message: 'Class not found.' });
    }
    const dup = await Section.findOne({ classId: cls._id, name: cleanSecName });
    if (dup) {
      return res.status(409).json({ success: false, message: 'Section already exists in this class.' });
    }
    if (!await validTeacher(classTeacherId)) return res.status(400).json({ success:false, message:'Select an active teacher.' });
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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function updateSection(req, res) {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database service unavailable. MongoDB connection is required.',
        errorCode: 'MONGODB_UNAVAILABLE',
      });
    }

    const { sectionId } = req.params;
    const { name, roomNumber, classTeacherId, isActive } = req.body;

    if (!validId(sectionId) || !validId(req.params.id) || !await validTeacher(classTeacherId)) {
      return res.status(400).json({success:false,message:'Select a valid section and active teacher.'});
    }
    const existing = await Section.findOne({_id:sectionId, classId:req.params.id});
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
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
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