export type SaveState = { status: 'saving' } | { status: 'saved' } | { status: 'error'; message: string };

export default function SaveStatus({
  what,
  state,
  signedIn,
  onSignIn,
  onSave,
}: {
  /** e.g. "flowchart" */
  what: string;
  state?: SaveState;
  signedIn: boolean;
  onSignIn: () => void;
  onSave: () => void;
}) {
  const link = 'text-brand underline underline-offset-2';
  return (
    <p className="mb-3 text-sm text-gray-600" aria-live="polite">
      {!signedIn ? (
        <>
          <button type="button" onClick={onSignIn} className={link}>
            Sign in with Google
          </button>{' '}
          to save this {what}. It disappears when you close or reload the page.
        </>
      ) : state?.status === 'saved' ? (
        `Your ${what} is saved.`
      ) : state?.status === 'saving' ? (
        'Saving…'
      ) : (
        <>
          {state?.message ?? 'Not saved.'}{' '}
          <button type="button" onClick={onSave} className={link}>
            {state ? 'Try again' : 'Save it'}
          </button>
        </>
      )}
    </p>
  );
}
