import React from 'react';
import { DispatchOrderBuilder } from '@/components/dispatch-order-builder';
import { PageShell } from '@/components/page-shell';
import { ProcurementWorkspace } from '@/components/procurement-workspace';
import { RoleGate } from '@/components/role-gate';
import { getAppDatabase } from '@/lib/app-database';
import { todayInJakarta } from '@/lib/dates';
import { getCooperativeDispatches } from '@/lib/dispatch';
import { getCooperativeProcurementWorkspace } from '@/lib/procurement-service';
import { getServerPersona } from '@/lib/server-session';
import {
  createDeliveryDispatchAction,
  dispatchProcurementPoolAction,
  recordFarmerProcurementAction,
} from './actions';

/** Cooperative portal: procurement, fair prices, dispatch orders and QR passes. */
export default async function KoperasiPage() {
  const { cooperativeId } = await getServerPersona();
  // Passes contain QR tokens and phone numbers, so nothing is loaded for other roles.
  if (cooperativeId === undefined) {
    return (
      <PageShell>
        <RoleGate
          requiredRole="KOPERASI_ADMIN"
          purpose="mencatat pembelian hasil panen dan menerbitkan Surat Jalan"
        />
      </PageShell>
    );
  }

  const db = getAppDatabase();
  const workspace = getCooperativeProcurementWorkspace(db, cooperativeId);
  const dispatches = await getCooperativeDispatches(db, cooperativeId);

  return (
    <PageShell>
      <ProcurementWorkspace
        initialWorkspace={workspace}
        onSubmitProcurement={recordFarmerProcurementAction}
      />
      <DispatchOrderBuilder
        cooperative={workspace.cooperative}
        kitchens={workspace.kitchens}
        farmers={workspace.farmers}
        commodities={workspace.commodities}
        initialDispatches={dispatches}
        today={todayInJakarta()}
        onCreateDispatch={createDeliveryDispatchAction}
        onDispatchPool={dispatchProcurementPoolAction}
      />
    </PageShell>
  );
}
