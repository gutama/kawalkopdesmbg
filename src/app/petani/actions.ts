'use server';

import { revalidatePath } from 'next/cache';
import { getAppDatabase } from '@/lib/app-database';
import {
  answerPurchase,
  offerSupply,
  type AnswerPurchaseRequest,
  type FarmerActionResult,
  type OfferSupplyRequest,
} from '@/lib/farmer';
import { getServerPersona } from '@/lib/server-session';

/** Offers produce on behalf of the signed-in farmer. */
export async function offerSupplyAction(
  request: Omit<OfferSupplyRequest, 'role' | 'farmerId'>,
): Promise<FarmerActionResult> {
  const { role, farmerId = 0 } = await getServerPersona();
  const result = offerSupply(getAppDatabase(), { ...request, role, farmerId });
  if (result.success) {
    revalidatePath('/petani');
  }
  return result;
}

/** Confirms or disputes one of the signed-in farmer's purchase receipts. */
export async function answerPurchaseAction(
  request: Omit<AnswerPurchaseRequest, 'role' | 'farmerId'>,
): Promise<FarmerActionResult> {
  const { role, farmerId = 0 } = await getServerPersona();
  const result = answerPurchase(getAppDatabase(), { ...request, role, farmerId });
  if (result.success) {
    revalidatePath('/petani');
  }
  return result;
}
