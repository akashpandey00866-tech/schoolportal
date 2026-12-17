const { isMongoConnected } = require('../config/database');
const { publicErrorMessage } = require('../utils/errorResponse');
const PublicAnnouncement = require('../models/PublicAnnouncement');
const { invalidateCache } = require('../middleware/responseCacheMiddleware');

async function listAnnouncements(req, res) {
  try {
    if (!isMongoConnected()) return res.json({ success: true, data: [] });
    const data = await PublicAnnouncement.find({ isPublished: true, publishedAt: { $lte: new Date() } }).sort({ publishedAt: -1 }).limit(6).lean();
    return res.json({ success: true, data: data.map((item) => ({ id: item._id.toString(), title: item.title, summary: item.summary, publishedAt: item.publishedAt })) });
  } catch (_error) { return res.status(500).json({ success: false, message: 'Unable to load announcements.' }); }
}

async function listForAdmin(req, res) {
  try {
    if (!isMongoConnected()) return res.status(503).json({ success: false, message: 'MongoDB is required for public announcements.' });
    const data = await PublicAnnouncement.find().sort({ publishedAt: -1 }).lean();
    return res.json({ success: true, data: data.map((item) => ({ ...item, id: item._id.toString() })) });
  } catch (error) { return res.status(500).json({ success: false, message: publicErrorMessage(error) }); }
}

async function createAnnouncement(req, res) {
  try {
    if (!isMongoConnected()) return res.status(503).json({ success: false, message: 'MongoDB is required for public announcements.' });
    const { title, summary, publishedAt, isPublished = false } = req.body || {};
    if (!title?.trim() || !summary?.trim()) return res.status(400).json({ success: false, message: 'Title and summary are required.' });
    const announcement = await PublicAnnouncement.create({ title: title.trim(), summary: summary.trim(), publishedAt: publishedAt || new Date(), isPublished: Boolean(isPublished) });
    invalidateCache('/api/public/announcements');
    return res.status(201).json({ success: true, data: announcement.toJSON() });
  } catch (error) { return res.status(500).json({ success: false, message: publicErrorMessage(error) }); }
}

async function updateAnnouncement(req, res) {
  try {
    if (!isMongoConnected()) return res.status(503).json({ success: false, message: 'MongoDB is required for public announcements.' });
    const updates = {};
    for (const field of ['title', 'summary', 'publishedAt', 'isPublished']) if (req.body?.[field] !== undefined) updates[field] = req.body[field];
    const announcement = await PublicAnnouncement.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true, runValidators: true });
    if (!announcement) return res.status(404).json({ success: false, message: 'Announcement not found.' });
    invalidateCache('/api/public/announcements');
    return res.json({ success: true, data: announcement.toJSON() });
  } catch (error) { return res.status(500).json({ success: false, message: publicErrorMessage(error) }); }
}
async function deleteAnnouncement(req, res) {
  try {
    if (!isMongoConnected()) return res.status(503).json({ success: false, message: 'MongoDB is required for public announcements.' });
    const item = await PublicAnnouncement.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Announcement not found.' });
    invalidateCache('/api/public/announcements');
    return res.json({ success: true });
  } catch (error) { return res.status(500).json({ success: false, message: publicErrorMessage(error) }); }
}
module.exports = { listAnnouncements, listForAdmin, createAnnouncement, updateAnnouncement, deleteAnnouncement };
