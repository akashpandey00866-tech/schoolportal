// Public legal and grievance details.
// Items wrapped in square brackets are launch placeholders that must be
// replaced with the school's verified details before going live.

export const LEGAL_PLACEHOLDERS = {
  legalEntityName: '[Registered school / legal entity name — to be confirmed]',
  registeredAddress: '[Registered school address — to be confirmed]',
  registrationInfo: '[School registration / affiliation / GSTIN, if applicable — to be confirmed]',
  grievanceOfficerName: '[Grievance Officer name — to be confirmed]',
  grievanceOfficerDesignation: 'Grievance Officer',
  grievanceOfficerEmail: '[grievance.officer@school.example — to be confirmed]',
  grievanceOfficerPhone: '[Grievance Officer phone number — to be confirmed]',
  supportHours: '[Support hours, e.g. Monday–Saturday, 9:00 AM–5:00 PM IST — to be confirmed]',
  refundRequestWindow: '[Refund request window, if any — to be confirmed by school]',
  refundProcessingTime: '[Refund processing time — to be confirmed by school]',
  cancellationPolicy: '[Admission cancellation / fee adjustment terms — to be confirmed by school]',
  feeSchedule: '[Current fee amounts per class and session — to be confirmed by school office]',
  gatewayCharges: '[Applicable payment gateway / convenience charges, if any — to be confirmed]',
  jurisdiction: '[City / district, India — to be confirmed]',
};

export const LEGAL_LAST_UPDATED = '17 December 2026';

export const PUBLIC_POLICY_LINKS = [
  { key: 'privacy', label: 'Privacy Policy', to: '/privacy-policy' },
  { key: 'terms', label: 'Terms & Conditions', to: '/terms' },
  { key: 'refund', label: 'Refund & Cancellation', to: '/refund-policy' },
  { key: 'fees', label: 'Fee Structure', to: '/fee-structure' },
  { key: 'about', label: 'About Us', to: '/about' },
  { key: 'contact', label: 'Contact Us', to: '/contact' },
];

export function getPublicLegalDetails(school = {}) {
  return {
    ...LEGAL_PLACEHOLDERS,
    schoolName: school.schoolName || '',
    schoolAddress: school.address || '',
    schoolPhone: school.phone || '',
    schoolEmail: school.email || '',
  };
}

export default LEGAL_PLACEHOLDERS;
