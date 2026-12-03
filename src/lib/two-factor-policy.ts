// Who needs two-factor sign-in, and from when. No imports, so lib/auth.ts can use it.

/** Staff must have two-factor set up from this date (before it, the portals show a reminder). */
export const TWO_FACTOR_REQUIRED_FROM = new Date("2026-12-17T00:00:00+05:00");

/** Every login except plain member logins. */
export const isStaffRole = (role: string) => role !== "MEMBER";

export const twoFactorEnforced = (now = new Date()) => now >= TWO_FACTOR_REQUIRED_FROM;

export const needsTwoFactorSetup = (u: { role: string; totpEnabledAt?: Date | null }) => isStaffRole(u.role) && !u.totpEnabledAt;
