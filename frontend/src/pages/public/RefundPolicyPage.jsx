import React from 'react';
import { Link } from 'react-router-dom';
import LegalPageLayout, {
  LegalList,
  LegalSection,
  Placeholder,
  PlaceholderNotice,
} from '../../components/public/LegalPageLayout';
import { LEGAL_PLACEHOLDERS as P } from '../../config/legal';

export default function RefundPolicyPage() {
  return (
    <LegalPageLayout
      index="Legal"
      eyebrow="Payments"
      title="Refund & Cancellation Policy"
      lede="How refunds, failed transactions and cancellations are handled for school fee payments made online through Razorpay."
    >
      <PlaceholderNotice />

      <LegalSection title="1. Scope of this policy">
        <p>
          This policy applies to school fee payments made online through this Portal using
          the Razorpay payment gateway. It does not replace the School&apos;s fee policy or
          any statutory rules applicable to the School.
        </p>
      </LegalSection>

      <LegalSection title="2. School fees are generally non-refundable">
        <p>
          School fees paid for tuition, admission, examinations, transport or other school
          services are generally non-refundable once the service or academic period has
          begun, except in the cases listed below or as required by School policy or law.
        </p>
      </LegalSection>

      <LegalSection title="3. Refund situations">
        <p>Refunds may be considered in the following situations:</p>
        <LegalList>
          <li>
            <strong>Duplicate payment:</strong> the same fee was paid more than once for the
            same student and period.
          </li>
          <li>
            <strong>Excess payment:</strong> the amount paid exceeds the amount due on the
            fee ledger.
          </li>
          <li>
            <strong>Failed or incomplete transaction:</strong> the amount was debited from
            your bank or card but the payment was not recorded as successful by the Portal
            and no receipt was generated.
          </li>
          <li>
            <strong>Admission cancellation or withdrawal:</strong> subject to the
            School&apos;s cancellation and fee-adjustment rules:{' '}
            <Placeholder>{P.cancellationPolicy}</Placeholder>.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="4. How to request a refund">
        <p>
          Please contact the School office or the Grievance Officer within{' '}
          <Placeholder>{P.refundRequestWindow}</Placeholder> of the transaction and share:
        </p>
        <LegalList>
          <li>Student name, class and enrolment/student ID (if available).</li>
          <li>Payment date and amount paid.</li>
          <li>Razorpay transaction / payment reference ID and receipt number.</li>
          <li>Reason for the refund request and supporting proof, if any.</li>
        </LegalList>
        <p>
          The School will verify the payment with Razorpay and its fee records. Approved
          refunds are made to the original payment method used for the transaction, unless
          another method is required by law or agreed in writing.
        </p>
      </LegalSection>

      <LegalSection title="5. Refund timelines">
        <p>
          Once approved, the refund will normally be initiated within{' '}
          <Placeholder>{P.refundProcessingTime}</Placeholder>. The final credit timeline may
          depend on Razorpay, the card network or your bank. Any applicable charges
          deducted by the payment gateway or bank will be handled as per the School&apos;s
          policy and applicable law.
        </p>
      </LegalSection>

      <LegalSection title="6. Cancellation of admission or services">
        <p>
          Requests to cancel an admission, withdraw a student, discontinue transport or
          cancel any other paid school service must be submitted in writing to the School
          office. Fee adjustments, if any, will be processed according to the School&apos;s
          policy: <Placeholder>{P.cancellationPolicy}</Placeholder>. This clause should be
          reviewed by a lawyer and aligned with the School&apos;s approved fee policy.
        </p>
      </LegalSection>

      <LegalSection title="7. Failed payments and disputes">
        <p>
          If an amount is debited but the payment fails or is not reflected in the Portal,
          the amount usually reverses automatically to the original payment method within
          the bank&apos;s normal timeline. If it does not, contact the School office with
          the transaction reference so the payment can be reconciled. Please do not raise a
          chargeback without first giving the School a reasonable opportunity to verify and
          resolve the issue.
        </p>
      </LegalSection>

      <LegalSection title="8. Payment gateway charges">
        <p>
          Applicable gateway or convenience charges, if any:{' '}
          <Placeholder>{P.gatewayCharges}</Placeholder>. Fee heads and amounts are described
          on the <Link to="/fee-structure" style={{ color: 'var(--pine)' }}>Fee Structure</Link>{' '}
          page. The School does not collect hidden charges outside the published fee
          structure.
        </p>
      </LegalSection>

      <LegalSection title="9. Contact for refunds">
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
          See also our <Link to="/terms" style={{ color: 'var(--pine)' }}>Terms &amp; Conditions</Link>{' '}
          and <Link to="/privacy-policy" style={{ color: 'var(--pine)' }}>Privacy Policy</Link>.
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
