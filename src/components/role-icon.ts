import { Building2, ChefHat, Eye, SearchCheck, Tractor, type LucideIcon } from 'lucide-react';
import type { UserRole } from '@/lib/session';

/** Icon used for each role in the header and persona cards. */
export const ROLE_ICON: Record<UserRole, LucideIcon> = {
  KOPERASI_ADMIN: Building2,
  SPPG_STAFF: ChefHat,
  FARMER: Tractor,
  OVERSIGHT_BODY: SearchCheck,
  PUBLIC_OBSERVER: Eye,
};
