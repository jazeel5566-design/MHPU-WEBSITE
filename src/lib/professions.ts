import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { LEGACY_PROFESSIONS, PROFESSIONS } from "./constants";

/*
 * Professions added from approved applications. When an applicant picks "Other"
 * and writes their own profession, staff can add it to the list on approval;
 * from then on it shows in the join form's dropdown. Kept as one JSON setting.
 */
const KEY = "extraProfessions";
const OTHER_PREFIX = "Other: ";

/** "Other: Hospital attendant" → "Hospital attendant"; anything else → null. */
export const otherProfessionText = (p: string | null | undefined) =>
  p?.startsWith(OTHER_PREFIX) ? p.slice(OTHER_PREFIX.length).trim() || null : null;

const parse = (value: string | undefined): string[] => {
  try { const v = JSON.parse(value ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
};

export const getExtraProfessions = cache(async function getExtraProfessions(): Promise<string[]> {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  return parse(row?.value).sort((a, b) => a.localeCompare(b));
});

/** The join form's list: NPC disciplines and added professions in A–Z order, then Student and Other. */
export async function joinFormProfessions(): Promise<string[]> {
  const tail = ["Student", "Other"];
  const main = [...PROFESSIONS.filter((p) => !tail.includes(p)), ...(await getExtraProfessions())];
  return [...main.sort((a, b) => a.localeCompare(b)), ...tail];
}

/**
 * Adds a profession to the list (unless it's already there, ignoring case and spacing)
 * and returns the spelling to store on the member.
 */
export async function addExtraProfession(tx: Prisma.TransactionClient, name: string): Promise<string> {
  const trimmed = name.replace(/\s+/g, " ").trim().slice(0, 80);
  const clean = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const row = await tx.setting.findUnique({ where: { key: KEY } });
  const extras = parse(row?.value);
  const existing = [...PROFESSIONS, ...LEGACY_PROFESSIONS, ...extras].find((p) => norm(p) === norm(clean));
  if (existing) return existing;
  const value = JSON.stringify([...extras, clean]);
  await tx.setting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
  return clean;
}
