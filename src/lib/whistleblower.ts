import { desc, eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  REPORT_CATEGORIES,
  REPORT_SEVERITIES,
  communityReports,
  cooperatives,
  deliveries,
  kitchens,
  type DeliveryStatus,
} from '@/db/schema';
import { appendAuditEvent } from '@/lib/audit';
import {
  PhotoValidationError,
  decodePhotoDataUrl,
  getPhotoStorage,
  type PhotoStorage,
} from '@/lib/photo-storage';
import {
  REPORT_CATEGORY_LABELS,
  REPORT_SEVERITY_LABELS,
  REPORT_STATUS_LABELS,
  REPORTER_ROLE_OPTIONS,
  buildWhistleblowerKpis,
  filterWhistleblowerSnapshot,
  maskReporterIdentity,
  type PublicCommunityReport,
  type PublicWhistleblowerSnapshot,
  type SubmitCommunityReportInput,
  type TriageCommunityReportInput,
  type WhistleblowerCooperativeOption,
  type WhistleblowerDeliveryOption,
  type WhistleblowerFilter,
  type WhistleblowerKitchenOption,
  type WhistleblowerMutationResult,
} from '@/lib/report-view';
import { canPerformAction } from '@/lib/session';

export * from '@/lib/report-view';

/** Upper bounds that keep one public submission from flooding the board. */
const MAX_TITLE_LENGTH = 150;
const MAX_DESCRIPTION_LENGTH = 4000;

/** Converts a Drizzle timestamp column value (Date or epoch seconds) into an ISO-8601 string. */
function toIsoString(value: Date | number | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return null;
  }
  const millis = num < 10_000_000_000 ? num * 1000 : num;
  const date = new Date(millis);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Projects a raw `communityReports` row with lookup maps into a privacy-safe public view. */
function projectPublicReport(
  row: typeof communityReports.$inferSelect,
  coopMap: ReadonlyMap<number, WhistleblowerCooperativeOption>,
  kitchenMap: ReadonlyMap<number, WhistleblowerKitchenOption>,
): PublicCommunityReport {
  const coop = row.cooperativeId ? coopMap.get(row.cooperativeId) : undefined;
  const kitchen = row.kitchenId ? kitchenMap.get(row.kitchenId) : undefined;

  return {
    id: row.id,
    category: row.category,
    categoryLabel: REPORT_CATEGORY_LABELS[row.category],
    severity: row.severity,
    severityLabel: REPORT_SEVERITY_LABELS[row.severity],
    status: row.status,
    statusLabel: REPORT_STATUS_LABELS[row.status],
    reporterRoleLabel: row.reporterRoleLabel,
    reporterDisplayName: maskReporterIdentity(row.reporterName, row.isAnonymous),
    isAnonymous: row.isAnonymous,
    deliveryId: row.deliveryId ?? null,
    cooperativeId: row.cooperativeId ?? null,
    cooperativeName: coop?.name ?? null,
    cooperativeRegency: coop?.regency ?? null,
    kitchenId: row.kitchenId ?? null,
    kitchenName: kitchen?.name ?? null,
    kitchenRegency: kitchen?.regency ?? null,
    title: row.title,
    description: row.description,
    photoPath: row.photoPath ?? null,
    responseNote: row.responseNote ?? null,
    respondedBy: row.respondedBy ?? null,
    resolvedAtIso: toIsoString(row.resolvedAt),
    createdAtIso: toIsoString(row.createdAt) ?? new Date().toISOString(),
  };
}

/**
 * Queries SQLite via Drizzle ORM to build the privacy-safe Public Whistleblower Snapshot.
 * Strips all `reporterContact` phone numbers and masks reporter names before returning.
 */
export function getPublicWhistleblowerSnapshot(
  db: AppDatabase,
  filter?: WhistleblowerFilter,
): PublicWhistleblowerSnapshot {
  const coopRows = db
    .select({
      id: cooperatives.id,
      name: cooperatives.name,
      regency: cooperatives.regency,
    })
    .from(cooperatives)
    .all();

  const kitchenRows = db
    .select({
      id: kitchens.id,
      name: kitchens.name,
      regency: kitchens.regency,
    })
    .from(kitchens)
    .all();

  const coopMap = new Map(coopRows.map((c) => [c.id, c]));
  const kitchenMap = new Map(kitchenRows.map((k) => [k.id, k]));

  const publicStatuses: DeliveryStatus[] = ['VERIFIED', 'DISPATCHED', 'REJECTED'];
  const deliveryRows = db
    .select()
    .from(deliveries)
    .where(inArray(deliveries.status, publicStatuses))
    .orderBy(desc(deliveries.scheduledDate), desc(deliveries.id))
    .all();

  const deliveryOptions: WhistleblowerDeliveryOption[] = [];

  for (const d of deliveryRows) {
    if (d.status === 'DRAFT') {
      continue;
    }
    const coop = coopMap.get(d.cooperativeId);
    const kitchen = kitchenMap.get(d.kitchenId);
    if (!coop || !kitchen) {
      continue;
    }
    deliveryOptions.push({
      id: d.id,
      scheduledDate: d.scheduledDate,
      status: d.status,
      cooperativeId: coop.id,
      cooperativeName: coop.name,
      kitchenId: kitchen.id,
      kitchenName: kitchen.name,
    });
  }

  const reportRows = db
    .select()
    .from(communityReports)
    .orderBy(desc(communityReports.createdAt), desc(communityReports.id))
    .all();

  const publicReports = reportRows.map((row) =>
    projectPublicReport(row, coopMap, kitchenMap),
  );

  const baseSnapshot: PublicWhistleblowerSnapshot = {
    kpis: buildWhistleblowerKpis(publicReports),
    reports: publicReports,
    cooperatives: coopRows,
    kitchens: kitchenRows,
    deliveries: deliveryOptions,
  };

  return filterWhistleblowerSnapshot(baseSnapshot, filter);
}

/**
 * Validates and persists a new community whistleblower or feedback report.
 * Auto-populates cooperative and kitchen context when linked to an existing delivery.
 */
export function submitCommunityReport(
  db: AppDatabase,
  input: SubmitCommunityReportInput,
  storage: PhotoStorage = getPhotoStorage(),
): WhistleblowerMutationResult {
  if (!canPerformAction(input.role, 'SUBMIT_REPORT')) {
    return {
      success: false,
      error: 'Peran pengguna tidak memiliki izin mengirim laporan masyarakat.',
    };
  }

  if (!REPORT_CATEGORIES.includes(input.category)) {
    return { success: false, error: 'Kategori laporan tidak valid.' };
  }

  if (!REPORT_SEVERITIES.includes(input.severity)) {
    return { success: false, error: 'Tingkat urgensi laporan tidak valid.' };
  }

  const title = String(input.title ?? '').trim();
  const description = String(input.description ?? '').trim();
  // The label is shown publicly, so only the offered options are accepted.
  const reporterRoleLabel =
    REPORTER_ROLE_OPTIONS.find((option) => option === input.reporterRoleLabel) ??
    REPORTER_ROLE_OPTIONS[0];

  if (title.length < 5) {
    return {
      success: false,
      error: 'Judul laporan minimal 5 karakter agar kendala mudah dipahami.',
    };
  }

  if (description.length < 10) {
    return {
      success: false,
      error: 'Uraian laporan minimal 10 karakter agar petugas dapat menindaklanjuti.',
    };
  }

  if (title.length > MAX_TITLE_LENGTH || description.length > MAX_DESCRIPTION_LENGTH) {
    return {
      success: false,
      error: `Laporan terlalu panjang (judul maks. ${MAX_TITLE_LENGTH}, uraian maks. ${MAX_DESCRIPTION_LENGTH} karakter).`,
    };
  }

  const resolvedDeliveryId: number | null =
    input.deliveryId && Number.isInteger(input.deliveryId) && input.deliveryId > 0
      ? input.deliveryId
      : null;
  let resolvedCooperativeId: number | null =
    input.cooperativeId && Number.isInteger(input.cooperativeId) && input.cooperativeId > 0
      ? input.cooperativeId
      : null;
  let resolvedKitchenId: number | null =
    input.kitchenId && Number.isInteger(input.kitchenId) && input.kitchenId > 0
      ? input.kitchenId
      : null;

  if (resolvedDeliveryId !== null) {
    const linkedDelivery = db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, resolvedDeliveryId))
      .get();

    if (!linkedDelivery || linkedDelivery.status === 'DRAFT') {
      return {
        success: false,
        error: `Pengiriman #${resolvedDeliveryId} tidak ditemukan di database.`,
      };
    }

    resolvedCooperativeId = linkedDelivery.cooperativeId;
    resolvedKitchenId = linkedDelivery.kitchenId;
  }

  if (resolvedCooperativeId !== null) {
    const coop = db
      .select({ id: cooperatives.id })
      .from(cooperatives)
      .where(eq(cooperatives.id, resolvedCooperativeId))
      .get();
    if (!coop) {
      return {
        success: false,
        error: `Koperasi Desa #${resolvedCooperativeId} tidak ditemukan.`,
      };
    }
  }

  if (resolvedKitchenId !== null) {
    const kitchen = db
      .select({ id: kitchens.id })
      .from(kitchens)
      .where(eq(kitchens.id, resolvedKitchenId))
      .get();
    if (!kitchen) {
      return {
        success: false,
        error: `Dapur SPPG #${resolvedKitchenId} tidak ditemukan.`,
      };
    }
  }

  let storedPhotoPath: string | null = null;
  if (input.photoData?.trim()) {
    try {
      storedPhotoPath = storage.save('reports', decodePhotoDataUrl(input.photoData));
    } catch (error) {
      if (error instanceof PhotoValidationError) {
        return { success: false, error: error.message };
      }
      throw error;
    }
  }

  const inserted = db.$client
    .transaction(() => {
      const row = db
        .insert(communityReports)
        .values({
          category: input.category,
          severity: input.severity,
          status: 'BARU',
          reporterRoleLabel,
          reporterName: input.isAnonymous ? null : input.reporterName?.trim() || null,
          reporterContact: input.reporterContact?.trim() || null,
          isAnonymous: input.isAnonymous,
          deliveryId: resolvedDeliveryId,
          cooperativeId: resolvedCooperativeId,
          kitchenId: resolvedKitchenId,
          title,
          description,
          photoPath: storedPhotoPath,
          responseNote: null,
          respondedBy: null,
          resolvedAt: null,
        })
        .returning()
        .all()[0];

      // The reporter's name and contact are left out: auditors see this payload.
      appendAuditEvent(db, {
        action: 'REPORT_SUBMITTED',
        entityType: 'community_report',
        entityId: row.id,
        actorRole: input.role,
        payload: {
          category: row.category,
          severity: row.severity,
          deliveryId: row.deliveryId,
          photoPath: row.photoPath,
        },
      });
      return row;
    })
    .immediate();

  const snapshot = getPublicWhistleblowerSnapshot(db);
  const projected = snapshot.reports.find((r) => r.id === inserted.id);
  if (!projected) {
    return { success: false, error: 'Gagal memuat ulang laporan yang baru disimpan.' };
  }

  return { success: true, report: projected };
}

/**
 * Updates the triage status and official response note on an existing community report.
 * Strictly restricted to roles with `TRIAGE_REPORT` permission (`KOPERASI_ADMIN`, `SPPG_STAFF`).
 */
export function triageCommunityReport(
  db: AppDatabase,
  input: TriageCommunityReportInput,
): WhistleblowerMutationResult {
  if (!canPerformAction(input.role, 'TRIAGE_REPORT')) {
    return {
      success: false,
      error:
        'Akses ditolak: Hanya Pengurus Koperasi atau Petugas SPPG yang dapat menindaklanjuti laporan.',
    };
  }

  if (input.newStatus !== 'DITINDAKLANJUTI' && input.newStatus !== 'SELESAI') {
    return {
      success: false,
      error: 'Status tindak lanjut harus berupa DITINDAKLANJUTI atau SELESAI.',
    };
  }

  const responseNote = input.responseNote.trim();
  if (responseNote.length < 5) {
    return {
      success: false,
      error: 'Catatan tindak lanjut minimal 5 karakter sebagai bukti pertanggungjawaban publik.',
    };
  }

  const respondedBy = input.respondedBy.trim();
  if (respondedBy.length < 3) {
    return {
      success: false,
      error: 'Nama penanggung jawab tindak lanjut wajib diisi.',
    };
  }

  const existing = db
    .select()
    .from(communityReports)
    .where(eq(communityReports.id, input.reportId))
    .get();

  if (!existing) {
    return {
      success: false,
      error: `Laporan #${input.reportId} tidak ditemukan.`,
    };
  }

  const isOwnCooperative =
    existing.cooperativeId !== null && existing.cooperativeId === input.actorCooperativeId;
  const isOwnKitchen = existing.kitchenId !== null && existing.kitchenId === input.actorKitchenId;
  const isUnassigned = existing.cooperativeId === null && existing.kitchenId === null;
  if (!isOwnCooperative && !isOwnKitchen && !isUnassigned) {
    return { success: false, error: 'Laporan ini ditujukan ke koperasi atau dapur lain.' };
  }
  if (existing.status === 'SELESAI') {
    return { success: false, error: 'Laporan ini sudah selesai dan tidak dapat diubah lagi.' };
  }

  db.$client
    .transaction(() => {
      db.update(communityReports)
        .set({
          status: input.newStatus,
          responseNote,
          respondedBy,
          resolvedAt: input.newStatus === 'SELESAI' ? new Date() : null,
        })
        .where(eq(communityReports.id, input.reportId))
        .run();
      appendAuditEvent(db, {
        action: 'REPORT_TRIAGED',
        entityType: 'community_report',
        entityId: input.reportId,
        actorRole: input.role,
        payload: { fromStatus: existing.status, toStatus: input.newStatus, responseNote },
      });
    })
    .immediate();

  const snapshot = getPublicWhistleblowerSnapshot(db);
  const updated = snapshot.reports.find((r) => r.id === input.reportId);
  if (!updated) {
    return { success: false, error: 'Gagal memuat laporan setelah pembaruan status.' };
  }

  return { success: true, report: updated };
}
