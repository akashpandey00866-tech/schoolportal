const ipaddr = require('ipaddr.js');

function normalizeIp(value) {
  const raw = String(value || '').trim();
  if (!ipaddr.isValid(raw)) return null;
  const address = ipaddr.process(raw);
  return address.kind() === 'ipv6' ? address.toNormalizedString() : address.toString();
}

module.exports = { normalizeIp };
