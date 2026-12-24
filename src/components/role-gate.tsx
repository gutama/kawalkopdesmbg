'use client';

import React from 'react';
import { UserCheck } from 'lucide-react';
import { useSession } from '@/components/session-provider';
import { getPersonaByRole, type UserRole } from '@/lib/session';

/** Shown instead of a portal when the active role may not open it. */
export function RoleGate({
  requiredRole,
  purpose,
}: {
  readonly requiredRole: UserRole;
  /** What the visitor can do after switching, e.g. "mencatat pembelian hasil panen". */
  readonly purpose: string;
}) {
  const { persona, setRole } = useSession();
  const requiredLabel = getPersonaByRole(requiredRole).roleLabel;

  return (
    <section className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-stone-900 shadow-xs">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-amber-900">
            <UserCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h1 className="text-base font-bold">Halaman ini khusus {requiredLabel}</h1>
          </div>
          <p className="text-sm text-stone-700">
            Peran Anda sekarang <span className="font-semibold">{persona.roleLabel}</span>. Beralih
            ke peran {requiredLabel} untuk {purpose}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRole(requiredRole)}
          className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-800"
        >
          Beralih ke Peran {requiredLabel}
        </button>
      </div>
    </section>
  );
}
