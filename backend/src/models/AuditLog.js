const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    auditId: { type: String, required: true, unique: true },
    requestId: { type: String, default: '' },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorUid: { type: String, default: 'system' },
    actorName: { type: String, default: 'System' },
    actorEmail: { type: String, default: '' },
    actorRole: { type: String, default: 'system' },
    action: { type: String, required: true, trim: true },
    module: { type: String, required: true, trim: true },
    entityType: { type: String, default: '' },
    entityId: { type: String, default: '' },
    recordReference: { type: String, default: '' },
    previousValues: { type: mongoose.Schema.Types.Mixed, default: null },
    newValues: { type: mongoose.Schema.Types.Mixed, default: null },
    changedFields: { type: [String], default: [] },
    reason: { type: String, default: null },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    status: { type: String, enum: ['SUCCESS', 'FAILURE', 'DENIED'], default: 'SUCCESS' },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        // Legacy UI compatibility
        ret.resource = ret.module;
        ret.performedBy = {
          uid: ret.actorUid,
          email: ret.actorEmail,
          role: ret.actorRole,
          name: ret.actorName,
        };
        return ret;
      },
    },
  }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actorUserId: 1, createdAt: -1 });
auditLogSchema.index({ module: 1, action: 1, createdAt: -1 });
auditLogSchema.index({ entityId: 1 });
auditLogSchema.index({ status: 1, createdAt: -1 });
auditLogSchema.index({ actorRole: 1, createdAt: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });

// Strictly enforce append-only immutability on auditLogs
function blockAuditMutation() {
  throw new Error('Audit logs are immutable and append-only. Modification or deletion is forbidden.');
}
auditLogSchema.pre('updateOne', blockAuditMutation);
auditLogSchema.pre('updateMany', blockAuditMutation);
auditLogSchema.pre('findOneAndUpdate', blockAuditMutation);
auditLogSchema.pre('deleteOne', blockAuditMutation);
auditLogSchema.pre('deleteMany', blockAuditMutation);
auditLogSchema.pre('findOneAndDelete', blockAuditMutation);

module.exports = mongoose.model('AuditLog', auditLogSchema);
