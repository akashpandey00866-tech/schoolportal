const {isMongoConnected} = require('../config/database');
const AuditLog = require('../models/AuditLog');
const Payments = require('../models/FeePayment');
const Inquiry = require('../models/AdmissionInquiry');
const Promotions = require('../models/PromotionRequest');
const {User} = require('../models/User');
const {sharePendingRead} = require('../middleware/responseCacheMiddleware');

const day = 86400000;
const offset = 330*60000;
const dateKey = time => new Date(+time+offset).toISOString().slice(0,10);
async function schoolSummary(now) {
  const today = dateKey(now);
  const midnight = Date.parse(today+'T00:00:00+05:30');
  const since = new Date(midnight-6*day);
  const [signIns, accounts, fees, inquiries, promotions] = await Promise.all([
    AuditLog.aggregate([
      {$match:{module:'auth',action:'USER_LOGIN',status:'SUCCESS',createdAt:{$gte:since,$lte:now}}},
      {$group:{_id:{date:{$dateToString:{date:'$createdAt',timezone:'Asia/Kolkata',format:'%Y-%m-%d'}},
        who:{$toString:{$ifNull:['$actorUserId','$actorUid']}}}}},
      {$group:{_id:'$_id.date',count:{$sum:1}}},
    ]),
    User.aggregate([
      {$match:{createdAt:{$gte:since,$lte:now}}},
      {$group:{_id:{$dateToString:{date:'$createdAt',timezone:'Asia/Kolkata',format:'%Y-%m-%d'}},count:{$sum:1}}},
    ]),
    Payments.aggregate([
      {$match:{paymentDate:today}},
      {$group:{_id:'$status',count:{$sum:1},paise:{$sum:{$round:[{$multiply:['$amount',100]},0]}}}},
    ]),
    Inquiry.aggregate([
      {$match:{status:'new'}},
      {$group:{_id:null,total:{$sum:1},waiting:{$sum:{$cond:[{$lt:['$createdAt',new Date(+now-day)]},1,0]}}}},
    ]),
    Promotions.countDocuments({status:'PENDING'}),
  ]);
  const trend=Array.from({length:7},(_,i)=>{
    const date=dateKey(midnight-(6-i)*day);
    return {date,signIns:signIns.find(r=>r._id===date)?.count || 0,accounts:accounts.find(r=>r._id===date)?.count || 0};
  });
  const count=status=>fees.find(r=>r._id===status)?.count || 0;
  return {today,trend,promotions,inquiries:inquiries[0]?.total || 0,waiting:inquiries[0]?.waiting || 0,
    collected:(fees.find(r=>r._id==='COMPLETED')?.paise || 0)/100,
    completed:count('COMPLETED'),failed:count('FAILED'),pending:count('CREATED')+count('PENDING')};
}
async function dailyReview(req,res,next) {
  if (!isMongoConnected()) return res.status(503).json({success:false,message:'Daily review requires MongoDB.'});
  try {
    const data=await sharePendingRead('admin-daily-review',()=>schoolSummary(new Date()));
    return res.set('Cache-Control','no-store').json({success:true,data});
  } catch(error){next(error);}
}
module.exports={dailyReview,schoolSummary};
