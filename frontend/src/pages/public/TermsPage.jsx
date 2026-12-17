import React from 'react';
import { Link } from 'react-router-dom';
import LegalPageLayout, {
  LegalList,
  LegalSection,
  Placeholder,
  PlaceholderNotice,
} from '../../components/public/LegalPageLayout';
import { LEGAL_PLACEHOLDERS as P } from '../../config/legal';

export default function TermsPage() {
  return (
    <LegalPageLayout
      index="Legal"
      eyebrow="Terms"
      title="Terms & Conditions"
      lede="The terms that apply when you use this school website and portal, including admission enquiries and online fee payments."
    >
      <PlaceholderNotice />

      <LegalSection title="1. Acceptance of these terms">
        <p>
          This website and school management portal (&ldquo;Portal&rdquo;) is operated by{' '}
          <Placeholder>{P.legalEntityName}</Placeholder> (&ldquo;the School&rdquo;). By
          accessing or using the Portal, you agree to these Terms &amp; Conditions and our{' '}
          <Link to="/privacy-policy" style={{ color: 'var(--pine)' }}>Privacy Policy</Link>.
          If you do not agree, please do not use the Portal.
        </p>
      </LegalSection>

      <LegalSection title="2. Portal use and accounts">
        <LegalList>
          <li>
            Portal accounts are provided by the School to authorised administrators,
            accounts staff, teachers and students. Access is role-based and limited to the
            purpose for which it was granted.
          </li>
          <li>
            You are responsible for keeping your login credentials confidential and for all
            activity under your account. Notify the School office immediately if you suspect
            unauthorised access.
          </li>
          <li>
            You must not attempt to bypass access controls, interfere with the Portal,
            submit false information, or use the Portal for any unlawful purpose.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="3. Admission enquiries are not confirmed admissions">
        <p>
          The admission enquiry form only lets you share details with the School office. It
          does not create a student account, reserve a seat or confirm admission. Admission
          decisions and document verification are handled directly by the School according
          to its admission policy.
        </p>
      </LegalSection>

      <LegalSection title="4. Fees and online payments">
        <LegalList>
          <li>
            School fee heads and amounts are published in the{' '}
            <Link to="/fee-structure" style={{ color: 'var(--pine)' }}>Fee Structure</Link>{' '}
            page and/or communicated by the School office. Amounts shown in the Portal are
            determined by the School and should be verified on your fee receipt.
          </li>
          <li>
            Online fee payments are processed by our third-party payment gateway partner,
            Razorpay. By making a payment, you also agree to the payment gateway&apos;s
            applicable terms and privacy practices.
          </li>
          <li>
            A payment is successful only when confirmed by the payment gateway and recorded
            against the student&apos;s fee ledger by the School. If money is debited but the
            Portal does not show a successful receipt, contact the School office before
            initiating any dispute.
          </li>
          <li>
            Refunds and cancellations for online fee payments are governed by our{' '}
            <Link to="/refund-policy" style={{ color: 'var(--pine)' }}>
              Refund &amp; Cancellation Policy
            </Link>
            .
          </li>
          <li>
            Applicable gateway or convenience charges, if any:{' '}
            <Placeholder>{P.gatewayCharges}</Placeholder>.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="5. Content and intellectual property">
        <p>
          The Portal and its original content, design and functionality are owned by the
          School or its licensors. You may view and use the content for personal or
          authorised school purposes only. You may not copy, reproduce or redistribute
          content without permission from the School.
        </p>
        <p>
          Photographs, notices and other material published by the School office must be
          submitted with the necessary permissions and consents, including parental consent
          where children are identifiable.
        </p>
      </LegalSection>

      <LegalSection title="6. Accuracy of information">
        <p>
          The School aims to keep notices, fee information and portal records accurate and
          up to date, but information may change. Published notices and direct written
          communication from the School office should be treated as the authoritative
          record. The Portal is provided on an &ldquo;as available&rdquo; basis, and the
          School does not guarantee uninterrupted or error-free operation.
        </p>
      </LegalSection>

      <LegalSection title="7. Third-party links and services">
        <p>
          The Portal uses third-party services such as payment gateways, hosting and email
          delivery providers. We are not responsible for the independent policies or
          availability of third-party services, and their use may be subject to their own
          terms.
        </p>
      </LegalSection>

      <LegalSection title="8. Limitation of liability">
        <p>
          To the extent permitted by law, the School is not liable for indirect or
          consequential loss arising from use of the Portal or reliance on information
          published on it. Nothing in these terms excludes liability that cannot be excluded
          under applicable Indian law. This clause, including its scope and enforceability,
          requires legal review before launch.
        </p>
      </LegalSection>

      <LegalSection title="9. Suspension, termination and changes">
        <p>
          The School may suspend or terminate access to the Portal for security,
          maintenance, misuse or administrative reasons. We may update these Terms from time
          to time; the revised version will be effective when published on this page.
        </p>
      </LegalSection>

      <LegalSection title="10. Governing law and disputes">
        <p>
          These Terms are governed by the laws of India. Subject to applicable law and any
          mandatory dispute-resolution process, disputes are subject to the jurisdiction of
          courts at <Placeholder>{P.jurisdiction}</Placeholder>.
        </p>
        <p>
          For questions about these Terms, contact the School office or the Grievance
          Officer:
          <br />
          <Placeholder>{P.grievanceOfficerName}</Placeholder>, {P.grievanceOfficerDesignation}
          <br />
          Email: <Placeholder>{P.grievanceOfficerEmail}</Placeholder>
          <br />
          Phone: <Placeholder>{P.grievanceOfficerPhone}</Placeholder>
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
