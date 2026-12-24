import { seedDatabase } from '@/db/seed';
import { getPublicTransparencySnapshot, type PublicTransparencySnapshot } from '@/lib/transparency';
import {
  getPublicWhistleblowerSnapshot,
  type PublicWhistleblowerSnapshot,
} from '@/lib/whistleblower';
import { createTestDatabase } from './db';

/** Public snapshots built from the seeded demo data. */
export function createSeededSnapshots(): {
  readonly transparency: PublicTransparencySnapshot;
  readonly reports: PublicWhistleblowerSnapshot;
} {
  const db = createTestDatabase();
  try {
    seedDatabase(db);
    return {
      transparency: getPublicTransparencySnapshot(db),
      reports: getPublicWhistleblowerSnapshot(db),
    };
  } finally {
    db.$client.close();
  }
}
