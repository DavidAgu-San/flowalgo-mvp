'use client';

import { useState } from 'react';

/** Asks once more before it acts. Moving away from it cancels. */
export default function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
      onBlur={() => setAsking(false)}
      className={`text-sm underline underline-offset-2 ${asking ? 'font-medium text-red-700' : 'text-gray-500'}`}
    >
      {asking ? confirm : label}
    </button>
  );
}
