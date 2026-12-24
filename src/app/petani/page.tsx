import React from 'react';
import { FarmerPortal } from '@/components/farmer-portal';
import { PageShell } from '@/components/page-shell';
import { RoleGate } from '@/components/role-gate';
import { getAppDatabase } from '@/lib/app-database';
import { todayInJakarta } from '@/lib/dates';
import { getFarmerWorkspace } from '@/lib/farmer';
import { getServerPersona } from '@/lib/server-session';
import { answerPurchaseAction, offerSupplyAction } from './actions';

/** Farmer portal: supply offers, purchase receipts and benchmark prices. */
export default async function PetaniPage() {
  const { farmerId } = await getServerPersona();
  return (
    <PageShell>
      {farmerId === undefined ? (
        <RoleGate requiredRole="FARMER" purpose="menawarkan panen dan mencocokkan nota pembelian" />
      ) : (
        <FarmerPortal
          workspace={getFarmerWorkspace(getAppDatabase(), farmerId)}
          today={todayInJakarta()}
          onOfferSupply={offerSupplyAction}
          onAnswerPurchase={answerPurchaseAction}
        />
      )}
    </PageShell>
  );
}
