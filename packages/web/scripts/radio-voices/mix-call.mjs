// Mix one clean Rafael take with the approved radio opening and closing.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../assets/audio/rafael/', import.meta.url));
const file = process.argv[2];
if (!file || file !== basename(file) || !/^\d+-.+\.wav$/.test(file))
  throw new Error('Pass the numbered WAV filename from originals/calls');

function readWav(path) {
  const wav = readFileSync(join(root, path));
  if (
    wav.toString('ascii', 36, 40) !== 'data' ||
    wav.readUInt32LE(40) !== wav.length - 44 ||
    wav.readUInt16LE(20) !== 1 ||
    wav.readUInt16LE(22) !== 1 ||
    wav.readUInt32LE(24) !== 24000 ||
    wav.readUInt16LE(34) !== 16
  )
    throw new Error('Expected mono 24 kHz 16-bit PCM: ' + path);
  return wav;
}

function filter(hz, highPass = false) {
  const alpha = 1 - Math.exp((-2 * Math.PI * hz) / 24000);
  let low = 0;
  return (sample) => {
    low += alpha * (sample - low);
    return highPass ? sample - low : low;
  };
}

function noise(seed, high, low) {
  let bass = 0,
    band = 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = seed / 2147483648 - 1;
    bass += high * (white - bass);
    band += low * (white - bass - band);
    return band;
  };
}

const dry = readWav(join('originals/calls', file)).subarray(44);
const voice = new Float64Array(dry.length / 2);
const highPass = filter(300, true),
  lowPass = filter(3700),
  top = filter(3900);
let envelope = 0,
  dryEnergy = 0,
  filteredEnergy = 0;
for (let i = 0; i < voice.length; i++) {
  const sample = dry.readInt16LE(i * 2) / 32768;
  const filtered = top(lowPass(highPass(sample)));
  envelope += (Math.abs(filtered) > envelope ? 0.012 : 0.00055) * (Math.abs(filtered) - envelope);
  voice[i] = Math.tanh((filtered * 1.5) / Math.max(1, envelope / 0.15) ** 0.45);
  dryEnergy += sample ** 2;
  filteredEnergy += voice[i] ** 2;
}
const gain = Math.sqrt(dryEnergy / filteredEnergy);
if (!Number.isFinite(gain)) throw new Error('Silent recording');
const id = parseInt(file, 10);
const hiss = noise(
  8675309 + id,
  1 - Math.exp((-2 * Math.PI * 950) / 24000),
  1 - Math.exp((-2 * Math.PI * 5300) / 24000),
);
const background = noise(7721 + id, 0.2, 0.69);
const bed = Float64Array.from(voice, () => hiss() * 0.016);
let peak = 0;
for (let i = 0; i < voice.length; i++) peak = Math.max(peak, Math.abs(voice[i] * gain + bed[i]));
const limiter = Math.min(1, 0.94 / peak);
const mixed = Buffer.alloc(dry.length);
for (let i = 0; i < voice.length; i++) {
  const sample = limiter * (voice[i] * gain * 10 ** (-2 / 20) + bed[i]) + background() * 0.046;
  mixed.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(sample * 32768))), i * 2);
}
const opening = readWav('radio-opening.wav');
const result = Buffer.concat([opening, mixed, readWav('radio-close.wav').subarray(44)]);
result.writeUInt32LE(result.length - 8, 4);
result.writeUInt32LE(result.length - 44, 40);
writeFileSync(join(root, 'calls', file), result);
