/** Receiving inspection rules shared by the SPPG screen and the server. */

/** Quantity comparison outcome when an SPPG kitchen inspects a delivered line item. */
export type ItemInspectionStatus = 'MATCH' | 'SHORTAGE' | 'SURPLUS';

/** Detailed quantity comparison for a single inspected line item. */
export interface ItemInspectionEvaluation {
  readonly dispatchedQuantity: number;
  readonly receivedQuantity: number;
  readonly deviation: number;
  readonly status: ItemInspectionStatus;
  readonly hasDiscrepancy: boolean;
  readonly label: string;
}

/** Input item shape for validating the SPPG receiving inspection checklist. */
export interface ItemInspectionInput {
  readonly itemId: number;
  readonly commodityName: string;
  readonly unit: string;
  readonly dispatchedQuantity: number;
  readonly receivedQuantity: number;
  readonly checked: boolean;
}

/** Validation outcome for the SPPG receiving inspection checklist. */
export type InspectionChecklistValidationResult =
  | {
      readonly success: true;
      readonly items: readonly ItemInspectionInput[];
      readonly hasAnyDiscrepancy: boolean;
      readonly generatedNote: string;
    }
  | {
      readonly success: false;
      readonly error: string;
    };

/**
 * Evaluates the physical quantity received at the SPPG kitchen against the
 * quantity stated on the cooperative's *Surat Jalan Digital*.
 */
export function evaluateItemInspection(
  dispatchedQuantity: number,
  receivedQuantity: number,
): ItemInspectionEvaluation {
  const deviation = Math.round((receivedQuantity - dispatchedQuantity) * 100) / 100;

  if (deviation === 0) {
    return {
      dispatchedQuantity,
      receivedQuantity,
      deviation: 0,
      status: 'MATCH',
      hasDiscrepancy: false,
      label: 'Sesuai Surat Jalan',
    };
  }

  if (deviation < 0) {
    return {
      dispatchedQuantity,
      receivedQuantity,
      deviation,
      status: 'SHORTAGE',
      hasDiscrepancy: true,
      label: `Selisih Kurang (${deviation})`,
    };
  }

  return {
    dispatchedQuantity,
    receivedQuantity,
    deviation,
    status: 'SURPLUS',
    hasDiscrepancy: true,
    label: `Selisih Lebih (+${deviation})`,
  };
}

/**
 * Validates that every line item in the delivery has been physically inspected
 * (`checked === true`) and has a non-negative received quantity, producing an
 * audit summary note of any quantity deviations.
 */
export function validateInspectionChecklist(
  items: readonly ItemInspectionInput[],
): InspectionChecklistValidationResult {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      success: false,
      error: 'Tidak ada item komoditas untuk diperiksa pada Surat Jalan ini.',
    };
  }

  const discrepancyLines: string[] = [];
  for (const item of items) {
    if (!item.checked) {
      return {
        success: false,
        error: `Harap centang pemeriksaan fisik untuk komoditas ${item.commodityName}.`,
      };
    }
    if (!Number.isFinite(item.receivedQuantity) || item.receivedQuantity < 0) {
      return {
        success: false,
        error: `Isi jumlah diterima untuk ${item.commodityName} dengan angka 0 atau lebih.`,
      };
    }

    const evaluation = evaluateItemInspection(
      item.dispatchedQuantity,
      item.receivedQuantity,
    );
    if (evaluation.hasDiscrepancy) {
      discrepancyLines.push(
        `${item.commodityName}: diterima ${item.receivedQuantity} ${item.unit} dari ${item.dispatchedQuantity} ${item.unit} (${evaluation.label})`,
      );
    }
  }

  const hasAnyDiscrepancy = discrepancyLines.length > 0;
  const generatedNote = hasAnyDiscrepancy
    ? `Catatan selisih pemeriksaan: ${discrepancyLines.join('; ')}.`
    : 'Seluruh komoditas diterima lengkap sesuai takaran Surat Jalan Digital.';

  return {
    success: true,
    items,
    hasAnyDiscrepancy,
    generatedNote,
  };
}
