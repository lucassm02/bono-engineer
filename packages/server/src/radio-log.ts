/**
 * Playback log of the radio on disk: one JSON line per entry, one file per day
 * (`<data>/logs/radio-YYYY-MM-DD.jsonl`), old days removed. The web adapter and the Discord
 * adapter send the entries (see @gt7/shared `RadioLogEntry`); this only stores and reads them.
 */

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { isRadioLogEntry, RADIO_LOG_MAX_ENTRIES, type RadioLogEntry } from '@gt7/shared';

/** Days of log kept. */
export const RADIO_LOG_KEEP_DAYS = 14;
/** One day stops growing past this size (a long race produces a few hundred KB). */
export const RADIO_LOG_MAX_DAY_BYTES = 25 * 1024 * 1024;
/** An entry bigger than this is dropped (its evidence is out of control). */
const MAX_ENTRY_CHARS = 4000;

const FILE = /^radio-(\d{4}-\d{2}-\d{2})\.jsonl$/;

export interface RadioLogFileInfo {
  name: string;
  day: string;
  bytes: number;
}

function dayOf(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export class RadioLog {
  readonly dir: string;
  readonly #now: () => number;
  #prunedDay = '';

  constructor(dataDir: string, now: () => number = Date.now) {
    this.dir = join(dataDir, 'logs');
    this.#now = now;
  }

  /** Stores the valid entries of a batch; returns how many were written. */
  append(entries: readonly unknown[]): number {
    const lines = new Map<string, string[]>();
    for (const entry of entries.slice(0, RADIO_LOG_MAX_ENTRIES)) {
      if (!isRadioLogEntry(entry)) continue;
      const line = JSON.stringify(entry);
      if (line.length > MAX_ENTRY_CHARS) continue;
      const day = dayOf(entry.at);
      lines.set(day, [...(lines.get(day) ?? []), line]);
    }
    let written = 0;
    for (const [day, list] of lines) {
      mkdirSync(this.dir, { recursive: true });
      const file = join(this.dir, `radio-${day}.jsonl`);
      const size = existsSync(file) ? statSync(file).size : 0;
      if (size > RADIO_LOG_MAX_DAY_BYTES) continue;
      appendFileSync(file, `${list.join('\n')}\n`);
      written += list.length;
    }
    if (written) this.#prune();
    return written;
  }

  files(): RadioLogFileInfo[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir)
      .flatMap((name) => {
        const day = FILE.exec(name)?.[1];
        return day ? [{ name, day, bytes: statSync(join(this.dir, name)).size }] : [];
      })
      .sort((a, b) => b.day.localeCompare(a.day));
  }

  /** The latest `limit` entries of a day (today by default), oldest first. */
  read(day: string = dayOf(this.#now()), limit = 500): RadioLogEntry[] {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
    const file = join(this.dir, `radio-${day}.jsonl`);
    if (!existsSync(file)) return [];
    const out: RadioLogEntry[] = [];
    for (const line of readFileSync(file, 'utf8')
      .split('\n')
      .slice(-limit - 1)) {
      if (!line) continue;
      try {
        const entry: unknown = JSON.parse(line);
        if (isRadioLogEntry(entry)) out.push(entry);
      } catch {
        // half-written line
      }
    }
    return out.slice(-limit);
  }

  #prune(): void {
    const today = dayOf(this.#now());
    if (this.#prunedDay === today) return;
    this.#prunedDay = today;
    const oldest = dayOf(this.#now() - RADIO_LOG_KEEP_DAYS * 24 * 3600_000);
    for (const { name, day } of this.files()) {
      if (day < oldest) rmSync(join(this.dir, name), { force: true });
    }
  }
}
