const mongoose = require('mongoose');

const resultHistorySchema = new mongoose.Schema(
  {
    resultId: { type: mongoose.Schema.Types.ObjectId, ref: 'Result', required: true },
    previousStatus: { type: String, default: null },
    newStatus: { type: String, required: true },
    action: { type: String, required: true },
    performedBy: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      email: { type: String, default: '' },
      name: { type: String, default: '' },
      role: { type: String, default: '' },
    },
    reason: { type: String, default: null },
    timestamp: { type: String, default: () => new Date().toISOString() },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        return ret;
      },
    },
  }
);

resultHistorySchema.index({ resultId: 1, createdAt: -1 });

module.exports = mongoose.model('ResultHistory', resultHistorySchema);
