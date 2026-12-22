import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  attentionCornerSegment,
  cornerSegment,
  LEARN_REFERENCE,
  LESSON_LINES,
  MAX_CORNER,
  RACE_BEST_LAP_PREFIX,
  RADIO_CATALOG,
  RADIO_CLOSE,
  RADIO_HELLO,
  RADIO_OPEN,
  RADIO_SEQUENCE_GAP_MS,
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
const radioTaskFragments: Record<string, readonly string[]> = {
  'Alivia o acelerador.': ['Alivie o acelerador.'],
  'Na próxima, comece a soltar quando virar.': ['Solte o freio aos poucos enquanto vira.'],
  'Na próxima, freie mais tarde.': ['Freie', 'mais tarde.'],
  'Na próxima, acelere mais cedo.': ['Acelere', 'mais cedo.'],
  'Na próxima, emende freio e acelerador.': ['Emende freio e acelerador.'],
  'Na próxima, alivie o pico do freio.': ['Alivie o pico do freio.'],
  'Na próxima, solte o freio mais suave.': ['Solte o freio mais devagar.'],
  'Na próxima, acelere de forma progressiva.': ['Acelere de forma progressiva.'],
  'Na próxima, vire menos na entrada.': ['Vire menos na entrada.'],
  'Na próxima, abra o acelerador mais devagar.': ['Acelere', 'mais devagar.'],
  'Na próxima, tire um pouco de volante.': ['Tire um pouco de volante.'],
  'Na próxima, dose o acelerador.': ['Dose o acelerador.'],
};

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

/** Lead-ins always followed by another clip: their recorded tail pause is cut to `TIGHT_TAIL_MS`. */
const TIGHT_LEAD_INS: string[] = [RACE_BEST_LAP_PREFIX, LESSON_LINES.youHit];
const TIGHT_TAIL_MS = 40;
const FADE_MS = 15;

/** Cut the trailing pause of a 24 kHz clip to `keepMs` after the last voiced 10 ms window. */
function trimTail(samples: Buffer, keepMs: number): Buffer {
  const window = 240;
  const levels: number[] = [];
  for (let i = 0; i + window <= samples.length / 2; i += window) {
    let sum = 0;
    for (let j = i; j < i + window; j++) sum += (samples.readInt16LE(j * 2) / 32768) ** 2;
    levels.push(Math.sqrt(sum / window));
  }
  const voiced = Math.max(...levels) / 8; // 18 dB below the peak: above the radio noise bed.
  let last = levels.length - 1;
  while (last > 0 && levels[last]! < voiced) last--;
  const end = Math.min(samples.length / 2, (last + 1) * window + 24 * keepMs);
  const out = Buffer.from(samples.subarray(0, end * 2));
  const fade = 24 * FADE_MS;
  for (let i = 0; i < fade && i < end; i++) {
    const at = (end - 1 - i) * 2;
    out.writeInt16LE(Math.round((out.readInt16LE(at) * i) / fade), at);
  }
  return out;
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
  const fragments: { file: string; key: string }[] = JSON.parse(
    read('radio-fragments/catalog.json').toString(),
  );
  for (const entry of fragments) {
    if (!radioKeys.has(entry.key) || parts.has(entry.key))
      throw new Error(`Unknown or duplicate radio fragment: ${entry.key}`);
    const clip = pcm(read(join('radio-fragments', entry.file)));
    parts.set(entry.key, TIGHT_LEAD_INS.includes(entry.key) ? trimTail(clip, TIGHT_TAIL_MS) : clip);
  }
  const taskFiles = new Map(catalog.map(({ key, file }) => [key, file]));
  const gap = Buffer.alloc(2 * 24 * RADIO_SEQUENCE_GAP_MS);
  function reuse(key: string, sources: readonly string[]) {
    if (!radioKeys.has(key) || parts.has(key)) throw new Error(`Invalid reused clip: ${key}`);
    const audio = sources.flatMap((source, index) => {
      const file = taskFiles.get(source);
      if (!file) throw new Error(`Unknown task fragment: ${source}`);
      const fragment = pcm(read(join('tasks/clips', file)));
      return index === 0 ? [fragment] : [gap, fragment];
    });
    parts.set(key, Buffer.concat(audio));
  }
  for (const [key, sources] of Object.entries(radioTaskFragments)) reuse(key, sources);
  for (let corner = 1; corner <= MAX_CORNER; corner++)
    reuse(attentionCornerSegment(corner), ['Atenção.', cornerSegment(corner)]);
  addRecordings(parts, false);
  const preview = parts.get(JSON.stringify([LEARN_REFERENCE]))!;
  parts.set('preview', preview);
  parts.set(JSON.stringify(['preview']), preview);
  // Older source sets can still confirm enablement with the opening tone.
  if (!parts.has(RADIO_HELLO)) parts.set(JSON.stringify([RADIO_HELLO]), opening);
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
