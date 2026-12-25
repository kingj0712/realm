import { useState, type ReactNode } from 'react';
import { ConfirmModal } from '../ConfirmModal';

export interface Question {
  // What the press does, for the title and the button: Unlock.
  verb: string;
  // To what: Front door. Or the whole sentence in `message`.
  name: string;
  message?: string;
  // It also wants a code.
  askCode?: boolean;
  onYes: (code: string | undefined) => void;
}

// The question before a command that asks first (asksFirst in pane/guard.ts). Render
// `question` beside the pane, and call `ask` instead of sending.
export function useQuestion(): { ask: (question: Question) => void; question: ReactNode } {
  const [asked, ask] = useState<Question | null>(null);
  const question = asked && (
    <ConfirmModal
      title={asked.verb}
      message={asked.message ?? `${asked.verb} ${asked.name}?`}
      confirmText={asked.verb}
      askCode={asked.askCode}
      onCancel={() => ask(null)}
      onConfirm={(code) => {
        ask(null);
        asked.onYes(code);
      }}
    />
  );
  return { ask, question };
}
