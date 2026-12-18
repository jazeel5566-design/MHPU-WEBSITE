import "server-only";
import { randomBytes } from "node:crypto";

/** A temporary password: 10 random characters, readable (no ambiguous letters), e.g. "k7mpq-x3ad9". */
export function tempPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const b = randomBytes(10);
  return Array.from(b, (x) => chars[x % chars.length]).join("").replace(/(.{5})/, "$1-");
}

/** How long an emailed "forgot password" password works. */
export const RESET_HOURS = 24;

/** How long a password works when the office emails login details (Admin → a member's record). */
export const LOGIN_DETAILS_DAYS = 7;
