/** Bytes per step; more arguments at once can exceed the call stack. */
const CHUNK_SIZE = 0x8000;

/** Base64 of the UTF-8 bytes of `text`, the form Qortal publications use. */
export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK_SIZE));
  }
  return btoa(binary);
}
