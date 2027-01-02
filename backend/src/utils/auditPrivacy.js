// Redact only the response copy. Preserve timestamps and ObjectIds and leave
// the append-only audit trail untouched.
function redact(value, key = '') {
  if (value == null) return value;
  if (/password|secret|token|authorization|signature|passphrase|privatekey|apikey|otp|^pin$/i.test(key))
    return '[redacted]';
  if (value instanceof Date || value?._bsontype) return value;
  if (Array.isArray(value)) return value.map(item=>redact(item,key));
  if (typeof value==='object') return Object.fromEntries(Object.entries(value).map(([name,item])=>[name,redact(item,name)]));
  if (/phone|mobileNumber|accountNumber|aadhaar/i.test(key)) return '****'+String(value).slice(-2);
  if (typeof value==='string') return value.replace(/[^\s@]+@[^\s@]+/g,'[email hidden]');
  return value;
}
module.exports={redact};
