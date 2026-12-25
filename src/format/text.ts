// For words that begin a line here and stand in the middle of one there: "now", "since
// 10:46 PM". Never for a unit, where the case means something (value.ts).
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// The first letter small, for a name that goes on behind another one: "Hallway light". Not
// of an abbreviation: "Hallway TV", "Rack NAS".
export const lowerFirst = (name: string): string =>
  /^[^a-z][^a-z]/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
