import React from 'react';
import { Link } from 'react-router-dom';
import LegalPageLayout, {
  LegalList,
  LegalSection,
  Placeholder,
  PlaceholderNotice,
} from '../../components/public/LegalPageLayout';
import { LEGAL_PLACEHOLDERS as P } from '../../config/legal';

const FEE_HEADS = [
  {
    head: 'Tuition fee',
    when: 'Per term / academic session as notified by the School',
  },
  {
    head: 'Admission or registration fee (if applicable)',
    when: 'One-time at admission, if charged by the School',
  },
  {
    head: 'Examination fee (if applicable)',
    when: 'Per examination or term, as notified by the School',
  },
  {
    head: 'Transport fee (optional)',
    when: 'Only for students using school transport, based on route',
  },
  {
    head: 'Books, uniform or activity charges (if applicable)',
    when: 'As notified by the School office',
  },
];

export default function FeeStructurePage() {
  return (
    <LegalPageLayout
      index="Fees"
      eyebrow="Pricing"
      title="Fee structure overview"
      lede="A transparent summary of the fee heads used by the School and how online fee payments work. There are no hidden charges beyond the published fee structure."
    >
      <PlaceholderNotice />

      <LegalSection title="Current fee schedule">
        <p>
          The School determines the fee amount for each class and academic session. The
          current published schedule is: <Placeholder>{P.feeSchedule}</Placeholder>. Please
          confirm the exact amount for your child&apos;s class with the School office or on
          the official fee notice before making a payment.
        </p>
      </LegalSection>

      <LegalSection title="Fee heads">
        <p>
          Fees are collected only under the heads published by the School. Depending on the
          class and facilities opted for, the School may charge:
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <caption className="sr-only">Typical school fee heads</caption>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--rule)' }}>
                <th scope="col" className="py-2 pr-4 font-medium" style={{ color: 'var(--ink)' }}>
                  Fee head
                </th>
                <th scope="col" className="py-2 font-medium" style={{ color: 'var(--ink)' }}>
                  When it applies
                </th>
                <th scope="col" className="py-2 pl-4 font-medium" style={{ color: 'var(--ink)' }}>
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {FEE_HEADS.map((item) => (
                <tr key={item.head} style={{ borderBottom: '1px solid var(--rule)' }}>
                  <th scope="row" className="py-3 pr-4 font-medium align-top" style={{ color: 'var(--ink)' }}>
                    {item.head}
                  </th>
                  <td className="py-3 align-top" style={{ color: 'var(--ink-soft)' }}>
                    {item.when}
                  </td>
                  <td className="py-3 pl-4 align-top" style={{ color: 'var(--ink-soft)' }}>
                    <Placeholder>As per School fee notice</Placeholder>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </LegalSection>

      <LegalSection title="How online payment works">
        <LegalList>
          <li>
            Online fee payments are processed securely by Razorpay. After a successful
            payment, the School&apos;s accounts office records the payment against the
            student&apos;s fee ledger and a receipt can be generated from the Portal.
          </li>
          <li>
            You should pay only the fee amount shown for your child&apos;s class and
            session. If the Portal shows an amount that does not match the School&apos;s fee
            notice, stop and contact the School office before paying.
          </li>
          <li>
            Applicable payment gateway or convenience charges, if any:{' '}
            <Placeholder>{P.gatewayCharges}</Placeholder>. Any such charge will be disclosed
            before you confirm payment.
          </li>
          <li>
            The Portal does not collect cash, and no staff member should ask you to send
            school fees to a personal account or personal UPI ID.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Late payment, refunds and receipts">
        <p>
          Due dates, late-fee rules and concessions are set by the School and communicated
          through official notices. For refunds, duplicate payments or failed transactions,
          see our{' '}
          <Link to="/refund-policy" style={{ color: 'var(--pine)' }}>
            Refund &amp; Cancellation Policy
          </Link>
          . Keep your payment receipt and transaction reference for any queries.
        </p>
      </LegalSection>

      <LegalSection title="Questions about fees">
        <p>
          Contact the School office or the Grievance Officer:
          <br />
          <Placeholder>{P.grievanceOfficerName}</Placeholder>, {P.grievanceOfficerDesignation}
          <br />
          Email: <Placeholder>{P.grievanceOfficerEmail}</Placeholder>
          <br />
          Phone: <Placeholder>{P.grievanceOfficerPhone}</Placeholder>
          <br />
          Support hours: <Placeholder>{P.supportHours}</Placeholder>
        </p>
      </LegalSection>
    </LegalPageLayout>
  );
}
