import api from './api';
import { downloadReceiptPDF, printReceiptPDF } from './receiptPdfService';

const referenceId = value => value == null ? '' : String(value.id || value._id || value);

// Resolve only records already available to the signed-in role. Missing optional
// details do not block an existing download or print action.
export async function getReceiptContext(payment, user, existingFee = null, existingProfile = null) {
  const feeId = referenceId(payment.studentFeeId);
  const studentId = referenceId(payment.studentId || payment.legacyStudentId);
  const canViewStudent = Boolean(user?.isOwner || ['admin', 'super_admin'].includes(user?.role));
  const feeRequest = !existingFee && feeId ? api.get(`/accounts/student-fees/${encodeURIComponent(feeId)}`, { timeout: 5000 }) : Promise.resolve(null);
  let profileRequest = Promise.resolve(null);
  if (!existingProfile && user?.role === 'student') profileRequest = api.get('/students/me', { timeout: 5000 });
  else if (!existingProfile && canViewStudent && studentId) profileRequest = api.get(`/students/${encodeURIComponent(studentId)}`, { timeout: 5000 });
  const [feeResult, profileResult] = await Promise.allSettled([feeRequest, profileRequest]);
  const successful = result => result.status === 'fulfilled' && result.value?.data?.success ? result.value.data.data : null;
  return { fee: existingFee || successful(feeResult), profile: existingProfile || successful(profileResult) };
}

export async function downloadReceiptWithDetails(payment, settings, user, fee = null, profile = null) {
  const context = await getReceiptContext(payment, user, fee, profile);
  downloadReceiptPDF(payment, settings, context.fee, context.profile);
}

export async function printReceiptWithDetails(payment, settings, user, fee = null, profile = null) {
  const targetWindow = window.open('', '_blank');
  try {
    const context = await getReceiptContext(payment, user, fee, profile);
    printReceiptPDF(payment, settings, context.fee, context.profile, targetWindow);
  } catch (error) {
    if (targetWindow && !targetWindow.closed) targetWindow.close();
    throw error;
  }
}
