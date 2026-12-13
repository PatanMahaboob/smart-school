import type { Metadata } from "next";
import { PageHero, Section } from "@/components/site/SiteChrome";

export const metadata: Metadata = { title: "Privacy & data protection" };

export default function Privacy() {
  return (
    <>
      <PageHero title="Privacy & data protection" />
      <Section>
        <div className="prose-plain max-w-3xl text-slate-700">
          <p>We process personal data of students, parents and staff only to deliver education and school administration, in line with the Digital Personal Data Protection Act, 2023.</p>
          <p><strong>Children&apos;s data.</strong> Student data is collected with verifiable parental consent through the admission form. We do not use children&apos;s data for tracking, behavioural monitoring or targeted advertising.</p>
          <p><strong>Access.</strong> Parents can only see their own children&apos;s records. Staff access is limited by role and every sensitive action is recorded in an audit log.</p>
          <p><strong>Messaging.</strong> WhatsApp messages are sent only to parents who opted in, using templates approved by Meta. Email and in-portal notices are used otherwise.</p>
          <p><strong>Storage & security.</strong> Documents are stored privately and shared only through short-lived signed links. Passwords are hashed with Argon2id. Payment card/UPI details are handled by the payment gateway and never stored by the school.</p>
          <p><strong>Retention & your rights.</strong> Delivery logs are purged after the retention period configured by the school. To access, correct or erase your data, or withdraw consent, contact the school office.</p>
        </div>
      </Section>
    </>
  );
}
