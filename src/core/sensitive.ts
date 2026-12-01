const SENSITIVE_WORD = /\b(?:pin|otp|password|sandi|cvv|kode\s+verifikasi)\b/i;
const LONG_DIGITS = /\d{10,}/;

/** True when a message must never be parsed, stored or forwarded. */
export function containsSensitiveInput(text: string): boolean {
  return SENSITIVE_WORD.test(text) || LONG_DIGITS.test(text);
}
