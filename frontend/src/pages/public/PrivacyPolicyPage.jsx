import React from 'react';
import { Link } from 'react-router-dom';
import LegalPageLayout, {
  LegalList,
  LegalSection,
  Placeholder,
  PlaceholderNotice,
} from '../../components/public/LegalPageLayout';
import { LEGAL_PLACEHOLDERS as P } from '../../config/legal';

export default function PrivacyPolicyPage() {
  return (
    <LegalPageLayout
      index="Legal"
      eyebrow="Privacy"
      title="Privacy Policy"
      lede="How this school portal collects, uses, stores and protects personal data, in line with the Digital Personal Data Protection Act, 2023 (DPDP Act)."
    >
      <PlaceholderNotice />

      <LegalSection title="1. Who we are">
        <p>
          This school management and result publication portal is operated by{' '}
          <Placeholder>{P.legalEntityName}</Placeholder>, having its registered address at{' '}
          <Placeholder>{P.registeredAddress}</Placeholder> (&ldquo;the School&rdquo;,
          &ldquo;we&rdquo;, &ldquo;us&rdquo;). The School acts as the Data Fiduciary for
          personal data processed through this portal and its public website.
        </p>
        <p>
          Registration and statutory details: <Placeholder>{P.registrationInfo}</Placeholder>.
        </p>
      </LegalSection>

      <LegalSection title="2. Personal data we collect">
        <p>We collect only the personal data needed to run the portal and respond to enquiries:</p>
        <LegalList>
          <li>
            <strong>Admission enquiries:</strong> student name, parent or guardian name, phone
            number, optional email address, optional class of interest and optional message.
          </li>
          <li>
            <strong>Portal accounts:</strong> name, email address, role, portal activity,
            and, where applicable, enrolment or staff identifiers.
          </li>
          <li>
            <strong>Academic and attendance records:</strong> marks, results, attendance and
            related records entered by authorised school staff.
          </li>
          <li>
            <strong>Fee and payment records:</strong> fee ledger entries, receipts and
            payment status. Online payments are processed by our payment gateway partner;
            we do not store full card or bank credentials on this portal.
          </li>
          <li>
            <strong>Website content:</strong> notices, facilities and photographs published
            by the school office, which may include images of students or staff only where
            the School has a lawful basis to publish them.
          </li>
          <li>
            <strong>Technical data:</strong> basic server logs and security information
            needed to operate and protect the portal.
          </li>
          <li>
            <strong>Optional activity monitoring:</strong> if enabled by the School, the
            portal records IP address, broad device type, visited page, general click
            category, and account name, ID and role when signed in. Activity events are retained
            for seven days; form entries, passwords, query strings and button text are not
            recorded. IP access-control actions are kept in security audit logs under the
            School's separate audit retention policy.
          </li>
        </LegalList>
        <p>
          We do not ask for sensitive identity documents, financial account credentials or
          other unnecessary personal data through the public website.
        </p>
      </LegalSection>

      <LegalSection title="3. Why we use personal data and our lawful basis">
        <p>We process personal data for the following purposes:</p>
        <LegalList>
          <li>Responding to admission and general enquiries submitted by you.</li>
          <li>Creating and administering school portal accounts and access permissions.</li>
          <li>Maintaining academic, attendance, fee and result records for the School.</li>
          <li>Processing school fee payments and generating receipts.</li>
          <li>Publishing school notices and website information authorised by the School.</li>
          <li>Maintaining security, preventing misuse and meeting legal obligations.</li>
        </LegalList>
        <p>
          Under the DPDP Act, 2023, we rely on your consent where required, and on
          legitimate uses permitted by law (such as performing duties in the public interest
          or complying with legal obligations). Where consent is the basis, you may withdraw
          it at any time by contacting the Grievance Officer. Withdrawal does not affect
          processing already carried out or records the School is required to keep by law.
        </p>
      </LegalSection>

      <LegalSection title="4. Consent and children's data">
        <p>
          The admission enquiry form includes an unticked consent checkbox confirming that
          you agree to the School using the details you provide to respond to your enquiry.
          Submitting the form is optional and is not a condition for visiting the website.
        </p>
        <p>
          Some portal records relate to students below 18 years of age. Before collecting or
          processing a child&apos;s personal data, the School must obtain verifiable consent
          from a parent or lawful guardian in accordance with Section 9 of the DPDP Act,
          2023, and must not process children&apos;s data in a way that is detrimental to
          their well-being. The School&apos;s parental consent workflow and record-keeping
          for minor students must be confirmed and legally reviewed before launch.
        </p>
      </LegalSection>

      <LegalSection title="5. Sharing of personal data">
        <p>We do not sell personal data. We may share data only as necessary with:</p>
        <LegalList>
          <li>
            Service providers that host the portal, deliver email or process payments,
            including our payment gateway partner Razorpay for school fee transactions,
            under appropriate contractual and security obligations.
          </li>
          <li>
            Authorised school staff and administrators who need access to perform their
            duties.
          </li>
          <li>
            Government authorities or regulators where disclosure is required by law.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="6. Data retention and security">
        <p>
          We retain personal data only for as long as needed for the purposes described
          above or as required by applicable law and school record-keeping rules. Retention
          periods for admission enquiries, student records and payment records should be
          confirmed by the School and its legal advisers.
        </p>
        <p>
          We use reasonable technical and organisational safeguards, including access
          controls, authentication, password hashing, transport security and audit logging,
          to protect personal data. No internet transmission or storage system is completely
          secure, and users should protect their portal credentials.
        </p>
      </LegalSection>

      <LegalSection title="7. Your rights as a Data Principal">
        <p>Subject to applicable law, you may ask to:</p>
        <LegalList>
          <li>Access a summary of personal data we hold about you and how it is processed.</li>
          <li>Correct inaccurate or incomplete personal data.</li>
          <li>Erase personal data that is no longer needed for its purpose, subject to legal retention requirements.</li>
          <li>Withdraw consent previously given.</li>
          <li>Nominate another person to exercise your rights in case of death or incapacity.</li>
          <li>Raise a grievance with the School&apos;s Grievance Officer.</li>
        </LegalList>
        <p>
          To exercise these rights, contact the Grievance Officer using the details in the
          Contact Us page or the footer of this website. We may need to verify your identity
          before acting on a request.
        </p>
      </LegalSection>

      <LegalSection title="8. Cookies and local storage">
        <p>
          This website does not currently load non-essential analytics, advertising or
          tracking scripts. We use browser local storage only for essential portal
          functions such as maintaining your sign-in session and remembering your selected
          display theme. If non-essential trackers are added in future, we will update this
          policy and seek consent before enabling them.
        </p>
      </LegalSection>

      <LegalSection title="9. Grievance redressal">
        <p>
          Grievance Officer: <Placeholder>{P.grievanceOfficerName}</Placeholder>,{' '}
          {P.grievanceOfficerDesignation}
          <br />
          Email: <Placeholder>{P.grievanceOfficerEmail}</Placeholder>
          <br />
          Phone: <Placeholder>{P.grievanceOfficerPhone}</Placeholder>
          <br />
          Support hours: <Placeholder>{P.supportHours}</Placeholder>
        </p>
        <p>
          If you are not satisfied with our response, you may have the right to approach the
          Data Protection Board of India under the DPDP Act, 2023.
        </p>
      </LegalSection>

      <LegalSection title="10. Changes to this policy">
        <p>
          We may update this Privacy Policy to reflect changes in the portal, legal
          requirements or School practices. The updated version will be published on this
          page with a revised &ldquo;Last updated&rdquo; date.
        </p>
        <p>
          See also our <Link to="/terms" style={{ color: 'var(--pine)' }}>Terms &amp; Conditions</Link>,{' '}
          <Link to="/refund-policy" style={{ color: 'var(--pine)' }}>Refund &amp; Cancellation Policy</Link>{' '}
          and <Link to="/contact" style={{ color: 'var(--pine)' }}>Contact Us</Link> page.
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
