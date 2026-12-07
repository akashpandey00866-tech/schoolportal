const { sendOtpEmail } = require('./src/services/emailService');

const testEmail = 'test@example.com'; // Replace with your actual email for testing
const testOtp = '123456';

console.log('Testing OTP email send...');
sendOtpEmail({
  to: testEmail,
  otp: '123456',
  schoolName: 'School Management Portal',
  expiryMinutes: 5
})
  .then(res => console.log('OTP Email Result:', JSON.stringify(res, null, 2)))
  .catch(e => console.error('Error:', e.message));