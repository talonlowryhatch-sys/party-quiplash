// Excludes visually ambiguous characters (I/O/0/1 etc.) since the code is read off a shared screen.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

/** Generates a code guaranteed not to collide with `existingCodes`. */
export function generateUniqueRoomCode(existingCodes: ReadonlySet<string>): string {
  let code = generateRoomCode();
  while (existingCodes.has(code)) {
    code = generateRoomCode();
  }
  return code;
}
