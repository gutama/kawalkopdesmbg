'use server';

import { revalidatePath } from 'next/cache';
import { getAppDatabase } from '@/lib/app-database';
import {
  completeDeliveryVerification,
  lookupDeliveryByQrToken,
  type CompleteDeliveryVerificationRequest,
  type CompleteDeliveryVerificationResult,
  type DeliveryLookupResult,
} from '@/lib/receiving';
import { canPerformAction } from '@/lib/session';
import { getServerPersona } from '@/lib/server-session';

/** Looks up a delivery addressed to the staff member's kitchen by its scanned QR token. */
export async function lookupDeliveryByQrTokenAction(
  rawInput: string,
): Promise<DeliveryLookupResult> {
  const { role, kitchenId = 0 } = await getServerPersona();
  if (!canPerformAction(role, 'VERIFY_DELIVERY')) {
    return { success: false, error: 'Hanya Petugas Dapur SPPG yang dapat membuka Surat Jalan.' };
  }
  return lookupDeliveryByQrToken(getAppDatabase(), rawInput, kitchenId);
}

/** Signs or rejects a delivery. Role and kitchen always come from the session. */
export async function completeDeliveryVerificationAction(
  request: CompleteDeliveryVerificationRequest,
): Promise<CompleteDeliveryVerificationResult> {
  const { role, kitchenId = 0 } = await getServerPersona();
  const result = await completeDeliveryVerification(getAppDatabase(), {
    ...request,
    role,
    kitchenId,
  });
  if (result.success) {
    revalidatePath('/sppg');
  }
  return result;
}
