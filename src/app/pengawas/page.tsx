import React from 'react';
import { OversightPortal } from '@/components/oversight-portal';
import { PageShell } from '@/components/page-shell';
import { RoleGate } from '@/components/role-gate';
import { getAppDatabase } from '@/lib/app-database';
import { getOversightReport } from '@/lib/oversight';
import { canPerformAction } from '@/lib/session';
import { getServerPersona } from '@/lib/server-session';

/** Oversight portal: compliance per cooperative, disputes and the audit log. */
export default async function PengawasPage() {
  const { role } = await getServerPersona();
  return (
    <PageShell>
      {canPerformAction(role, 'VIEW_AUDIT_LOG') ? (
        <OversightPortal report={getOversightReport(getAppDatabase())} />
      ) : (
        <RoleGate
          requiredRole="OVERSIGHT_BODY"
          purpose="meninjau kepatuhan dan keutuhan catatan transaksi"
        />
      )}
    </PageShell>
  );
}
