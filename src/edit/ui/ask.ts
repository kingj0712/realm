// A question with two answers, from code that is not a component: Reset, Import. The
// window is drawn by AskHost. One at a time; a second one answers the first with no.

export interface Question {
  title: string;
  text: string;
  // Both name what happens: "Reset dashboard" and "Keep mine", never Yes and No.
  yes: string;
  no: string;
}

export interface Asking extends Question {
  answer: (yes: boolean) => void;
}

let now: Asking | null = null;
const listeners = new Set<() => void>();
const show = (next: Asking | null) => {
  now = next;
  listeners.forEach((run) => run());
};

export const asking = {
  get: () => now,
  subscribe: (run: () => void) => {
    listeners.add(run);
    return () => void listeners.delete(run);
  },
};

export function ask(question: Question): Promise<boolean> {
  now?.answer(false);
  return new Promise((resolve) => {
    show({
      ...question,
      answer: (yes) => {
        show(null);
        resolve(yes);
      },
    });
  });
}
