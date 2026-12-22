/**
 * #/analysis/session/:id/summary — the same page as the session (spec 12), opened on its summary
 * part.
 */

import { SessionPage } from './SessionPage.tsx';

export function SessionSummaryPage({ id }: { id: string }) {
  return <SessionPage id={id} focusSummary />;
}
