import React from 'react';
import { HomeView } from '@/components/home-view';
import { getAppDatabase } from '@/lib/app-database';
import { listRecentAuditEvents } from '@/lib/audit';
import { getPublicTransparencySnapshot } from '@/lib/transparency';
import { loadPublicTransparencySnapshotAction } from './actions';

/** Public landing page (`/`), rendered from the live database on every request. */
export default function HomePage() {
  const db = getAppDatabase();
  return (
    <HomeView
      snapshot={getPublicTransparencySnapshot(db)}
      auditHeadHash={listRecentAuditEvents(db, 1)[0]?.hash ?? null}
      onRefreshSnapshot={loadPublicTransparencySnapshotAction}
    />
  );
}
