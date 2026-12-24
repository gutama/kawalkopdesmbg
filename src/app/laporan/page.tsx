import React from 'react';
import { PageShell } from '@/components/page-shell';
import { WhistleblowerPortal } from '@/components/whistleblower-portal';
import { getAppDatabase } from '@/lib/app-database';
import { getPublicWhistleblowerSnapshot } from '@/lib/whistleblower';
import {
  loadPublicWhistleblowerSnapshotAction,
  submitCommunityReportAction,
  triageCommunityReportAction,
} from './actions';

/** Community reports page. `?deliveryId=` pre-links the form to a delivery. */
export default async function LaporanPage({
  searchParams,
}: {
  searchParams: Promise<{ deliveryId?: string | string[] }>;
}) {
  const { deliveryId } = await searchParams;
  const parsedId = Number(deliveryId);
  const initialDeliveryId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;

  return (
    <PageShell>
      <WhistleblowerPortal
        key={initialDeliveryId ?? 'none'}
        initialSnapshot={getPublicWhistleblowerSnapshot(getAppDatabase())}
        initialDeliveryId={initialDeliveryId}
        onSubmitReport={submitCommunityReportAction}
        onTriageReport={triageCommunityReportAction}
        onRefreshSnapshot={loadPublicWhistleblowerSnapshotAction}
      />
    </PageShell>
  );
}
