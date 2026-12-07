const { verifySmtpConnection } = require('./src/services/emailService');

verifySmtpConnection()
  .then(res => console.log('SMTP Verification:', JSON.stringify(res, null, 2)))
  .catch(e => console.error('Error:', e.message));