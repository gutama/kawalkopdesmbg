import type { ReportCategory, ReportSeverity, ReportStatus } from '@/db/schema';
import type { UserRole } from '@/lib/session';

/** Human-readable Bahasa Indonesia labels for whistleblower report categories. */
export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  KUALITAS_PANGAN: 'Kualitas & Kesegaran Pangan',
  HARGA_PETANI: 'Keadilan Harga Petani Lokal',
  KENDALA_DISTRIBUSI: 'Kendala & Keterlambatan Distribusi',
  SELISIH_KUANTITAS: 'Selisih Timbangan & Kuantitas',
};

/** Human-readable Bahasa Indonesia labels for whistleblower severity levels. */
export const REPORT_SEVERITY_LABELS: Record<ReportSeverity, string> = {
  HIGH: 'Prioritas Tinggi',
  MEDIUM: 'Prioritas Sedang',
  LOW: 'Aspirasi & Masukan',
};

/** Human-readable Bahasa Indonesia labels for report lifecycle statuses. */
export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  BARU: 'Laporan Baru',
  DITINDAKLANJUTI: 'Sedang Ditindaklanjuti',
  SELESAI: 'Selesai Ditangani',
};

/** Supported reporter role labels for community whistleblower submissions. */
export const REPORTER_ROLE_OPTIONS = [
  'Warga / Orang Tua Siswa',
  'Petani Lokal',
  'Petugas Lapangan',
  'Pelapor Anonim',
] as const;

/** Filter options for slicing the public community whistleblower feed. */
export interface WhistleblowerFilter {
  readonly category?: ReportCategory | 'ALL';
  readonly status?: ReportStatus | 'ALL';
  readonly cooperativeId?: number | null;
  readonly kitchenId?: number | null;
  readonly deliveryId?: number | null;
  readonly searchQuery?: string;
}

/** Public-safe cooperative option for context linking and filtering. */
export interface WhistleblowerCooperativeOption {
  readonly id: number;
  readonly name: string;
  readonly regency: string;
}

/** Public-safe SPPG kitchen option for context linking and filtering. */
export interface WhistleblowerKitchenOption {
  readonly id: number;
  readonly name: string;
  readonly regency: string;
}

/** Public-safe delivery option so reporters can link reports to a specific dispatch. */
export interface WhistleblowerDeliveryOption {
  readonly id: number;
  readonly scheduledDate: string;
  readonly status: 'DISPATCHED' | 'VERIFIED' | 'REJECTED';
  readonly cooperativeId: number;
  readonly cooperativeName: string;
  readonly kitchenId: number;
  readonly kitchenName: string;
}

/** Aggregated KPI summary displayed on the Community Whistleblower Portal. */
export interface WhistleblowerKpiMetrics {
  readonly totalReportsCount: number;
  readonly openReportsCount: number;
  readonly inProgressReportsCount: number;
  readonly resolvedReportsCount: number;
  readonly highSeverityCount: number;
  readonly resolutionRatePercent: number;
}

/** Privacy-safe public projection of a community report (never includes contact numbers). */
export interface PublicCommunityReport {
  readonly id: number;
  readonly category: ReportCategory;
  readonly categoryLabel: string;
  readonly severity: ReportSeverity;
  readonly severityLabel: string;
  readonly status: ReportStatus;
  readonly statusLabel: string;
  readonly reporterRoleLabel: string;
  /** Masked reporter identity (e.g. "Ibu R*** M***" or "Pelapor Anonim"). */
  readonly reporterDisplayName: string;
  readonly isAnonymous: boolean;
  readonly deliveryId: number | null;
  readonly cooperativeId: number | null;
  readonly cooperativeName: string | null;
  readonly cooperativeRegency: string | null;
  readonly kitchenId: number | null;
  readonly kitchenName: string | null;
  readonly kitchenRegency: string | null;
  readonly title: string;
  readonly description: string;
  readonly photoPath: string | null;
  readonly responseNote: string | null;
  readonly respondedBy: string | null;
  readonly resolvedAtIso: string | null;
  readonly createdAtIso: string;
}

/** Complete snapshot payload for rendering and filtering `/laporan`. */
export interface PublicWhistleblowerSnapshot {
  readonly kpis: WhistleblowerKpiMetrics;
  readonly reports: readonly PublicCommunityReport[];
  readonly cooperatives: readonly WhistleblowerCooperativeOption[];
  readonly kitchens: readonly WhistleblowerKitchenOption[];
  readonly deliveries: readonly WhistleblowerDeliveryOption[];
}

/** Input payload for submitting a new community whistleblower or feedback report. */
export interface SubmitCommunityReportInput {
  readonly role: UserRole;
  readonly category: ReportCategory;
  readonly severity: ReportSeverity;
  readonly reporterRoleLabel: string;
  readonly reporterName?: string | null;
  readonly reporterContact?: string | null;
  readonly isAnonymous: boolean;
  readonly deliveryId?: number | null;
  readonly cooperativeId?: number | null;
  readonly kitchenId?: number | null;
  readonly title: string;
  readonly description: string;
  /** Compressed photo as a JPEG data URL. */
  readonly photoData?: string | null;
}

/** Input payload for Koperasi Admin or SPPG Staff triaging a report. */
export interface TriageCommunityReportInput {
  readonly role: UserRole;
  readonly reportId: number;
  readonly newStatus: 'DITINDAKLANJUTI' | 'SELESAI';
  readonly responseNote: string;
  readonly respondedBy: string;
  /** Organisation of the responder; reports about other organisations are refused. */
  readonly actorCooperativeId?: number;
  readonly actorKitchenId?: number;
}

/** Result returned by `submitCommunityReport` and `triageCommunityReport`. */
export type WhistleblowerMutationResult =
  | { readonly success: true; readonly report: PublicCommunityReport }
  | { readonly success: false; readonly error: string };

/**
 * Masks reporter identity for public display.
 * Always returns "Pelapor Anonim" when `isAnonymous` is true or name is empty,
 * and otherwise preserves honorifics while masking personal name tokens.
 */
export function maskReporterIdentity(
  reporterName: string | null | undefined,
  isAnonymous: boolean,
): string {
  if (isAnonymous || !reporterName || !reporterName.trim()) {
    return 'Pelapor Anonim';
  }

  const tokens = reporterName.trim().split(/\s+/);
  const honorifics = new Set(['pak', 'ibu', 'bu', 'bapak', 'kang', 'mas', 'mbak']);

  const maskedTokens = tokens.map((token, index) => {
    if (index === 0 && tokens.length > 1 && honorifics.has(token.toLowerCase())) {
      return token;
    }
    const firstChar = token.slice(0, 1);
    return `${firstChar}***`;
  });

  return maskedTokens.join(' ');
}

/** Computes aggregated KPI counts and resolution rate from a list of public reports. */
export function buildWhistleblowerKpis(
  reportsList: readonly PublicCommunityReport[],
): WhistleblowerKpiMetrics {
  let openReportsCount = 0;
  let inProgressReportsCount = 0;
  let resolvedReportsCount = 0;
  let highSeverityCount = 0;

  for (const report of reportsList) {
    if (report.status === 'BARU') {
      openReportsCount += 1;
    } else if (report.status === 'DITINDAKLANJUTI') {
      inProgressReportsCount += 1;
    } else if (report.status === 'SELESAI') {
      resolvedReportsCount += 1;
    }

    if (report.severity === 'HIGH') {
      highSeverityCount += 1;
    }
  }

  const totalReportsCount = reportsList.length;
  const resolutionRatePercent =
    totalReportsCount > 0
      ? Math.round((resolvedReportsCount / totalReportsCount) * 100)
      : 0;

  return {
    totalReportsCount,
    openReportsCount,
    inProgressReportsCount,
    resolvedReportsCount,
    highSeverityCount,
    resolutionRatePercent,
  };
}

/**
 * Filters a `PublicWhistleblowerSnapshot` in-memory and recomputes KPI metrics
 * for the filtered subset while preserving full reference lists.
 */
export function filterWhistleblowerSnapshot(
  snapshot: PublicWhistleblowerSnapshot,
  filter?: WhistleblowerFilter,
): PublicWhistleblowerSnapshot {
  if (!filter) {
    return snapshot;
  }

  const categoryFilter =
    filter.category && filter.category !== 'ALL' ? filter.category : null;
  const statusFilter =
    filter.status && filter.status !== 'ALL' ? filter.status : null;
  const coopId =
    filter.cooperativeId && Number.isInteger(filter.cooperativeId) && filter.cooperativeId > 0
      ? filter.cooperativeId
      : null;
  const kitchenId =
    filter.kitchenId && Number.isInteger(filter.kitchenId) && filter.kitchenId > 0
      ? filter.kitchenId
      : null;
  const deliveryId =
    filter.deliveryId && Number.isInteger(filter.deliveryId) && filter.deliveryId > 0
      ? filter.deliveryId
      : null;
  const query = (filter.searchQuery ?? '').trim().toLowerCase();

  const filteredReports = snapshot.reports.filter((report) => {
    if (categoryFilter && report.category !== categoryFilter) {
      return false;
    }
    if (statusFilter && report.status !== statusFilter) {
      return false;
    }
    if (coopId !== null && report.cooperativeId !== coopId) {
      return false;
    }
    if (kitchenId !== null && report.kitchenId !== kitchenId) {
      return false;
    }
    if (deliveryId !== null && report.deliveryId !== deliveryId) {
      return false;
    }
    if (query.length > 0) {
      const searchable = [
        report.title,
        report.description,
        report.categoryLabel,
        report.reporterRoleLabel,
        report.reporterDisplayName,
        report.cooperativeName ?? '',
        report.cooperativeRegency ?? '',
        report.kitchenName ?? '',
        report.responseNote ?? '',
      ]
        .join(' ')
        .toLowerCase();

      if (!searchable.includes(query)) {
        return false;
      }
    }
    return true;
  });

  return {
    kpis: buildWhistleblowerKpis(filteredReports),
    reports: filteredReports,
    cooperatives: snapshot.cooperatives,
    kitchens: snapshot.kitchens,
    deliveries: snapshot.deliveries,
  };
}
