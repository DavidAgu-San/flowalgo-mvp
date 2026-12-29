'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import ConfirmButton from '@/components/ConfirmButton';
import DegreePlanner from '@/components/DegreePlanner';
import PortalCard from '@/components/portal/PortalCard';
import { termName, type SavedPlan, type SavedPlanSummary } from '@/lib/degree';
import { savedPlans } from '@/lib/savedWorkClient';

/** The degree planner, with the student's saved plans above it. */
export default function DegreeTab({
  accountId,
  restoredPlan,
  unsavedPlanRef,
  onSignIn,
}: {
  /** Undefined when nobody is signed in. */
  accountId?: string;
  /** A plan made before signing in, which still has to be saved. */
  restoredPlan: SavedPlan | null;
  /** Kept up to date with the plan on screen while it isn't saved, for signing in. */
  unsavedPlanRef: RefObject<SavedPlan | null>;
  onSignIn?: () => void;
}) {
  const [plans, setPlans] = useState<SavedPlanSummary[]>([]);
  const [error, setError] = useState('');
  // Each change of "key" starts the planner over with "plan".
  const [opened, setOpened] = useState({ key: 0, plan: restoredPlan, saved: false });
  const onScreen = useRef<string | null>(restoredPlan?.id ?? null);

  const start = (plan: SavedPlan | null) => {
    onScreen.current = plan?.id ?? null;
    unsavedPlanRef.current = null;
    setOpened(({ key }) => ({ key: key + 1, plan, saved: plan !== null }));
  };

  useEffect(() => {
    if (!accountId) return;
    savedPlans.list().then(
      // A plan saved while this was loading is already in the list.
      (list) => setPlans((now) => [...now.filter((p) => !list.some((l) => l.id === p.id)), ...list]),
      (err) => setError(err.message),
    );
  }, [accountId]);

  async function attempt(action: () => Promise<void>) {
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const open = (id: string) => attempt(async () => start(await savedPlans.open(id)));
  const remove = (id: string) =>
    attempt(async () => {
      await savedPlans.remove(id);
      setPlans((list) => list.filter((plan) => plan.id !== id));
      // Otherwise the next change on screen would save it again.
      if (onScreen.current === id) start(null);
    });

  function handleSaved({ id, major, minor, settings }: SavedPlan) {
    if (unsavedPlanRef.current?.id === id) unsavedPlanRef.current = null;
    setPlans((list) =>
      list.some((plan) => plan.id === id)
        ? list.map((plan) => (plan.id === id ? { ...plan, settings } : plan))
        : [{ id, major, minor, settings, createdAt: new Date().toISOString() }, ...list],
    );
  }

  return (
    <>
      {error && <p className="mb-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {plans.length > 0 && (
        <PortalCard title="Saved Plans" pinned={false} className="mb-6">
          <ul className="divide-y divide-gray-200">
            {plans.map((plan) => (
              <li key={plan.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
                <span className="text-gray-700">
                  <span className="font-medium text-navy-900">
                    {plan.major}
                    {plan.minor && `, ${plan.minor} minor`}
                  </span>
                  <span className="block text-sm text-gray-500">
                    {termName(plan.settings.start)} to {termName(plan.settings.target)} · saved{' '}
                    {new Date(plan.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <button type="button" onClick={() => open(plan.id)} className="text-brand underline underline-offset-2">
                    Open plan
                  </button>
                  <ConfirmButton label="Delete" confirm="Delete for good" onConfirm={() => remove(plan.id)} />
                </span>
              </li>
            ))}
          </ul>
        </PortalCard>
      )}
      <DegreePlanner
        key={opened.key}
        initial={opened.plan}
        initialSaved={opened.saved}
        accountId={accountId}
        onSignIn={onSignIn}
        onPlan={(plan) => {
          onScreen.current = plan.id;
          if (!accountId) unsavedPlanRef.current = plan;
        }}
        onSaved={handleSaved}
      />
    </>
  );
}
