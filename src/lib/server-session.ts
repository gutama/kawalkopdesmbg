import { cookies } from 'next/headers';
import {
  SESSION_COOKIE_NAME,
  getPersonaByRole,
  parseRole,
  type DemoPersona,
} from '@/lib/session';

/**
 * Returns who is making the current request. Pages and Server Actions must take
 * the role and organisation from here and never from the request body.
 *
 * The cookie only selects a demo persona. Before real data is used, replace the
 * body of this function with a lookup in a real authentication system.
 */
export async function getServerPersona(): Promise<DemoPersona> {
  const store = await cookies();
  return getPersonaByRole(parseRole(store.get(SESSION_COOKIE_NAME)?.value));
}
