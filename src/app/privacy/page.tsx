import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from '@/components/portal/PortalHeader';

// Google's sign-in settings link here. Update it in the same pull request as any change
// to what the app stores or sends.

const CONTACT_EMAIL = 'd.a-santos.2023@mymail.jcsu.edu';

export const metadata: Metadata = {
  title: 'Privacy | FlowAlgo',
  description: 'What FlowAlgo stores, what it sends to Claude, and how to delete it.',
};

export default function PrivacyPage() {
  return (
    <>
      <header className="bg-navy-900">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-4 sm:px-8">
          <LogoMark className="h-10 w-9" />
          <Link href="/" className="text-xl font-medium tracking-tight text-gold-400">
            FlowAlgo
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-8">
        <h1 className="text-3xl font-bold text-navy-900">Privacy</h1>
        <p className="mt-2 text-sm text-gray-500">Last updated December 28, 2026</p>
        <p className="mt-6 leading-7 text-gray-700">
          FlowAlgo turns notes into flowcharts and degree requirements into course routes. You can use it without signing
          in. This page says what happens to what you enter.
        </p>

        <Section title="What is sent to Claude">
          <p>
            FlowAlgo uses Claude, an AI model from Anthropic. When you generate a flowchart, your notes and any PDF you
            attached are sent to Anthropic. The notes, the chart, and any passages quoted from the PDF are then sent again
            to write the explanations. When you look for degree routes, your major, minor, finished courses, and the
            requirements you pasted are sent. Nothing is sent when you pick one of the built-in majors.
          </p>
          <p>
            FlowAlgo doesn&apos;t add your name or email address to these requests. Anthropic handles them under its{' '}
            <External href="https://www.anthropic.com/legal/commercial-terms">commercial terms</External>. Leave out
            anything you don&apos;t want to share, such as ID numbers or other people&apos;s details.
          </p>
        </Section>

        <Section title="If you sign in with Google">
          <p>
            FlowAlgo asks Google for your name, email address, and profile picture. They are used only to sign you in, show
            which account you are using, and keep your saved work separate from everyone else&apos;s. FlowAlgo can&apos;t see
            your Google password, Gmail, or files.
          </p>
          <p>The sign-in service also keeps a record of your sign-ins, which can include your IP address and browser type.</p>
        </Section>

        <Section title="What is saved">
          <p>If you are signed in, FlowAlgo saves:</p>
          <ul className="list-disc space-y-1 pl-6">
            <li>
              Flowcharts: your notes, the chart, its explanations, passages quoted from your PDF, and the PDF&apos;s name.
              The PDF itself is not saved.
            </li>
            <li>
              Degree plans: your major, minor, finished courses, the requirements you pasted, Claude&apos;s reading of them,
              and your timeline settings.
            </li>
          </ul>
          <p>
            If you aren&apos;t signed in, your work isn&apos;t saved to an account and disappears when you close or reload the
            page. If you then choose to sign in, your browser holds it while you visit Google, and it is saved to your
            account when you return.
          </p>
        </Section>

        <Section title="Who handles it">
          <p>
            The site runs on Vercel, and saved work and sign-in details are stored with Neon in the United States. Vercel,
            Neon, Google, and Anthropic process data so that FlowAlgo works. FlowAlgo doesn&apos;t sell your data or use it
            for advertising. The people who run FlowAlgo can reach saved work in the database, for example to fix a problem
            or make a backup.
          </p>
          <p>
            FlowAlgo uses cookies only to keep you signed in. Your IP address is also used briefly to limit how many
            requests one visitor can make.
          </p>
        </Section>

        <Section title="Deleting your data">
          <p>
            Saved work is kept until you delete it. You can delete flowcharts in the History tab and plans in the Degree
            Routes tab. Deleted work can remain in backups.
          </p>
          <p>
            You can remove FlowAlgo&apos;s access in your{' '}
            <External href="https://myaccount.google.com/connections">Google Account</External>. That doesn&apos;t delete
            your saved work, so delete it here first.
          </p>
          <p>
            To have your account and everything saved in it deleted, or to ask a question about your data, email{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="break-words text-brand underline underline-offset-2">
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </Section>
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 space-y-3 leading-7 text-gray-700">
      <h2 className="text-xl font-bold text-navy-900">{title}</h2>
      {children}
    </section>
  );
}

function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-brand underline underline-offset-2">
      {children}
    </a>
  );
}
