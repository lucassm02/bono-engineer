/** The corner metrics of the reference lap of a track and car (the lap the focus compares with). */

import type { CornerMetrics } from '@gt7/shared';
import { api } from '../analysis/api.ts';

export async function referenceMetrics(trackId: string, carCode: number): Promise<CornerMetrics[]> {
  const { focus } = await api.warmup(trackId, carCode);
  return focus ? (await api.lapAnalysis(focus.report.lapB)).metrics : [];
}
