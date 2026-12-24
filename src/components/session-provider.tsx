'use client';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  DEFAULT_ROLE,
  DEMO_PERSONAS,
  canPerformAction,
  getNavigationItemsForRole,
  getPersonaByRole,
  type DemoPersona,
  type NavItem,
  type RoleAction,
  type UserRole,
} from '@/lib/session';

/** Shape of the active demo session exposed by `SessionProvider`. */
export interface SessionContextValue {
  readonly role: UserRole;
  readonly persona: DemoPersona;
  readonly personas: readonly DemoPersona[];
  readonly navItems: readonly NavItem[];
  readonly setRole: (nextRole: UserRole) => void;
  readonly canPerform: (action: RoleAction) => boolean;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** Props accepted by `SessionProvider`. */
export interface SessionProviderProps {
  readonly children: React.ReactNode;
  /** Role resolved on the server from the session cookie. */
  readonly initialRole?: UserRole;
  /** Persists the new role in the server session. */
  readonly onRoleChange?: (nextRole: UserRole) => Promise<void>;
}

/**
 * Shares the active persona with client components. The server session is the
 * authority; this copy only decides what the interface offers.
 */
export function SessionProvider({
  children,
  initialRole = DEFAULT_ROLE,
  onRoleChange,
}: SessionProviderProps) {
  const [role, setRoleState] = useState<UserRole>(initialRole);

  const setRole = useCallback(
    (nextRole: UserRole) => {
      setRoleState(nextRole);
      // Setting the cookie in a Server Action also re-renders the current page.
      onRoleChange?.(nextRole).catch(() => setRoleState(role));
    },
    [onRoleChange, role],
  );

  const canPerform = useCallback(
    (action: RoleAction) => canPerformAction(role, action),
    [role],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      role,
      persona: getPersonaByRole(role),
      personas: DEMO_PERSONAS,
      navItems: getNavigationItemsForRole(role),
      setRole,
      canPerform,
    }),
    [role, setRole, canPerform],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** Returns the active role, demo persona, navigation items, and role switcher callbacks. */
export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within a SessionProvider');
  }
  return context;
}
