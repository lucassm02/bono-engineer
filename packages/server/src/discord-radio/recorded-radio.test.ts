import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TASK_VOICE_MANIFEST } from '@gt7/shared';
import { expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { radioAudio } from './audio.ts';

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
