import type { ComponentProps } from 'react';
import { maskRankingText } from '../lib/captureForm.ts';

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (time: string) => void;
};

export function RankingTimeInput({ onValueChange, ...props }: Props) {
  return (
    <input
      {...props}
      inputMode="numeric"
      placeholder="1:30.960"
      onChange={(event) => {
        const field = event.currentTarget;
        const raw = field.value;
        const deleting = (event.nativeEvent as InputEvent).inputType?.startsWith('delete');
        const masked = deleting ? raw : maskRankingText(raw);
        if (raw !== masked) {
          // Keep the caret beside the same digit when the mask inserts separators.
          const digitsBefore = raw
            .slice(0, field.selectionStart ?? raw.length)
            .replace(/\D/g, '').length;
          let caret = 0;
          for (let seen = 0; seen < digitsBefore && caret < masked.length; caret++) {
            if (/\d/.test(masked[caret]!)) seen++;
          }
          field.value = masked;
          field.setSelectionRange(caret, caret);
        }
        onValueChange(masked);
      }}
    />
  );
}
