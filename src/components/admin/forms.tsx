"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { KeyRound, Mail } from "lucide-react";
import {
  approveApplication, updateMember, recordPayment, resetPassword, emailLoginDetails, staffReply, createBallot,
  saveAffiliate, createStaff, saveSettings, startDuesCollection, stopDuesCollection, type AState,
} from "@/app/actions/admin";
import { ATOLLS, LEGACY_PROFESSIONS, MEMBER_STATUSES, PROFESSIONS, ROLE_LABELS, ROLES } from "@/lib/constants";
import { Field, Input, Notice, Select, Textarea, Checkbox } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import type { Settings } from "@/lib/settings";

function Result({ state }: { state: AState }) {
  if (state.error) return <Notice tone="red">{state.error}</Notice>;
  if (!state.ok) return null;
  return (
    <Notice>
      {state.message}
      {state.tempPassword && (
        <div className="mt-2 flex items-center gap-2 rounded-lg bg-white px-3 py-2 font-mono text-sm text-ink ring-1 ring-emerald-200">
          <KeyRound className="size-4 text-emerald-700" /> {state.tempPassword}
        </div>
      )}
    </Notice>
  );
}

const WHY = { workplace: "by workplace", atoll: "by atoll", default: "default union" } as const;

export function ApproveForm({ id, affiliates, auto, otherProfession }: { id: string; affiliates: { id: string; shortName: string }[]; auto?: { shortName: string; why: keyof typeof WHY } | null; otherProfession?: string | null }) {
  const [state, action] = useActionState<AState, FormData>(approveApplication, {});
  if (state.ok)
    return (
      <div className="w-full space-y-3">
        <Result state={state} />
        <p className="text-xs text-muted">This password is shown once. The member should change it after first login.</p>
        <a href="/admin/applications" className="inline-flex h-8 items-center rounded-full bg-brand-700 px-3 text-sm font-semibold text-white">Done — next application</a>
      </div>
    );
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <Field label="Workplace union"><Select name="affiliateId" defaultValue="auto" className="h-9 py-1.5"><option value="auto">Automatic{auto ? ` — ${auto.shortName} (${WHY[auto.why]})` : " — no union set up"}</option><option value="">None</option>{affiliates.map((a) => <option key={a.id} value={a.id}>{a.shortName}</option>)}</Select></Field>
      {otherProfession && <Field label="Add profession to the list" hint="They chose Other. Correct the wording if needed; clear it to leave the list unchanged."><Input name="newProfession" defaultValue={otherProfession} maxLength={80} className="h-9 py-1.5" /></Field>}
      <SubmitButton size="sm" pendingText="Approving…">Approve & create login</SubmitButton>
      {state.error && <div className="w-full"><Result state={state} /></div>}
    </form>
  );
}

type M = { version?: string; userTitle?: string | null; hasLogin?: boolean; id: string; fullName: string; phone: string; email: string; idNumber: string; address: string | null; nationality: string; joinedAt: string; unionMemberNo: string | null; needsReview: boolean; reviewNote: string | null; profession: string; role: string | null; employer: string; atoll: string; status: string; affiliateId: string | null; isRep: boolean; notes: string | null; duesPaidUntil: string };

export function MemberEditForm({ m, affiliates, readOnly, extraProfessions = [] }: { m: M; affiliates: { id: string; name: string }[]; readOnly?: boolean; extraProfessions?: string[] }) {
  const [state, action] = useActionState<AState, FormData>(updateMember, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><Result state={state} /></div>
      <input type="hidden" name="id" value={m.id} />
      {/* Keyed by the record's last update so the fields reload with the saved values (selects otherwise snap back). */}
      <fieldset key={m.version} disabled={readOnly} className="contents">
        <Field label="Full name"><Input name="fullName" defaultValue={m.fullName} /></Field>
        <Field label="Phone"><Input name="phone" defaultValue={m.phone} /></Field>
        <Field label="Email" hint={m.hasLogin ? "Also changes the email they sign in with." : undefined}><Input name="email" type="email" defaultValue={m.email} /></Field>
        <Field label="ID card / passport no."><Input name="idNumber" defaultValue={m.idNumber} /></Field>
        <Field label="Present address"><Input name="address" defaultValue={m.address ?? ""} /></Field>
        <Field label="Nationality"><Input name="nationality" defaultValue={m.nationality} /></Field>
        <Field label="Member since"><Input type="date" name="joinedAt" defaultValue={m.joinedAt} /></Field>
        <Field label="Profession"><Select name="profession" defaultValue={m.profession}><optgroup label="NPC job matrix disciplines">{PROFESSIONS.map((p) => <option key={p}>{p}</option>)}</optgroup>{extraProfessions.length > 0 && <optgroup label="Added from applications">{extraProfessions.map((p) => <option key={p}>{p}</option>)}</optgroup>}<optgroup label="Earlier categories">{LEGACY_PROFESSIONS.map((p) => <option key={p}>{p}</option>)}{m.profession && !PROFESSIONS.includes(m.profession) && !LEGACY_PROFESSIONS.includes(m.profession) && !extraProfessions.includes(m.profession) && <option>{m.profession}</option>}</optgroup></Select></Field>
        <Field label="Job title"><Input name="role" defaultValue={m.role ?? ""} /></Field>
        <Field label="Workplace"><Input name="employer" defaultValue={m.employer} /></Field>
        <Field label="Atoll"><Select name="atoll" defaultValue={m.atoll}>{ATOLLS.map((a) => <option key={a}>{a}</option>)}</Select></Field>
        <Field label="Status"><Select name="status" defaultValue={m.status}>{MEMBER_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
        <Field label="Workplace union" hint={m.unionMemberNo ? `Union number ${m.unionMemberNo}. Choosing another union gives a new number from that union.` : "Choosing a union gives the member a number from that union."}><Select name="affiliateId" defaultValue={m.affiliateId ?? ""}><option value="">None</option>{affiliates.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        <Field label="Dues paid until"><Input type="date" name="duesPaidUntil" defaultValue={m.duesPaidUntil} /></Field>
        <div className="flex items-end pb-2"><Checkbox name="isRep" defaultChecked={m.isRep} label="Workplace representative (shown on 'Find your rep')" /></div>
        {m.hasLogin && <Field label="Title / position (shown when logged in)" hint="For ExCom and officers, e.g. Treasurer. Leave blank for ordinary members."><Input name="userTitle" defaultValue={m.userTitle ?? ""} placeholder="e.g. Vice President" /></Field>}
        {m.needsReview && <Field label="To check" hint="Update this as you correct things. Mark the record as reviewed when it's all done." className="sm:col-span-2"><Textarea name="reviewNote" defaultValue={m.reviewNote ?? ""} rows={3} /></Field>}
        <Field label="Internal notes" className="sm:col-span-2"><Textarea name="notes" defaultValue={m.notes ?? ""} rows={3} /></Field>
        {!readOnly && <div><SubmitButton>Save member</SubmitButton></div>}
      </fieldset>
    </form>
  );
}

export function PaymentForm({ memberId, dues, registrationFee, smsTo }: { memberId: string; dues: number; registrationFee: number; smsTo?: string | null }) {
  const [state, action] = useActionState<AState, FormData>(recordPayment, {});
  const [kind, setKind] = useState<"dues" | "registration">("dues");
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) { ref.current?.reset(); setKind("dues"); } }, [state]);
  const reg = kind === "registration";
  return (
    <form ref={ref} action={action} className="space-y-3">
      <Result state={state} />
      <input type="hidden" name="memberId" value={memberId} />
      <Field label="Payment for">
        <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value as "dues" | "registration")}>
          <option value="dues">Monthly dues</option>
          <option value="registration">Registration fee</option>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (MVR)"><Input key={kind} name="amount" type="number" step="0.01" defaultValue={reg ? registrationFee : dues} required /></Field>
        {!reg && <Field label="Months covered"><Input name="months" type="number" min={1} defaultValue={1} /></Field>}
        {!reg && <Field label="Period"><Input name="period" placeholder="2026-11" /></Field>}
        <Field label="Method"><Select name="method" defaultValue="BANK_TRANSFER"><option value="BANK_TRANSFER">Bank transfer</option><option value="SALARY_DEDUCTION">Salary deduction</option><option value="CASH">Cash</option><option value="CARD">Card</option></Select></Field>
      </div>
      <Field label="Reference"><Input name="reference" /></Field>
      {reg && <p className="text-xs text-slate-500">Records the registration fee only: no dues months are added. An inactive member becomes active.</p>}
      {!reg && smsTo && <Checkbox name="thank" defaultChecked label={`Send a thank-you SMS to ${smsTo}`} />}
      <SubmitButton size="sm">Record payment</SubmitButton>
    </form>
  );
}

/** Email the member their username and a new temporary password. */
export function EmailLoginForm({ memberId, to, lastSent }: { memberId: string; to: string | null; lastSent: string | null }) {
  const [state, action] = useActionState<AState, FormData>(emailLoginDetails, {});
  return (
    <form action={action} className="space-y-3">
      <Result state={state} />
      <input type="hidden" name="memberId" value={memberId} />
      <p className="text-sm text-muted">{to ? <>Sends their username and a new temporary password to <span className="break-all font-semibold text-ink">{to}</span>. Their current password keeps working until they use the new one.</> : "No email address for this member. Add one under Member details to send their login details."}</p>
      {lastSent && <p className="text-xs text-muted">Last sent from here: {lastSent}</p>}
      <SubmitButton size="sm" disabled={to ? undefined : true} pendingText="Sending…" confirm={`Email login details to ${to}?`}><Mail className="size-4" /> Email login details</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ userId, smsTo }: { userId: string; smsTo?: string | null }) {
  const [state, action] = useActionState<AState, FormData>(resetPassword, {});
  return (
    <form action={action} className="space-y-3">
      <Result state={state} />
      <input type="hidden" name="userId" value={userId} />
      {smsTo && <Checkbox name="sms" defaultChecked label={`Send the new password to the member by SMS (${smsTo})`} />}
      <SubmitButton size="sm" variant="outline" confirm="Generate a new temporary password? The old one will stop working."><KeyRound className="size-4" /> Reset password</SubmitButton>
    </form>
  );
}

export function StaffReplyForm({ caseId }: { caseId: string }) {
  const [state, action] = useActionState<AState, FormData>(staffReply, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      {state.error && <Notice tone="red">{state.error}</Notice>}
      <input type="hidden" name="caseId" value={caseId} />
      <Textarea name="body" rows={4} required placeholder="Write to the member, or tick 'internal note' for staff only…" />
      <div className="flex items-center justify-between gap-3">
        <Checkbox name="internal" label="Internal note (not visible to member)" />
        <SubmitButton pendingText="Sending…">Send</SubmitButton>
      </div>
    </form>
  );
}

export function BallotForm() {
  const [state, action] = useActionState<AState, FormData>(createBallot, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><Result state={state} /></div>
      <Field label="Ballot title" required><Input name="title" required placeholder="e.g. Ratify 2027 pay agreement" /></Field>
      <Field label="Question" required><Input name="question" required placeholder="Do you accept the offer?" /></Field>
      <Field label="Opens" required><Input type="datetime-local" name="opensAt" required /></Field>
      <Field label="Closes" required><Input type="datetime-local" name="closesAt" required /></Field>
      <Field label="Background (optional)"><Textarea name="description" rows={4} /></Field>
      <Field label="Options — one per line" required><Textarea name="options" rows={4} required defaultValue={"Yes\nNo"} /></Field>
      <div><SubmitButton>Create ballot</SubmitButton></div>
    </form>
  );
}

type Aff = { id?: string; name: string; nameDv: string | null; shortName: string; description: string | null; website: string | null; memberCount: number; workplace?: string | null; matchNames?: string | null; active?: boolean; covers?: string; atolls?: string[] };
const COVERS = [
  { v: "ATOLLS", label: "Whole atolls", desc: "Every workplace in the atolls you tick." },
  { v: "WORKPLACES", label: "Named workplaces", desc: "Only the hospitals/offices you list (e.g. in the Malé region)." },
  { v: "DEFAULT", label: "Default union", desc: "Everyone whose workplace isn't covered by another union." },
];
export function AffiliateForm({ a }: { a?: Aff }) {
  const [state, action] = useActionState<AState, FormData>(saveAffiliate, {});
  const [covers, setCovers] = useState(a?.covers ?? "WORKPLACES");
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><Result state={state} /></div>
      {a?.id && <input type="hidden" name="id" value={a.id} />}
      <Field label="Union name" required><Input name="name" defaultValue={a?.name} required placeholder="e.g. IGMH Staff Union" /></Field>
      <Field label="Short name" required><Input name="shortName" defaultValue={a?.shortName} required placeholder="e.g. IGMH-SU" /></Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium">Covers</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {COVERS.map((c) => (
            <label key={c.v} className={`cursor-pointer rounded-xl border p-3 text-sm ${covers === c.v ? "border-brand-600 bg-brand-50" : "border-line hover:bg-sand-50"}`}>
              <span className="flex items-center gap-2 font-semibold"><input type="radio" name="covers" value={c.v} checked={covers === c.v} onChange={() => setCovers(c.v)} className="accent-brand-700" /> {c.label}</span>
              <span className="mt-1 block text-xs text-muted">{c.desc}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {covers === "ATOLLS" && (
        <fieldset className="sm:col-span-2 rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-medium">Atolls covered</legend>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {ATOLLS.filter((x) => x !== "Malé City").map((x) => <label key={x} className="flex items-center gap-2 text-sm"><input type="checkbox" name="atolls" value={x} defaultChecked={a?.atolls?.includes(x)} className="accent-brand-700" /> {x}</label>)}
          </div>
          <p className="mt-2 text-xs text-muted">The Malé region is covered by named workplaces, so it isn&apos;t listed here.</p>
        </fieldset>
      )}
      {covers !== "DEFAULT" && <>
        <Field label={covers === "ATOLLS" ? "Workplaces (shown publicly, optional)" : "Workplaces (shown publicly)"} hint={covers === "ATOLLS" ? "Hospitals in these atolls to list on the About page, separated by commas." : "The hospitals/offices this union covers, separated by commas."} className="sm:col-span-2"><Input name="workplace" defaultValue={a?.workplace ?? ""} required={covers === "WORKPLACES"} placeholder="e.g. IGMH, Dharumavantha Hospital" /></Field>
        <Field label="Other spellings & abbreviations (matching only — not shown)" hint="Extra names people might type on the membership form, separated by commas." className="sm:col-span-2"><Input name="matchNames" defaultValue={a?.matchNames ?? ""} placeholder="e.g. Indira Gandhi Memorial Hospital, Dharumavanthaa" /></Field>
      </>}
      <div className="flex items-end pb-2"><Checkbox name="active" defaultChecked={a?.active ?? true} label="Active (used to place new applicants)" /></div>
      <Field label="Name (ދިވެހި)"><Input name="nameDv" defaultValue={a?.nameDv ?? ""} dir="rtl" className="dv-text" /></Field>
      <Field label="Members"><Input name="memberCount" type="number" defaultValue={a?.memberCount ?? 0} /></Field>
      <Field label="Description" className="sm:col-span-2"><Input name="description" defaultValue={a?.description ?? ""} /></Field>
      <Field label="Website"><Input name="website" defaultValue={a?.website ?? ""} /></Field>
      <div className="flex items-end"><SubmitButton size="sm">{a?.id ? "Save" : "Add workplace union"}</SubmitButton></div>
    </form>
  );
}

export function DuesCollectionForm({ on, startDate }: { on: boolean; startDate: string }) {
  const [state, action] = useActionState<AState, FormData>(startDuesCollection, {});
  return (
    <div className="space-y-3">
      <Result state={state} />
      <form action={action} className="flex flex-wrap items-end gap-3">
        <Field label="Dues collection starts on" required><Input type="date" name="startDate" defaultValue={startDate} required className="h-10 py-2" /></Field>
        <div className="pb-2"><Checkbox name="reminders" defaultChecked label="Send SMS reminders on the 3rd of each month" /></div>
        <SubmitButton confirm={on ? "Change the date dues collection starts for all members?" : "Start collecting dues from ALL members from this date? Members who don't pay stay 'Not active'."}>
          {on ? "Update start date" : "Start dues collection for all members"}
        </SubmitButton>
      </form>
      {on && (
        <form action={stopDuesCollection}>
          <SubmitButton size="sm" variant="outline" confirm="Stop dues collection? Nobody will be counted as overdue and no reminders will be sent until you start it again.">Stop dues collection</SubmitButton>
        </form>
      )}
    </div>
  );
}

export function StaffForm() {
  const [state, action] = useActionState<AState, FormData>(createStaff, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-5">
      <div className="sm:col-span-5"><Result state={state} /></div>
      <Field label="Name"><Input name="name" required /></Field>
      <Field label="Title / position" hint="Optional, e.g. President"><Input name="title" placeholder="e.g. General Secretary" /></Field>
      <Field label="Email"><Input name="email" type="email" required /></Field>
      <Field label="Role"><Select name="role" defaultValue="AUTHOR">{ROLES.filter((r) => r !== "MEMBER").map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select></Field>
      <div className="flex items-end"><SubmitButton>Create account</SubmitButton></div>
    </form>
  );
}

export function SettingsForm({ s, env }: { s: Settings; env: { bml: boolean; bmlMode: string; dhiraagu: boolean; msgowl: boolean; cron: boolean } }) {
  const [state, action] = useActionState<AState, FormData>(saveSettings, {});
  const F = ({ k, label, hint }: { k: keyof Settings; label: string; hint?: string }) => <Field label={label} hint={hint}><Input name={k} defaultValue={s[k]} dir="auto" /></Field>;
  return (
    <form action={action} className="space-y-8">
      <Result state={state} />
      <section className="space-y-3">
        <h2 className="font-bold">Languages</h2>
        <Checkbox name="dhivehiEnabled" defaultChecked={s.dhivehiEnabled !== "false"} label="Offer the Dhivehi (ދިވެހި) version of the website" />
        <Checkbox name="singleLanguageBoth" defaultChecked={s.singleLanguageBoth !== "false"} label="Show articles written in only one language on both the English and Dhivehi versions (in the language they were written in)" />
        <p className="text-xs text-muted">When switched off, the language toggle is hidden and everyone sees the English site. Dhivehi text already written in articles is kept and comes back if you switch it on again.</p>
      </section>
      <section className="space-y-3">
        <h2 className="font-bold">Newsroom</h2>
        <Checkbox name="showPressReleases" defaultChecked={s.showPressReleases === "true"} label="Show the “Press release” section to the public and members" />
        <p className="text-xs text-muted">When off, the Press release tab and its articles are hidden on the website and in the member portal. Editors can still file articles under it.</p>
      </section>
      <section className="space-y-4">
        <h2 className="font-bold">Alert banner</h2>
        <Checkbox name="alertEnabled" defaultChecked={s.alertEnabled === "true"} label="Show the alert banner across the top of the public site" />
        <div className="grid gap-4 sm:grid-cols-2"><F k="alertText" label="Banner text" /><F k="alertLink" label="Banner link" hint="e.g. /campaigns/fair-overtime-pay" /><F k="alertTextDv" label="Banner text in Dhivehi (optional)" hint="Shown when visitors switch to ދިވެހި. Leave blank to show the English text." /></div>
      </section>
      <section className="space-y-4">
        <h2 className="font-bold">Organisation</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <F k="siteName" label="Full name" /><F k="shortName" label="Short name" />
          <F k="nameDv" label="Name in Dhivehi" /><F k="registrationNo" label="Registration number" />
          <F k="tagline" label="Tagline" /><F k="monthlyDues" label="Monthly dues (MVR)" /><F k="registrationFee" label="Registration fee (MVR)" />
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="font-bold">Contact & social</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <F k="hotline" label="Help line" /><F k="whatsapp" label="WhatsApp / Viber" />
          <F k="email" label="Email" /><F k="address" label="Address" />
          <F k="facebook" label="Facebook URL" /><F k="instagram" label="Instagram URL" /><F k="x" label="X URL" />
        </div>
      </section>
      <section className="space-y-4 rounded-2xl border border-line p-5">
        <h2 className="font-bold">Dues by bank transfer</h2>
        <p className="text-sm text-muted">Shown to members on Dues &amp; payments, with a button to copy the account number. Members then upload their transfer slip for approval.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <F k="bankName" label="Bank" /><F k="bankAccountName" label="Account name" hint="e.g. Maldives Health Professionals Union" />
          <F k="bankAccountNumber" label="Account number (MVR)" hint="e.g. 7730000000001" />
          <F k="bankDetails" label="Extra instructions (optional)" hint="e.g. Use your membership number as the transfer remark." />
        </div>
      </section>
      <section id="integrations" className="scroll-mt-24 space-y-4 rounded-2xl border border-line p-5">
        <h2 className="font-bold">Online dues payments</h2>
        <Checkbox name="paymentsEnabled" defaultChecked={s.paymentsEnabled === "true"} label="Let members pay dues online from the member portal" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Payment provider" hint={env.bml ? `BML key found (${env.bmlMode} mode).` : "BML not configured yet — add BML_API_KEY and BML_MODE in Vercel."}>
            <Select name="paymentProvider" defaultValue={s.paymentProvider}>
              <option value="TEST">Test mode (only admins see it; no real money)</option>
              <option value="BML">Bank of Maldives — BML Connect</option>
            </Select>
          </Field>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-line p-5">
        <h2 className="font-bold">SMS</h2>
        <Checkbox name="smsEnabled" defaultChecked={s.smsEnabled === "true"} label="Allow sending SMS from the website" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="SMS provider" hint={`Message Owl: ${env.msgowl ? "key found" : "not set up — add MSGOWL_API_KEY and MSGOWL_SENDER_ID in Vercel"}. Dhiraagu: ${env.dhiraagu ? "credentials found" : "not set up"}.`}>
            <Select name="smsProvider" defaultValue={s.smsProvider}>
              <option value="TEST">Test mode (log only, nothing is sent)</option>
              <option value="MSGOWL">Message Owl</option>
              <option value="DHIRAAGU">Dhiraagu Bulk SMS</option>
            </Select>
          </Field>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-line p-5">
        <h2 className="font-bold">Automatic dues reminders</h2>
        <Checkbox name="remindersEnabled" defaultChecked={s.remindersEnabled === "true"} label="Send a dues reminder by SMS on the 3rd of every month to members who haven't paid (needs SMS switched on)" />
        {!env.cron && <p className="text-xs text-amber-700">The daily schedule needs CRON_SECRET set in Vercel. Until then you can still send reminders manually from the SMS page.</p>}
        <Field label="Monthly reminder message" hint="Placeholders: {month} {site} {payLink} {hotline}. Keep it the same for everyone (no {name}) so it goes out in one send; adding {name} or {membershipNo} sends one by one, about 45 a minute."><Textarea name="reminderMonthlyText" defaultValue={s.reminderMonthlyText} rows={3} /></Field>
      </section>

      <SubmitButton size="lg">Save settings</SubmitButton>
    </form>
  );
}
