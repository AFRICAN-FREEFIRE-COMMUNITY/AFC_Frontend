import axios from "axios";
import { env } from "@/lib/env";
import { authHeaders } from "@/lib/http";

/**
 * lib/kolJudging.ts - the KOL Awards judges' vote (AFC inbox #671, owner 11 Dec 2026).
 *
 * Garena's process decides each KOL Award winner as the numbers 40, the fans 30 and a panel of five BLIND judges 30.
 * Owner's picks: each judge RANKS ALL FIVE nominees in every award (1st is worth 5 points down to 1 for 5th: the
 * server's `points`), with a personal link and code, no AFC account. EVERY PLACE A JUDGE FILLS COUNTS, from an
 * unfinished ballot too (owner, 15 Dec 2026, #674); `complete` is progress only. Backend: AFC-B afc_polls/kol_judging.py (read its header for the shape). Design:
 * WEBSITE/tasks/kol-judges-design-2026-12-11.md.
 *
 * TWO DOORS, TWO WAYS OF KNOWING WHO IS ASKING (the creators' round's pattern, lib/kolNominations.ts)
 *   1. The judge's page (app/(user)/awards/_kol/KolJudge.tsx). No Bearer token: the code is posted once to the door,
 *      the server answers with an http-only `kol_judge` cookie on the API's own host, and every later call sends it
 *      (`credentials: "include"`). The page never sees the cookie and never stores the code.
 *   2. The Judges tab (app/(a)/a/polls/_components/KolJudgesAdmin.tsx). The site's usual Bearer session, AFC poll
 *      admins and Garena's KOL admins.
 *
 * Refusals carry a `code` the pages translate from their own namespaces (awardsKol.judge.errors,
 * adminPolls.kolJudge.errors): kol_code_wrong, kol_code_too_many, kol_code_needed, kol_code_replaced,
 * kol_round_not_found, kol_judging_not_open, kol_judging_closed, kol_judging_bad_ranks, kol_save_too_many; admin:
 * kol_admin_only, kol_bad_dates, kol_judging_nominees_incomplete, kol_judging_nominees_locked,
 * kol_judging_bad_nominees, kol_judging_award_not_found, kol_judging_bad_name, kol_bad_email, kol_bad_whatsapp,
 * kol_whatsapp_country_code, kol_bad_active, kol_judge_not_found, kol_judging_judge_off, kol_code_not_found,
 * kol_code_unreadable, kol_bad_handle, kol_handle_unavailable, kol_round_missing, kol_bad_name,
 * kol_judging_bad_judge_ids, kol_judging_missing.
 */

const BASE = `${env.NEXT_PUBLIC_BACKEND_API_URL}/polls`;

// The day the judges' vote went live: the NEW badge on the Judges tab (owner rule: a new tab wears it for 5 days).
export const KOL_JUDGES_SINCE = "2026-12-12";

export type JudgingState = "not_open" | "open" | "closed";

// photo: the creator's picture (absolute, on the API host), "" when none: the page shows their initials instead.
export type JudgingNominee = { nominee_id: number; name: string; handle: string; photo: string };

/** GET / PUT polls/kol-judging/<edition>/ballot/ and the door's answer (afc_polls/kol_judging.py ballot_payload). */
export type JudgingBallot = {
  round: { edition_title: string; state: JudgingState; opens_at: string | null; closes_at: string | null };
  me: { name: string };
  // key: creator | breakthrough | educational | streamer | voice | funniest, what the page explains the award by.
  // nominees: alphabetical, the "not ranked yet" order (the admin's order never reads as a ranking).
  awards: { question_id: number; name: string; key: string; nominees: JudgingNominee[] }[];
  // {"<question_id>": [nominee_id, ...] best first}
  ranks: Record<string, number[]>;
  // points[place - 1]: what each place is worth (5, 4, 3, 2, 1), the server's one copy (kol_judging.POINTS).
  points: number[];
  saved_at: string | null;
  complete: boolean;
  awards_done: number;
};

/** A refusal from the judging endpoints: the HTTP status plus the server's {message, code}. */
export class JudgingError extends Error {
  status: number;
  code: string;
  constructor(status: number, body: { message?: string; code?: string } | null) {
    super(body?.message || "Request failed");
    this.status = status;
    this.code = body?.code || "";
  }
}

async function judgeCall<T = JudgingBallot>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}/kol-judging/${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new JudgingError(res.status, body);
  return body as T;
}

export const kolJudgingApi = {
  // POST polls/kol-judging/<edition>/door/ {code}: the code, once; answers the ranking and sets the cookie.
  openWithCode: (edition: string, code: string) =>
    judgeCall(`${encodeURIComponent(edition)}/door/`, { method: "POST", body: JSON.stringify({ code }) }),
  // GET polls/kol-judging/<edition>/ballot/: the ranking behind the cookie (401 kol_code_needed without one).
  getBallot: (edition: string) => judgeCall(`${encodeURIComponent(edition)}/ballot/`),
  // PUT polls/kol-judging/<edition>/ballot/ {ranks, device_key?}: the whole sheet, every award.
  saveRanks: (edition: string, ranks: Record<string, number[]>, deviceKey?: string) =>
    judgeCall(`${encodeURIComponent(edition)}/ballot/`, {
      method: "PUT",
      body: JSON.stringify({ ranks, ...(deviceKey ? { device_key: deviceKey } : {}) }),
    }),
  // POST polls/kol-judging/<edition>/signout/: forget the cookie ("Not you? Use another code").
  signOut: (edition: string) =>
    fetch(`${BASE}/kol-judging/${encodeURIComponent(edition)}/signout/`, { method: "POST", credentials: "include" }),
};

// ── admin (AFC poll admins and KOL admins, Bearer session) ───────────────────────────────────────────────────────

export type JudgingResultRow = Omit<JudgingNominee, "photo"> & {
  creator_id: number;
  points: number;
  firsts: number;
  average_place: number | null;
  // points / (5 x the award's `judges`) x panel_share; 0 when no judge ranked in it yet.
  panel_score: number;
  // by points only: equal points share a place (ties are shown as ties).
  place: number;
};

// judges: how many judges placed somebody in THIS award, what its scores are worked out over.
export type JudgingResult = { question_id: number; name: string; key: string; judges: number; nominees: JudgingResultRow[] };

export type JudgingAdminJudge = {
  judge_id: number;
  name: string;
  email: string;
  whatsapp: string;
  active: boolean;
  code_id: number | null;
  last_used_at: string | null;
  awards_done: number;
  // their picks count: active, and at least one nominee placed
  counts: boolean;
  // that judge's ranking, {"<question_id>": [nominee_id, ...] best first} (admins only, for Garena's file)
  ranks: Record<string, number[]>;
  last_email: { status: "queued" | "sent" | "failed"; at: string; error: string; to: string } | null;
};

/** GET / POST polls/admin/kol-judging/<edition>/ (afc_polls/kol_judging.py _admin_payload). */
export type JudgingAdmin = {
  edition: { slug: string; title: string; hidden: boolean };
  round: { state: JudgingState; opens_at: string | null; closes_at: string | null; failed_attempts: number } | null;
  // nominees in the admin's order (what the picker shows); creator_id for the creators' rename
  awards: { question_id: number; name: string; key: string; nominees: (JudgingNominee & { creator_id: number })[] }[];
  judges: JudgingAdminJudge[];
  results: JudgingResult[];
  counted: number;
  points: number[];
  panel_share: number;
};

export type JudgeCodeCopy = { code: string; link: string; message: string };

const admin = (edition: string, rest = "") => `${BASE}/admin/kol-judging/${encodeURIComponent(edition)}/${rest}`;

export const kolJudgingAdminApi = {
  // GET polls/admin/kol-judging/<edition>/
  get: async (edition: string) => (await axios.get<JudgingAdmin>(admin(edition), { headers: authHeaders() })).data,
  // POST polls/admin/kol-judging/<edition>/ {opens_at?, closes_at?}: set judging up (idempotent) and the dates given.
  setUp: async (edition: string, body: { opens_at?: string | null; closes_at?: string | null }) =>
    (await axios.post<JudgingAdmin>(admin(edition), body, { headers: authHeaders() })).data,
  // PUT polls/admin/kol-judging/<edition>/nominees/<question_id>/ {creator_ids}: one award's nominees, in order.
  setNominees: async (edition: string, questionId: number, creatorIds: number[]) =>
    (await axios.put<JudgingAdmin>(admin(edition, `nominees/${questionId}/`), { creator_ids: creatorIds }, {
      headers: authHeaders(),
    })).data,
  // POST polls/admin/kol-judging/<edition>/candidates/ {handle, name?}: a nominee who is not yet a creator of the
  // round, made through the creators' round's own write-in (or the creator this handle already is).
  addCandidate: async (edition: string, handle: string, name?: string) =>
    (await axios.post<{ creator_id: number; name: string; handle: string; created: boolean }>(
      admin(edition, "candidates/"),
      { handle, ...(name?.trim() ? { name: name.trim() } : {}) },
      { headers: authHeaders() },
    )).data,
  // POST polls/admin/kol-judging/<edition>/judges/ {name, email?, whatsapp?}
  addJudge: async (edition: string, body: { name: string; email?: string; whatsapp?: string }) =>
    (await axios.post<JudgingAdmin>(admin(edition, "judges/"), body, { headers: authHeaders() })).data,
  // PATCH polls/admin/kol-judging/<edition>/judges/<id>/ {name?, email?, whatsapp?, active?}; off revokes the code.
  updateJudge: async (
    edition: string,
    judgeId: number,
    body: { name?: string; email?: string; whatsapp?: string; active?: boolean },
  ) => (await axios.patch<JudgingAdmin>(admin(edition, `judges/${judgeId}/`), body, { headers: authHeaders() })).data,
  // POST .../judges/<id>/code/: a NEW code (the old one stops; the ranking stays), with its link and message.
  newCode: async (edition: string, judgeId: number) =>
    (await axios.post<JudgeCodeCopy>(admin(edition, `judges/${judgeId}/code/`), {}, { headers: authHeaders() })).data,
  // GET .../judges/<id>/code/: the live code read back to copy.
  readCode: async (edition: string, judgeId: number) =>
    (await axios.get<JudgeCodeCopy>(admin(edition, `judges/${judgeId}/code/`), { headers: authHeaders() })).data,
  // POST polls/admin/kol-judging/<edition>/emails/ {judge_ids}: email their invitations. Answers at once; each row's
  // last_email says how it went.
  sendEmails: async (edition: string, judgeIds: number[]) =>
    (await axios.post<{ queued: number; no_email: number; not_active: number; already_sending: number }>(
      admin(edition, "emails/"),
      { judge_ids: judgeIds },
      { headers: authHeaders() },
    )).data,
  // GET polls/admin/kol-judging/<edition>/results.csv: the points and every ranking (Garena's sign-off file).
  resultsCsv: async (edition: string) =>
    (await axios.get<Blob>(admin(edition, "results.csv"), { headers: authHeaders(), responseType: "blob" })).data,
};
