import LegalShell from "@/components/LegalShell";
import { Link } from "react-router-dom";
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/support";

function H2({ children }) {
  return <h2 className="text-xl font-semibold pt-2">{children}</h2>;
}

export default function Privacy() {
  return (
    <LegalShell
      title="Privacy Policy"
      description="How RecompOne collects, uses, stores, and protects your personal data, health logs, and progress photos, plus your rights and account-deletion options."
      canonicalPath="/privacy"
      updated="December 2, 2026"
    >
      <H2>1. What we collect</H2>
      <p>
        Account information includes your email address, account identifier, and name when
        provided. For App Store subscriptions, our backend verifies purchases with Apple and
        stores account-linked product, transaction, entitlement status, and subscription timing
        information to manage Premium and restores. Apple handles payment; RecompOne does not
        receive your payment-card details.
      </p>
      <p>
        When you create an account and complete onboarding, you provide profile details: age, sex,
        height, current and goal weight, goal, training and cardio days, job activity, average steps,
        and experience level. As you use the app, we store your daily logs (weight, calories, macros,
        steps, sleep, mood, waist), habits, exercise sessions, strength logs, weekly check-ins, and
        decision history. Photos added to your progress timeline are stored locally on your device
        and are not uploaded. AI food-photo and body-composition scans are coming soon and are
        unavailable in this release: their photo-upload and analysis paths are disabled for all
        accounts, including Premium and testers. Barcode scanning is separate from AI photo analysis.
      </p>
      <p>
        When you use AI Coach, your message, recent conversation, and relevant RecompOne profile,
        plan, safety-flag, nutrition, activity, and progress context are processed by an
        authenticated Base44 backend and its configured AI inference provider to generate a reply.
        If you report a reply, we store its bounded message identifier, report category, any
        optional reason you submit, and a bounded copy of the reported AI reply. The reply copy
        may include health-related numbers that the AI repeated from your account context, such as
        calorie or weight information.
      </p>
      <p>
        Meal dictation is optional. When you start it, Apple or your browser&apos;s speech service
        may process audio online to recognize your words. RecompOne does not save audio
        recordings. Recognized text appears in an editable meal description; nothing is logged
        automatically. Only the foods you review and confirm are saved to your food diary and
        daily totals. You can type instead, cancel recording, or control microphone and
        speech-recognition permissions in your device or browser settings.
      </p>

      <H2>2. How we use it</H2>
      <p>
        We use your data to compute your adaptive nutrition and training targets, calculate your
        Recomp Signal and trends, generate weekly check-in summaries and AI coach guidance, and
        display your progress. Reported AI replies are used to investigate safety, quality, and
        policy concerns. We do not sell your data.
      </p>
      <p>
        RecompOne uses Base44 for hosted account records and backend processing. Base44 states
        that data on non-Enterprise plans may be used to train AI models, with no training opt-out
        on those plans. This can include information stored through app forms and account records;
        disabling photo scans does not exclude those records. We have not obtained a binding
        exclusion for this app and do not claim that hosted fitness data or AI requests are
        excluded from training. See{" "}
        <a className="text-teal underline underline-offset-2" href="https://docs.base44.com/Community-and-support/Privacy-and-security">
          Base44&apos;s published data-use terms
        </a>.
      </p>

      <H2>3. Storage &amp; retention</H2>
      <p>
        Your account records are stored in our hosted database and encrypted in transit. We retain
        them while your account is active. The account-deletion workflow requests deletion of your
        hosted records and removes progress photos stored by RecompOne in the current browser or
        app installation; it cannot erase photos in other installations or copies you exported.
        Base44 may retain platform activity logs, analytics and database backups separately from
        app records, and builders cannot directly delete every such copy. Operational
        copies of AI requests and responses—including Coach messages, relevant account context,
        generated replies, and files submitted for optional AI analysis—may remain temporarily in
        provider backups or security logs. We have not confirmed fixed retention periods for all
        Base44 and inference-provider copies, and cannot guarantee immediate or complete removal
        from those systems. For any private scan files uploaded in earlier testing, RecompOne
        cannot currently request immediate deletion through a self-service API. Base44 Customer
        Care must handle the file-deletion request separately; a deletion deadline has not been
        confirmed. Deleting an AnalysisUpload database record does not itself delete its underlying
        file. No new scan files can be uploaded through the disabled RecompOne scan paths in this
        release. We aim to respond to verified deletion requests within 30 days, but that response
        target is not a promise that provider files, logs, or backups have been purged. We will
        explain confirmed outcomes and outstanding provider limitations. AI response reports are
        included in the hosted account-record deletion process, subject to provider retention.
      </p>

      <H2>4. Sharing</H2>
      <p>
        We share data only with service providers that help us operate (e.g., hosting, AI inference)
        subject to their applicable terms, including the Base44 training terms above, or when required by law. Aggregated,
        de-identified analytics may be used to improve the product.
      </p>
      <p>
        If enabled for a build, the app may send de-identified diagnostics to help us fix crashes
        and understand which screens are used: error details, the screen path, app version, and
        basic milestones such as opening the app or completing onboarding. These reports never
        include your name, email, account identifiers, photos, or your health and body metrics, and
        are not used to identify you. Diagnostics are off unless the deployed build turns them on.
      </p>

      <H2>5. Your rights &amp; choices</H2>
      <p>
        You can review and update your profile and preferences at any time, download a copy of the
        records stored for your account (JSON or CSV) from More → Your data, and delete your account.
        If you cannot access the app, use our public{" "}
        <Link className="text-teal underline underline-offset-2 font-medium" to="/delete-account">
          account deletion workflow
        </Link>
        {" "}to request deletion from the email address associated with your account.
      </p>

      <H2>6. Children</H2>
      <p>RecompOne is not intended for anyone under 18.</p>

      <H2>7. Security</H2>
      <p>We use reasonable technical and organizational measures to protect your data, but no system is perfectly secure.</p>

      <H2>8. Changes</H2>
      <p>We may update this policy; material changes will be surfaced in the app.</p>

      <H2>9. Contact</H2>
      <p>
        Questions about privacy or support? Email{" "}
        <a className="text-teal underline underline-offset-2" href={SUPPORT_MAILTO}>
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
      <p>
        For troubleshooting and request instructions, visit{" "}
        <Link className="text-teal underline underline-offset-2" to="/support">RecompOne Support</Link>.
      </p>

      <H2>Health disclaimer</H2>
      <p className="text-muted-foreground">
        RecompOne provides general fitness and nutrition information, not medical advice. RecompOne
        is not a medical device and does not diagnose, treat, cure, or prevent any medical
        condition. Consult a qualified healthcare professional before starting any diet or
        exercise program.
      </p>
    </LegalShell>
  );
}
