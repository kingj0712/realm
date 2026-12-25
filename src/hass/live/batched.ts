// Everything that is asked in one go, as one question. The panes of a page mount together
// and are refreshed by the same tick, so what each of them needs is asked for in the same
// moment.
//
// Notes to self: this is not about tidiness. Home Assistant reads its database in Python
// threads that keep taking the lock from each other. A day of ten sensors took it two
// seconds in ten requests at once, and a fifth of a second in one (2026.12.3 on SQLite).
export function batched<Q, A>(
  // Questions with another key are asked separately.
  keyOf: (question: Q) => string,
  // Answers in the order of the questions. One of them can be a promise: what one question
  // still needs, or is refused, is not waited for by the others.
  ask: (questions: Q[]) => Promise<ReadonlyArray<A | PromiseLike<A>>>,
  most = Infinity,
): (question: Q) => Promise<A> {
  interface Call {
    question: Q;
    resolve(answer: A | PromiseLike<A>): void;
    reject(error: unknown): void;
  }
  const waiting = new Map<string, Call[]>();

  async function send(calls: Call[]): Promise<void> {
    try {
      const answers = await ask(calls.map((call) => call.question));
      calls.forEach((call, i) => call.resolve(answers[i]));
    } catch (error) {
      calls.forEach((call) => call.reject(error));
    }
  }

  return (question) =>
    new Promise((resolve, reject) => {
      const key = keyOf(question);
      const calls = waiting.get(key);
      if (calls) {
        calls.push({ question, resolve, reject });
        return;
      }
      const all: Call[] = [{ question, resolve, reject }];
      waiting.set(key, all);
      // Behind everything that is asking right now.
      void Promise.resolve().then(() => {
        waiting.delete(key);
        for (let i = 0; i < all.length; i += most) void send(all.slice(i, i + most));
      });
    });
}
