// Google's limit is a little higher
const mostCharacters = 4000;

/** Splits lines into texts that each go in one request */
export const inParts = (lines: string[], most = mostCharacters) => {
  const parts: string[][] = [[]];
  let size = 0;
  for (const line of lines) {
    if (size + line.length > most && size > 0) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1)!.push(line);
    size += line.length + 1;
  }
  return parts;
};
