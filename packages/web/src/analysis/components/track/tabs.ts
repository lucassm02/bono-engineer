/** Tabs of the track page and where the old `tab` values of saved links land. */

import { t as uiText } from '../../../lib/i18n.ts';

export const TABS = [
  {
    id: 'overview',
    get label() {
      return uiText('Visão geral');
    },
  },
  {
    id: 'laps',
    get label() {
      return uiText('Voltas e sessões');
    },
  },
  {
    id: 'corners',
    get label() {
      return uiText('Curvas e tarefas');
    },
  },
  {
    id: 'references',
    get label() {
      return uiText('Referências');
    },
  },
] as const;

export type TabId = (typeof TABS)[number]['id'];

const OLD_TABS: Record<string, { tab: TabId; anchor?: string }> = {
  best: { tab: 'laps' },
  sessions: { tab: 'laps', anchor: 'trk-sessions' },
  evolution: { tab: 'overview', anchor: 'trk-evolution' },
  sectors: { tab: 'overview', anchor: 'trk-sectors' },
  tasks: { tab: 'corners', anchor: 'trk-tasks' },
};

/** The tab to open for a `tab` query value, and the section to scroll to (old links only). */
export function resolveTab(
  value: string | undefined,
  session?: string,
): { tab: TabId; anchor: string | null } {
  // A session link ("Consistência e evolução") is about its consistency, which lives with the laps.
  if (session && (!value || value === 'evolution'))
    return { tab: 'laps', anchor: 'trk-consistency' };
  const current = TABS.find((t) => t.id === value);
  if (current) return { tab: current.id, anchor: null };
  const old = value && Object.hasOwn(OLD_TABS, value) ? OLD_TABS[value] : undefined;
  return { tab: old?.tab ?? 'overview', anchor: old?.anchor ?? null };
}
