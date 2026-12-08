import { RAFAEL_TASK_VOICE } from './rafael-task-voice.ts';
import { TASK_VOICE_MANIFEST as synthetic } from './task-voice-manifest.ts';
import type { TaskVoiceManifest } from './task-voice-types.ts';

export const TASK_VOICE_MANIFEST: TaskVoiceManifest = {
  ...synthetic,
  voices: { ...synthetic.voices, rafael: RAFAEL_TASK_VOICE },
};
