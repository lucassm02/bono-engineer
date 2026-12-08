/** Rebuild the recorded radio and task sprites without a TTS model or a network connection. */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordedRadio, recordedTasks } from './recorded.ts';

const web = join(import.meta.dirname, '../..');
const path = join(web, 'src/lib/radio-manifest.json');
const manifest = JSON.parse(readFileSync(path, 'utf8'));
const previous = manifest.voices.rafael?.file;
manifest.voices.rafael = recordedRadio();
const tasks = recordedTasks();
writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
writeFileSync(
  join(web, '../shared/src/radio/rafael-task-voice.ts'),
  "/* Generated from assets/audio/rafael by build-recordings.ts. */\nimport type { TaskVoiceFile } from './task-voice-types.ts';\n\nexport const RAFAEL_TASK_VOICE: TaskVoiceFile = " +
    JSON.stringify(tasks, null, 2) +
    ';\n',
);
if (
  previous &&
  previous !== manifest.voices.rafael.file &&
  /^rafael-[a-f0-9]{10}\.wav$/.test(previous)
)
  rmSync(join(web, 'public/radio', previous), { force: true });
