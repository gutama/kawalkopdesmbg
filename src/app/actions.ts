'use server';

import { cookies } from 'next/headers';
import { getAppDatabase } from '@/lib/app-database';
import { SESSION_COOKIE_NAME, parseRole, type UserRole } from '@/lib/session';
import { getPublicTransparencySnapshot, type PublicTransparencySnapshot } from '@/lib/transparency';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/** Loads the current public dashboard figures. */
export async function loadPublicTransparencySnapshotAction(): Promise<PublicTransparencySnapshot> {
  return getPublicTransparencySnapshot(getAppDatabase());
}

/** Switches the demo persona. This is a demo login, not authentication. */
export async function switchRoleAction(role: UserRole): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, parseRole(role), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.SESSION_COOKIE_SECURE === 'true',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}
