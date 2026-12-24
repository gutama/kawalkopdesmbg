/**
 * Role definitions and demo personas for KawalKopdesMBG.
 *
 * Anyone can pick any persona: this is a demo login, not authentication. The
 * server reads the active role from a cookie (see `lib/server-session.ts`),
 * which is the single place to plug in real accounts.
 */

/** Supported user roles across the KawalKopdesMBG platform. */
export const USER_ROLES = [
  'KOPERASI_ADMIN',
  'SPPG_STAFF',
  'FARMER',
  'OVERSIGHT_BODY',
  'PUBLIC_OBSERVER',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Default role when a visitor first opens the platform without an active session. */
export const DEFAULT_ROLE: UserRole = 'PUBLIC_OBSERVER';

/** Cookie holding the active demo role. */
export const SESSION_COOKIE_NAME = 'kawalkopdes_active_role';

/** Actions guarded by role-based access checks in UI and Server Actions. */
export const ROLE_ACTIONS = [
  'RECORD_PROCUREMENT',
  'CREATE_DISPATCH',
  'VERIFY_DELIVERY',
  'VIEW_PUBLIC_DASHBOARD',
  'SUBMIT_REPORT',
  'TRIAGE_REPORT',
  'OFFER_SUPPLY',
  'CONFIRM_PURCHASE',
  'VIEW_AUDIT_LOG',
] as const;
export type RoleAction = (typeof ROLE_ACTIONS)[number];

/** Pre-configured demo persona representing a realistic Indonesian stakeholder. */
export interface DemoPersona {
  readonly id: string;
  readonly role: UserRole;
  readonly name: string;
  readonly roleLabel: string;
  readonly organization: string;
  readonly location: string;
  readonly description: string;
  readonly cooperativeId?: number;
  readonly kitchenId?: number;
  readonly farmerId?: number;
}

/** Navigation item rendered in the responsive header for a specific role. */
export interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly description: string;
  readonly badge?: string;
}

/** Pre-populated demo personas aligned with the seeded Subang cooperative and SPPG data. */
export const DEMO_PERSONAS: readonly DemoPersona[] = [
  {
    id: 'persona-koperasi-subang',
    role: 'KOPERASI_ADMIN',
    name: 'Pak Tatang Ruhiyat',
    roleLabel: 'Pengurus Koperasi',
    organization: 'Koperasi Desa Merah Putih Cibogo',
    location: 'Kabupaten Subang, Jawa Barat',
    description:
      'Catat serapan hasil tani lokal, cek harga acuan wajar, dan terbitkan Surat Jalan Digital ber-QR.',
    cooperativeId: 1,
  },
  {
    id: 'persona-sppg-subang',
    role: 'SPPG_STAFF',
    name: 'Ibu Siti Aminah',
    roleLabel: 'Petugas Dapur SPPG',
    organization: 'SPPG Dapur Gizi Subang Kota',
    location: 'Kabupaten Subang, Jawa Barat',
    description:
      'Pindai QR Surat Jalan, periksa kualitas & kuantitas bahan pangan, dan unggah bukti foto penerimaan.',
    kitchenId: 1,
  },
  {
    id: 'persona-petani-subang',
    role: 'FARMER',
    name: 'Pak Asep Sunandar',
    roleLabel: 'Petani Lokal',
    organization: 'Anggota Koperasi Desa Merah Putih Cibogo',
    location: 'Desa Cibogo, Kabupaten Subang',
    description:
      'Tawarkan hasil panen, cocokkan nota pembelian koperasi, dan pantau harga acuan.',
    farmerId: 1,
  },
  {
    id: 'persona-pengawas',
    role: 'OVERSIGHT_BODY',
    name: 'Tim Pengawas Pangan Daerah',
    roleLabel: 'Pengawas',
    organization: 'BGN & Dinas Koperasi',
    location: 'Tingkat Nasional & Daerah',
    description:
      'Tinjau kepatuhan harga, selisih penerimaan, sengketa nota, dan keutuhan catatan transaksi.',
  },
  {
    id: 'persona-public-observer',
    role: 'PUBLIC_OBSERVER',
    name: 'Warga & Orang Tua Siswa',
    roleLabel: 'Pemantau Publik',
    organization: 'Masyarakat & Komite Sekolah MBG',
    location: 'Seluruh Indonesia',
    description:
      'Pantau transparansi pasokan pangan desa, serapan hasil petani lokal, dan riwayat pengiriman terverifikasi.',
  },
] as const;

const ROLE_PERMISSIONS: Record<UserRole, readonly RoleAction[]> = {
  KOPERASI_ADMIN: [
    'RECORD_PROCUREMENT',
    'CREATE_DISPATCH',
    'VIEW_PUBLIC_DASHBOARD',
    'SUBMIT_REPORT',
    'TRIAGE_REPORT',
  ],
  SPPG_STAFF: [
    'VERIFY_DELIVERY',
    'VIEW_PUBLIC_DASHBOARD',
    'SUBMIT_REPORT',
    'TRIAGE_REPORT',
  ],
  FARMER: ['VIEW_PUBLIC_DASHBOARD', 'SUBMIT_REPORT', 'OFFER_SUPPLY', 'CONFIRM_PURCHASE'],
  OVERSIGHT_BODY: ['VIEW_PUBLIC_DASHBOARD', 'SUBMIT_REPORT', 'VIEW_AUDIT_LOG'],
  PUBLIC_OBSERVER: ['VIEW_PUBLIC_DASHBOARD', 'SUBMIT_REPORT'],
};

const DASHBOARD_NAV: NavItem = {
  href: '/',
  label: 'Dashboard Transparansi',
  description: 'Statistik publik & riwayat pengiriman MBG',
};

const REPORT_NAV: NavItem = {
  href: '/laporan',
  label: 'Pengaduan Warga',
  description: 'Lapor & kawal tindak lanjut kendala MBG',
  badge: 'Suara Warga',
};

const ROLE_NAVIGATION: Record<UserRole, readonly NavItem[]> = {
  PUBLIC_OBSERVER: [DASHBOARD_NAV, REPORT_NAV],
  KOPERASI_ADMIN: [
    DASHBOARD_NAV,
    {
      href: '/koperasi',
      label: 'Portal Koperasi & Dispatch',
      description: 'Pengadaan petani & cetak Surat Jalan QR',
      badge: 'Koperasi',
    },
    REPORT_NAV,
  ],
  SPPG_STAFF: [
    DASHBOARD_NAV,
    {
      href: '/sppg',
      label: 'Verifikasi Terima SPPG',
      description: 'Pindai QR & konfirmasi bukti foto',
      badge: 'SPPG',
    },
    REPORT_NAV,
  ],
  FARMER: [
    DASHBOARD_NAV,
    {
      href: '/petani',
      label: 'Portal Petani',
      description: 'Tawarkan panen & cocokkan nota pembelian',
      badge: 'Petani',
    },
    REPORT_NAV,
  ],
  OVERSIGHT_BODY: [
    DASHBOARD_NAV,
    {
      href: '/pengawas',
      label: 'Portal Pengawas',
      description: 'Kepatuhan & keutuhan catatan transaksi',
      badge: 'Audit',
    },
    REPORT_NAV,
  ],
};

/** Checks whether an arbitrary value is a valid KawalKopdesMBG `UserRole`. */
export function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

/** Parses an arbitrary value into a `UserRole`, falling back to `fallback` when invalid. */
export function parseRole(value: unknown, fallback: UserRole = DEFAULT_ROLE): UserRole {
  return isValidRole(value) ? value : fallback;
}

/** Looks up the pre-configured demo persona for a given `UserRole`. */
export function getPersonaByRole(role: UserRole): DemoPersona {
  const match = DEMO_PERSONAS.find((persona) => persona.role === role);
  if (!match) {
    throw new Error(`No demo persona is configured for role ${role}.`);
  }
  return match;
}

/** Checks whether the specified role is permitted to perform `action`. */
export function canPerformAction(role: UserRole, action: RoleAction): boolean {
  return ROLE_PERMISSIONS[role].includes(action);
}

/** Returns the list of navigation links visible for the given `UserRole`. */
export function getNavigationItemsForRole(role: UserRole): readonly NavItem[] {
  return ROLE_NAVIGATION[role];
}
