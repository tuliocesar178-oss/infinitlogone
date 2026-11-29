/** Roles allowed to change client passwords: administrators and the operational team. */
export const CLIENT_PASSWORD_ROLES = ['admin', 'operacional', 'logistics'] as const;

export function canChangeClientPassword(roles: readonly string[]): boolean {
  return roles.some(role => (CLIENT_PASSWORD_ROLES as readonly string[]).includes(role));
}

/** A target is changeable only when it is a client account with no staff or driver privileges. */
export function isChangeableClientAccount(roles: readonly string[]): boolean {
  return roles.includes('client') && !roles.some(role => role !== 'client');
}