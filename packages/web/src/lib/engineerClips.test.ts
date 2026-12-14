import { describe, expect, it, vi } from 'vitest';

// Synthetic manifest: the English voice lacks one phrase the Portuguese default (rafael) has.
vi.mock('./radio-manifest.json', () => ({
  default: {
    format: 1,
    sampleRate: 24000,
    sequenceGapMs: 60,
    voices: {
      rafael: {
        file: 'rafael-test.wav',
        clips: {
          'Pneus frios.': [0, 24000],
          Melhorou: [26400, 2400],
          'dois décimos.': [31200, 4800],
        },
      },
      'en-michael': {
        file: 'en-michael-test.wav',
        clips: { Melhorou: [0, 2400], 'dois décimos.': [4800, 4800] },
      },
    },
  },
}));

const { pickRadioPack, radioClipMs, radioPack, radioUtteranceMs, hasRadioUtterance } = await import(
  './engineerClips.ts'
);

describe('montagem determinística', () => {
  it('returns the exact played duration of a sequence: clips / rate + fixed gaps', () => {
    const pack = radioPack('radio:en-michael')!;
    expect(radioClipMs(pack, 'Melhorou')).toBe(100);
    expect(radioUtteranceMs(pack, 'Melhorou')).toBe(100);
    expect(radioUtteranceMs(pack, ['Melhorou', 'dois décimos.'])).toBe(100 + 200 + 60);
    expect(radioUtteranceMs(pack, ['Melhorou', 'dois décimos.'], 1.08)).toBeCloseTo(
      300 / 1.08 + 60,
      9,
    );
    expect(radioUtteranceMs(pack, ['Melhorou', 'Pneus frios.'])).toBeUndefined();
    expect(radioUtteranceMs(pack, [])).toBeUndefined();
    expect(hasRadioUtterance(pack, ['Melhorou'])).toBe(true);
  });
});

describe('fallback de pacote', () => {
  it('plays only the chosen voice: one voice per language, nothing to fall back to', () => {
    const all = () => true;
    expect(pickRadioPack('radio:en-michael', 'Melhorou', all)?.voiceId).toBe('radio:en-michael');
    expect(pickRadioPack('radio:en-michael', 'Pneus frios.', all)).toBeNull();
    expect(pickRadioPack('radio:en-michael', ['Pneus frios.', 'Melhorou'], all)).toBeNull();
    expect(pickRadioPack('radio:rafael', 'Sem clipe.', all)).toBeNull();
  });

  it('reports unavailable audio when the pack failed, and sends removed IDs to the default', () => {
    expect(pickRadioPack('radio:rafael', 'Melhorou', () => false)).toBeNull();
    // Unknown/removed IDs never reach device synthesis: they resolve to the default pack.
    expect(pickRadioPack('radio:santa', 'Melhorou', () => true)?.voiceId).toBe('radio:rafael');
    expect(pickRadioPack('radio:dora', 'Pneus frios.', () => true)?.voiceId).toBe('radio:rafael');
  });
});
