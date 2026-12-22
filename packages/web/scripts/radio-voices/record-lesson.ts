// Record the braking-lesson takes (spec 22) with Cartesia and mix them as radio fragments.
// Needs CARTESIA_API_KEY (.env at the repository root). Takes already in the catalog are skipped.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LESSON_LINES,
  MAX_RECORDED_LAP_NUMBER,
  MAX_SPOKEN_NUMBER,
  numberSegment,
  ptNumber,
} from '../../../shared/src/radio/phrases.ts';

const repo = join(import.meta.dirname, '../../../..');
const assets = join(repo, 'assets/audio/rafael');
const env = join(repo, '.env');
if (existsSync(env)) process.loadEnvFile(env);
const apiKey = process.env.CARTESIA_API_KEY;
if (!apiKey) throw new Error('Set CARTESIA_API_KEY');

const VOICE = '07b6f895-78b9-4921-8e10-8a21c99c2e8a'; // Rafael, pt-BR
const praise: string[] = [LESSON_LINES.hit, LESSON_LINES.releaseGood, LESSON_LINES.endGood];
const lines = [
  ...Array.from({ length: MAX_SPOKEN_NUMBER - MAX_RECORDED_LAP_NUMBER }, (_, i) => {
    const value = MAX_RECORDED_LAP_NUMBER + i + 1;
    const words = ptNumber(value);
    return { key: numberSegment(value), say: `${words[0]!.toUpperCase()}${words.slice(1)}.` };
  }),
  ...Object.values(LESSON_LINES).map((text) => ({ key: text as string, say: text as string })),
];

interface Take {
  key: string;
  say: string;
  file: string;
  source: string;
  emotion: string;
}
const catalogPath = join(assets, 'radio-fragments/catalog.json');
const catalog: Take[] = JSON.parse(readFileSync(catalogPath, 'utf8'));

/** Rewrite the provider's WAV with the 44-byte header the mixer expects. */
function canonical(wav: Buffer): Buffer {
  let at = 12;
  while (at + 8 <= wav.length && wav.toString('ascii', at, at + 4) !== 'data')
    at += 8 + wav.readUInt32LE(at + 4);
  const declared = wav.readUInt32LE(at + 4);
  const data = wav.subarray(at + 8, at + 8 + Math.min(declared, wav.length - at - 8));
  const header = Buffer.from(readFileSync(join(assets, 'radio-opening.wav')).subarray(0, 44));
  header.writeUInt32LE(data.length + 36, 4);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

async function synthesize(say: string, emotion: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch('https://api.cartesia.ai/tts/bytes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey!,
        'Cartesia-Version': '2026-08-14',
      },
      body: JSON.stringify({
        model_id: 'sonic-3.6',
        transcript: say,
        voice: VOICE,
        output_format: { container: 'wav', encoding: 'pcm_s16le', sample_rate: 24000 },
        locale: 'pt-BR',
        generation_config: { speed: 1.2, volume: 1.7, emotion },
      }),
    });
    if (response.ok) return canonical(Buffer.from(await response.arrayBuffer()));
    if (attempt === 4 || (response.status !== 429 && response.status < 500))
      throw new Error(`Cartesia ${response.status}: ${await response.text()}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
  }
}

let id = Math.max(...catalog.map((take) => parseInt(take.file, 10)));
for (const { key, say } of lines) {
  if (catalog.some((take) => take.key === key)) continue;
  id++;
  const slug = say
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const file = `${id}-${slug}.wav`;
  const emotion = praise.includes(key) ? 'content' : 'calm';
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '_');
  writeFileSync(join(assets, 'originals/radio-fragments', file), await synthesize(say, emotion));
  execFileSync(process.execPath, [join(import.meta.dirname, 'mix-call.mjs'), file, '--fragment']);
  const source = `cartesia_${stamp}Z_Rafael_sonic-3.6_pt_BR_speed-1.2_volume-1.7_sr-24000.wav`;
  catalog.push({ key, say, file, source, emotion });
  // Saved after every take, so an interrupted run does not pay for the same line twice.
  writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(file);
}
