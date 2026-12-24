import React from 'react';
import { PageShell } from '@/components/page-shell';
import { RoleGate } from '@/components/role-gate';
import { SppgReceivingWorkspace } from '@/components/sppg-receiving-workspace';
import { getAppDatabase } from '@/lib/app-database';
import { listKitchenDeliveries } from '@/lib/receiving';
import { getServerPersona } from '@/lib/server-session';
import { completeDeliveryVerificationAction, lookupDeliveryByQrTokenAction } from './actions';

/** Kitchen receiving: scan the driver's QR, inspect, photograph and sign or reject. */
export default async function SppgReceivingPage() {
  const { kitchenId } = await getServerPersona();
  if (kitchenId === undefined) {
    return (
      <PageShell>
        <RoleGate
          requiredRole="SPPG_STAFF"
          purpose="memindai QR Surat Jalan dan memeriksa barang masuk"
        />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <SppgReceivingWorkspace
        initialDeliveries={await listKitchenDeliveries(getAppDatabase(), kitchenId)}
        onLookupToken={lookupDeliveryByQrTokenAction}
        onVerifyDelivery={completeDeliveryVerificationAction}
      />
    </PageShell>
  );
}
