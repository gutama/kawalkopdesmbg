'use server';

import { revalidatePath } from 'next/cache';
import { getAppDatabase } from '@/lib/app-database';
import {
  createDeliveryDispatch,
  dispatchProcurementPool,
  type CreateDeliveryDispatchRequest,
  type CreateDeliveryDispatchResult,
  type DispatchProcurementPoolRequest,
} from '@/lib/dispatch';
import {
  recordFarmerProcurement,
  type RecordFarmerProcurementRequest,
  type RecordFarmerProcurementResult,
} from '@/lib/procurement-service';
import { getServerPersona } from '@/lib/server-session';

// `role` and `cooperativeId` in these requests are always replaced with the
// session's own, so the browser cannot act for another role or cooperative.
// 0 never matches a real cooperative.

/** Records a purchase from a member farmer. */
export async function recordFarmerProcurementAction(
  request: RecordFarmerProcurementRequest,
): Promise<RecordFarmerProcurementResult> {
  const { role, cooperativeId = 0 } = await getServerPersona();
  const result = recordFarmerProcurement(getAppDatabase(), { ...request, role, cooperativeId });
  if (result.success) {
    revalidatePath('/koperasi');
  }
  return result;
}

/** Creates a dispatch order and its QR pass. */
export async function createDeliveryDispatchAction(
  request: CreateDeliveryDispatchRequest,
): Promise<CreateDeliveryDispatchResult> {
  const { role, cooperativeId = 0 } = await getServerPersona();
  const result = await createDeliveryDispatch(getAppDatabase(), { ...request, role, cooperativeId });
  if (result.success) {
    revalidatePath('/koperasi');
  }
  return result;
}

/** Sends the recorded procurement pool to a kitchen. */
export async function dispatchProcurementPoolAction(
  request: DispatchProcurementPoolRequest,
): Promise<CreateDeliveryDispatchResult> {
  const { role, cooperativeId = 0 } = await getServerPersona();
  const result = await dispatchProcurementPool(getAppDatabase(), {
    ...request,
    role,
    cooperativeId,
  });
  if (result.success) {
    revalidatePath('/koperasi');
  }
  return result;
}
