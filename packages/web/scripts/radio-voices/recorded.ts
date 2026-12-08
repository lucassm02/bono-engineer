import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LEARN_REFERENCE,
  RADIO_CATALOG,
  RADIO_CLOSE,
  RADIO_OPEN,
} from '../../../shared/src/radio/phrases.ts';

const web = join(import.meta.dirname, '../..');
const assets = join(web, '../../assets/audio/rafael');
const output = join(web, 'public/radio');
interface Entry {
  file: string;
  keys: string[];
  task?: boolean;
}
type Offsets = Record<string, [number, number]>;
const read = (name: string) => readFileSync(join(assets, name));
const calls: Entry[] = JSON.parse(read('calls.json').toString());
const opening = pcm(read('radio-opening.wav'));
const close = pcm(read('radio-close.wav'));

function pcm(wav: Buffer): Buffer {
  if (
    wav.toString('ascii', 36, 40) !== 'data' ||
    wav.readUInt32LE(40) !== wav.length - 44 ||
    wav.readUInt16LE(20) !== 1 ||
    wav.readUInt16LE(22) !== 1 ||
    wav.readUInt32LE(24) !== 24000 ||
    wav.readUInt16LE(34) !== 16
  )
    throw new Error('Expected mono 24 kHz 16-bit PCM');
  return wav.subarray(44);
}

function sprite(prefix: string, parts: Map<string, Buffer>) {
  const clips: Offsets = {};
  let samples = 0;
  for (const [key, bytes] of parts) {
    clips[key] = [samples, bytes.length / 2];
    samples += bytes.length / 2;
  }
  const header = Buffer.from(read('radio-opening.wav').subarray(0, 44));
  header.writeUInt32LE(samples * 2 + 36, 4);
  header.writeUInt32LE(samples * 2, 40);
  const wav = Buffer.concat([header, ...parts.values()]);
  const sha256 = createHash('sha256').update(wav).digest('hex');
  const file = prefix + '-' + sha256.slice(0, 10) + '.wav';
  const dir = prefix.startsWith('tasks-') ? join(output, 'tasks') : output;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), wav);
  return { file, bytes: wav.length, sha256, clips };
}

function addRecordings(parts: Map<string, Buffer>, tasks: boolean) {
  parts.set(RADIO_OPEN, opening);
  parts.set(RADIO_CLOSE, close);
  const allowed = tasks ? new Set(parts.keys()) : new Set(RADIO_CATALOG.map((entry) => entry.text));
  for (const entry of calls.filter((call) => Boolean(call.task) === tasks)) {
    if (
      !entry.keys.length ||
      !entry.keys.every((key) => allowed.has(key)) ||
      parts.has(JSON.stringify(entry.keys))
    )
      throw new Error('Unknown key in ' + entry.file);
    const recording = pcm(read(join('calls', entry.file)));
    if (
      !recording.subarray(0, opening.length).equals(opening) ||
      !recording.subarray(-close.length).equals(close)
    )
      throw new Error('Unexpected radio framing in ' + entry.file);
    parts.set(JSON.stringify(entry.keys), recording);
    if (entry.keys.length === 1)
      parts.set(
        entry.keys[0]!,
        recording.subarray(opening.length, recording.length - close.length),
      );
  }
}

export function recordedRadio() {
  const parts = new Map<string, Buffer>();
  const radioKeys = new Set(RADIO_CATALOG.map((entry) => entry.text));
  const catalog: { file: string; key: string }[] = JSON.parse(
    read('tasks/catalog.json').toString(),
  );
  for (const entry of catalog) {
    if (radioKeys.has(entry.key)) parts.set(entry.key, pcm(read(join('tasks/clips', entry.file))));
  }
  addRecordings(parts, false);
  const preview = parts.get(JSON.stringify([LEARN_REFERENCE]))!;
  parts.set('preview', preview);
  parts.set(JSON.stringify(['preview']), preview);
  // A short radio-open tone confirms enablement in practice without a race greeting.
  parts.set(JSON.stringify(['Rádio pronto.']), opening);
  const { file, clips } = sprite('rafael', parts);
  return { file, clips };
}

export function recordedTasks() {
  const catalog: { file: string; key: string }[] = JSON.parse(
    read('tasks/catalog.json').toString(),
  );
  const parts = new Map(
    catalog.map((entry) => [entry.key, pcm(read(join('tasks/clips', entry.file)))]),
  );
  addRecordings(parts, true);
  return sprite('tasks-rafael', parts);
}
