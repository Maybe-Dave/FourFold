const HOOKED: Record<string, string> = { ɓ: "b", ɗ: "d", ƙ: "k", ƴ: "y" };

// "Ọláṣeun" and "olaseun" must match, because few phones make ọ or ṣ easy to type.
export function plainText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ɓɗƙƴ]/g, (letter) => HOOKED[letter])
    .replace(/['’`ʼ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Every typed word must appear somewhere in the name, in any order. Names
// with a word that starts with what was typed come first; otherwise the
// given order stays.
export function searchNames<T extends { name: string }>(
  people: readonly T[],
  query: string
): T[] {
  const words = plainText(query).split(" ").filter(Boolean);
  if (words.length === 0) return [...people];

  const starts: T[] = [];
  const contains: T[] = [];
  for (const person of people) {
    const name = ` ${plainText(person.name)}`;
    if (!words.every((word) => name.includes(word))) continue;
    (words.every((word) => name.includes(` ${word}`)) ? starts : contains).push(
      person
    );
  }
  return [...starts, ...contains];
}
