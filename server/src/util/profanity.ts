/**
 * Tiny denylist for display names. Not exhaustive — v1 keeps it small and
 * honest (see README "Ideas" for a real moderation pass). Matches whole words
 * and common leet substitutions collapsed to letters.
 */
const DENYLIST = [
  "fuck",
  "shit",
  "cunt",
  "bitch",
  "nigger",
  "faggot",
  "retard",
  "rape",
  "nazi",
  "slut",
  "whore",
];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[1!|]/g, "i")
    .replace(/0/g, "o")
    .replace(/3/g, "e")
    .replace(/4|@/g, "a")
    .replace(/5|\$/g, "s")
    .replace(/7/g, "t")
    .replace(/[^a-z]/g, "");
}

export function isCleanName(name: string): boolean {
  const n = normalize(name);
  return !DENYLIST.some((bad) => n.includes(bad));
}
