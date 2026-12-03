import crypto from "node:crypto";

// Pure two-factor helpers (no request or database access): TOTP codes (RFC 6238),
// secret encryption and backup codes. Used by lib/two-factor.ts.

const STEP_MS = 30_000;

// ---------- TOTP ----------

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(s: string) {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function hotp(key: Buffer, counter: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));

/** The 30-second step the code belongs to (now, or one step either side for clock drift), or null. */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
  const c = code.replace(/\D/g, "");
  if (c.length !== 6) return null;
  const key = base32Decode(secret);
  const step = Math.floor(now / STEP_MS);
  for (const s of [step, step - 1, step + 1]) {
    if (crypto.timingSafeEqual(Buffer.from(hotp(key, s)), Buffer.from(c))) return s;
  }
  return null;
}

export function otpauthUrl(secret: string, account: string) {
  const label = encodeURIComponent(`MHPU:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=MHPU&algorithm=SHA1&digits=6&period=30`;
}

// ---------- Secret encryption (AES-256-GCM) ----------

function encKey() {
  const k = process.env.TWO_FACTOR_KEY;
  if (!k && process.env.NODE_ENV === "production") throw new Error("TWO_FACTOR_KEY must be set");
  return crypto.createHash("sha256").update(k ?? `${process.env.SESSION_SECRET}|dev-two-factor`).digest();
}

export function encryptSecret(secret: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const ct = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return "v1:" + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}

export function decryptSecret(stored: string): string | null {
  try {
    const raw = Buffer.from(stored.replace(/^v1:/, ""), "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", encKey(), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ---------- Backup codes ----------

const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789"; // no 0/o, 1/l/i
const normCode = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const hashCode = (s: string) => crypto.createHash("sha256").update(normCode(s)).digest("hex");

/** Ten codes like "k7wq-3mzp": shown once; only their hashes are stored. */
export function newBackupCodes() {
  const codes = Array.from({ length: 10 }, () => {
    const s = Array.from(crypto.randomBytes(8), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
  return { codes, hashes: codes.map(hashCode) };
}

/** The remaining hashes if the code is one of them (it is used up), otherwise null. */
export function consumeBackupCode(hashes: string[], code: string): string[] | null {
  if (normCode(code).length !== 8) return null;
  const h = hashCode(code);
  return hashes.includes(h) ? hashes.filter((x) => x !== h) : null;
}
