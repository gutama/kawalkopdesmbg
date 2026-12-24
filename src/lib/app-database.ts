import { getDatabase, type AppDatabase } from '@/db/client';
import { ensureInitializedDatabase } from '@/lib/procurement-service';

/** Returns the shared database, migrated and loaded with demo data. */
export function getAppDatabase(): AppDatabase {
  const db = getDatabase();
  ensureInitializedDatabase(db);
  return db;
}
