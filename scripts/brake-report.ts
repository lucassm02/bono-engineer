/**
 * Braking report over .gt7rec recordings (spec 22, phase 0).
 *
 *   npx tsx scripts/brake-report.ts <file.gt7rec | folder> [...] [--list]
 */
import { readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  type BrakeApplication,
  type BrakeSample,
  measureBrakeApplications,
} from '../packages/analysis/src/technique/brake.ts';
import { parsePacket } from '../packages/protocol/src/parse.ts';
import { RECORDING_EXTENSION, RecordingReader } from '../packages/protocol/src/recording.ts';
import { isDriving } from '../packages/shared/src/telemetry.ts';

const { values, positionals } = parseArgs({
  options: { list: { type: 'boolean' } },
  allowPositionals: true,
});
if (positionals.length === 0) {
  console.log('npx tsx scripts/brake-report.ts <arquivo.gt7rec | pasta> [...] [--list]');
  process.exit(1);
}

const files = positionals.flatMap((path) =>
  statSync(path).isDirectory()
    ? readdirSync(path)
        .filter((name) => name.endsWith(RECORDING_EXTENSION))
        .map((name) => join(path, name))
    : [path],
);

const all: BrakeApplication[] = [];
for (const file of files) {
  const samples: BrakeSample[] = [];
  const reader = await RecordingReader.open(file);
  for await (const record of reader) {
    const p = parsePacket(record.data, reader.header.format);
    // Menus, pauses and replays leave the stream: the packet id gap then ends the braking.
    if (!isDriving(p.flags)) continue;
    samples.push({ tick: p.packetId, brake: p.brake / 255, steering: p.steeringAngle ?? null });
  }
  const found = measureBrakeApplications(samples);
  all.push(...found);
  if (!values.list) continue;
  console.log(`\n${basename(file)}: ${found.length} frenagens`);
  for (const [i, a] of found.entries()) {
    console.log(
      `  ${String(i + 1).padStart(3)}  pico ${pct(a.peak)}  sustentado ${pct(a.sustained)} (${a.heldS.toFixed(2)} s)` +
        `  soltura ${a.releaseS.toFixed(2)} s  queda ${pct(a.maxDrop)}  reaperto ${pct(a.reapply)}`,
    );
  }
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`.padStart(4);
}

console.log(`\n${files.length} gravações, ${all.length} frenagens`);
if (all.length > 0) {
  const rows: [string, (a: BrakeApplication) => number | null, (v: number) => string][] = [
    ['pico', (a) => a.peak, pct],
    ['tempo até o pico (s)', (a) => a.timeToPeakS, (v) => v.toFixed(2)],
    ['soltura (s)', (a) => a.releaseS, (v) => v.toFixed(2)],
    ['queda máxima em 100 ms', (a) => a.maxDrop, pct],
    ['reaperto', (a) => a.reapply, pct],
    ['freio com volante (s)', (a) => a.trailS, (v) => v.toFixed(2)],
  ];
  console.log(`${''.padEnd(26)}   p10    p50    p90`);
  for (const [label, read, format] of rows) {
    const sorted = all
      .map(read)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    if (sorted.length === 0) continue;
    const at = (q: number) => format(sorted[Math.round(q * (sorted.length - 1))]!).padStart(6);
    console.log(`${label.padEnd(26)}${at(0.1)} ${at(0.5)} ${at(0.9)}`);
  }
}
