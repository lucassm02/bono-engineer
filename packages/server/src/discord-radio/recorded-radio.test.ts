import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TASK_VOICE_MANIFEST } from '@gt7/shared';
import {
  BRAKE_MARKS,
  detailedBrakeUtterance,
  lapNumberSegment,
  MAX_RADIO_POSITION,
  MAX_RECORDED_LAP_NUMBER,
  positionSegment,
  RACE_BEST_FINAL_LAP,
  RACE_BEST_LAP_PREFIX,
  RACE_FINISH_RECOVERY,
  RACE_FLAG,
  RACE_SECTOR_GAINS,
  RACE_WELL_DONE,
  RADIO_CATALOG,
  tenthsAmount,
} from '@gt7/shared/radio-phrases';
import { expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { radioAudio } from './audio.ts';

it('covers the Rafael radio catalog, every finishing position and all detailed braking pairs', () => {
  const audio = radioAudio('rafael', 1);
  for (const { text } of RADIO_CATALOG) expect(audio.durationMs(text), text).toBeGreaterThan(0);
  for (let position = 1; position <= MAX_RADIO_POSITION; position++) {
    const place = positionSegment(position);
    for (const closing of [RACE_WELL_DONE, RACE_FINISH_RECOVERY])
      expect(audio.durationMs([RACE_FLAG, place, closing]), place).toBeGreaterThan(0);
  }
  for (let percent = 10; percent <= 100; percent += 10)
    for (const distance of BRAKE_MARKS)
      expect(audio.durationMs(detailedBrakeUtterance(percent, distance))).toBeGreaterThan(0);
});

it('plays Rafael coaching and qualifying compositions from the base pack', () => {
  const audio = radioAudio('rafael', 1);
  const utterances = [
    ['Box nesta volta.'],
    ['Box na próxima volta.'],
    ['Na T3', 'você melhorou.'],
    ['Na T12', 'você demorou a acelerar.', 'Na próxima, acelere mais cedo.'],
    ['Na T6', 'você demorou a acelerar.', 'Na próxima, acelere mais cedo.'],
    ['Na T12', 'foque na retomada do acelerador.'],
    ['Você melhorou', 'da T8', 'à T12.', 'Na T3', 'foque na retomada do acelerador.'],
    ['Boa volta.', 'Você melhorou', 'da T1', 'à T2.', 'Na T12', 'foque na retomada do acelerador.'],
    ['Melhorou', 'oito décimos.'],
    ['Perdeu', 'três décimos.'],
  ];
  for (const utterance of utterances) {
    expect(audio.durationMs(utterance), utterance.join(' | ')).toBeGreaterThan(0);
    expect(audio.stream(utterance)).not.toBeNull();
  }
});

it('plays the sector and best-lap compositions from the Rafael recordings', () => {
  const audio = radioAudio('rafael', 1);
  for (const prefix of RACE_SECTOR_GAINS)
    expect(audio.durationMs([prefix, tenthsAmount(4)])).toBeGreaterThan(0);
  const end = [RACE_FLAG, positionSegment(7)];
  expect(audio.durationMs([...end, RACE_BEST_FINAL_LAP])).toBeGreaterThan(0);
  for (let lap = 1; lap <= MAX_RECORDED_LAP_NUMBER; lap++)
    expect(audio.durationMs([...end, RACE_BEST_LAP_PREFIX, lapNumberSegment(lap)])).toBeGreaterThan(
      0,
    );
});

it('serves the bundled Rafael tasks offline and plays each approved take at its recorded duration', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'bono-recordings-'));
  const server = await createApp({
    webDist: null,
    runtime: { dataDir: temp, record: false, persistConsoleIp: false },
    taskVoice: {
      fetch: () => {
        throw new Error('unexpected network request');
      },
    },
  });
  try {
    const install = await server.app.inject({
      method: 'PUT',
      url: '/api/tasks/voice',
      payload: { enabled: true, voice: 'rafael' },
    });
    expect(install.statusCode).toBe(200);
    await server.taskVoice.settled('rafael');
    const entry = TASK_VOICE_MANIFEST.voices.rafael!;
    const response = await server.app.inject({
      method: 'GET',
      url: '/api/tasks/voice/file/' + entry.file,
    });
    expect(createHash('sha256').update(response.rawPayload).digest('hex')).toBe(entry.sha256);
    const audio = radioAudio('rafael', 1);
    audio.setTaskPack(response.rawPayload, entry.clips);
    const assets = join(import.meta.dirname, '../../../../assets/audio/rafael');
    const calls: { keys: string[]; file: string }[] = JSON.parse(
      readFileSync(join(assets, 'calls.json'), 'utf8'),
    );
    for (const call of calls) {
      const wav = readFileSync(join(assets, 'calls', call.file));
      expect(audio.durationMs(call.keys), call.file).toBeCloseTo(wav.readUInt32LE(40) / 48, 5);
    }
    const sequence = ['Na T2', 'Segure a', 'Terceira marcha.'];
    const expected =
      ['@radio/open', ...sequence, '@radio/close'].reduce(
        (sum, k) => sum + entry.clips[k]![1] / 24,
        0,
      ) +
      4 * 60;
    expect(audio.durationMs(sequence)).toBeCloseTo(expected, 5);
    expect(audio.stream(sequence)).not.toBeNull();
  } finally {
    await server.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
