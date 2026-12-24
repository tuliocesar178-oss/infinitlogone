/** Same public tracking format accepted by the existing tracking handler. */
export function homeTrackingCode(value: string): string | null {
  const code = value.trim();
  return /^[A-Za-z0-9-]{4,40}$/.test(code) ? code.toUpperCase() : null;
}
