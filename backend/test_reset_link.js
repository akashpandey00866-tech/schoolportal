const { sendResetLinkEmail } = require('./src/services/emailService');

const testEmail = 'test@example.com';
const testLink = 'http://localhost:5173/reset-password?token=test123';

console.log('Testing reset link email send...');
sendResetLinkEmail({
  to: 'test@example.com',
  resetLink: 'http://localhost:5173/reset-password?token=test123',
  schoolName: 'School Management Portal',
  expiryHours: 1
})
  .then(res => console.log('Reset Link Email Result:', JSON.stringify(res, null, 2)))
  .catch(e => console.error('Error:', e.message));