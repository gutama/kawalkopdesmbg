'use server';

import { getAppDatabase } from '@/lib/app-database';
import { getServerPersona } from '@/lib/server-session';
import {
  getPublicWhistleblowerSnapshot,
  submitCommunityReport,
  triageCommunityReport,
  type PublicWhistleblowerSnapshot,
  type SubmitCommunityReportInput,
  type TriageCommunityReportInput,
  type WhistleblowerMutationResult,
} from '@/lib/whistleblower';

/** Loads the privacy-safe public report board. */
export async function loadPublicWhistleblowerSnapshotAction(): Promise<PublicWhistleblowerSnapshot> {
  return getPublicWhistleblowerSnapshot(getAppDatabase());
}

/** Submits a community report. */
export async function submitCommunityReportAction(
  input: SubmitCommunityReportInput,
): Promise<WhistleblowerMutationResult> {
  const { role } = await getServerPersona();
  return submitCommunityReport(getAppDatabase(), { ...input, role });
}

/** Records an official follow-up, signed with the session's own identity. */
export async function triageCommunityReportAction(
  input: TriageCommunityReportInput,
): Promise<WhistleblowerMutationResult> {
  const persona = await getServerPersona();
  return triageCommunityReport(getAppDatabase(), {
    ...input,
    role: persona.role,
    respondedBy: `${persona.name} (${persona.organization})`,
    actorCooperativeId: persona.cooperativeId,
    actorKitchenId: persona.kitchenId,
  });
}
