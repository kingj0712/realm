import type { FC } from 'react';

// A number in running text, with its sign, tilde, separators or colon: 61,
// ~38, +0.3, 1,250, 14:02. (No lookbehind: Safari before 16.4 cannot parse one.)
const NUMBER = /([~+\u2212-]?\d(?:[\d.,:]*\d)?)/;

// Text with its numbers set brighter than its words.
// joinUnitText puts a narrow space before a unit. Between a bold number and a light word
// it closes up ("8mph"), beside "24 h" with a whole one, so here they are all whole.
export const NumberText: FC<{ children: string }> = ({ children }) =>
  children
    .replace(/\u202f/g, '\u00a0')
    .split(NUMBER)
    .map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

// The one live line under a hero (spec 7.1), as plain text: "H 61 L 42 in 24 h",
// "~38 days left", "For 12 min". The numbers in it are set brighter than the
// words by themselves.
// Notes to self: it is derived data, not a caption. If the text would be the
// same tomorrow, it does not belong here.
export const ContextLine: FC<{ children: string }> = ({ children }) => (
  <div className="context-line">
    <NumberText>{children}</NumberText>
  </div>
);
