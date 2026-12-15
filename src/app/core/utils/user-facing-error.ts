/**
 * Maps unknown catch values to a safe UI string.
 * Keeps intentional domain messages; replaces technical/network noise with `fallback`.
 */
export function toUserMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message.trim();
  if (!msg) return fallback;
  if (isTechnicalMessage(msg)) return fallback;
  return msg;
}

function isTechnicalMessage(msg: string): boolean {
  if (
    /^(Failed|Cannot|Could not|Unable|Error|HTTP|Unexpected|TypeError|Network|Fetch|Abort|Timeout)\b/i.test(
      msg
    )
  ) {
    return true;
  }
  if (/[{}\[\]]|^\w+Error:|ECONN|ENOTFOUND|status code/i.test(msg)) {
    return true;
  }
  return false;
}
