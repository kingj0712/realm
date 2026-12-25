// For words that begin a line here and stand in the middle of one there: "now", "since
// 10:46 PM". Never for a unit, where the case means something (value.ts).
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
