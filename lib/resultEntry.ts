// lib/resultEntry.ts
// ─────────────────────────────────────────────────────────────────────────────
// The rules behind manual result entry, with no React in them.
//
// WHY THIS EXISTS (owner brief 2026-08-27)
//   Entering results by hand is too much work, "most especially for those using their phone",
//   because per-player entry is required and "teams swap players between maps". The rebuild that
//   answers that is a UI rebuild: the same numbers must end up in the same tables afterwards.
//
//   The only way to PROVE that with no component test framework in this repo is to make the data
//   flow testable without rendering anything. So both ends of it live here:
//
//       API response  ->  buildEntryTeams  ->  [ what the boxes show ]  ->  buildTeamPayload  ->  body
//
//   ManualMatchResultStep decides WHEN to seed and what the screen looks like. It does not decide
//   WHAT to seed or what to post. Those are these functions, and they are replayed in
//   lib/resultEntry.test.ts against lib/__fixtures__/manual-entry-golden.json, a real 14-team map
//   captured from the component BEFORE this rebuild began.
//
// THE SHAPES THIS TALKS TO, AND THEIR TRAPS
//   `savedStats` is `match.stats` from the leaderboard API. Two things about it are easy to get
//   wrong and both were confirmed in that capture rather than assumed:
//
//     • a player row carries `player_id` on some paths and `user_id` on others;
//     • a player row carries NO `played` key at all. PRESENCE in `players` is the record that the
//       member played. Filtering on a `played` flag would seed every lineup empty.
//
//   A team row likewise has no `played` key when the API built it, so absent means played, which
//   is what the component has always done (`stat?.played ?? true`).
//
// USED BY
//   • app/(a)/a/leaderboards/_components/ManualMatchResultStep.tsx  - the screen being rebuilt
//   • app/(a)/a/leaderboards/_components/_result-entry/*            - its per-team pieces
//
// RELATED
//   • lib/scoreInput.ts - absent-vs-zero for a single box (owner bug 2026-08-06). Every count
//     field here goes through its scoreOrZero, and placement deliberately does not.
// ─────────────────────────────────────────────────────────────────────────────
import { scoreOrZero, type ScoreValue } from "./scoreInput.ts";

/** One roster member's row on one map. `kills: null` means the box is empty, which is NOT 0. */
export type EntryPlayer = {
  user_id: number;
  username: string;
  kills: ScoreValue;
  played: boolean;
};

/** One team's whole entry for one map. */
export type EntryTeam = {
  tournament_team_id: number;
  team_name: string;
  team_logo: string | null;
  placement: ScoreValue;
  played: boolean;
  players: EntryPlayer[];
  /**
   * The team's kills as ONE number, used only on an OPEN-ROSTER event (owner 2026-09-11: "admins
   * will be able to input the results of teams without having to input the result of players").
   * Seeded from the saved team row's kills, posted by buildTeamPayload in teamOnly mode, ignored
   * otherwise. null means the box is empty, the same convention as every other ScoreValue here.
   */
  kills?: ScoreValue;
};

/**
 * Which roster members start the map selected.
 *
 * Precedence, most specific first. Rule 1 is the one that matters: the carry-forward is a DEFAULT
 * for an empty map, never a correction applied to a map somebody has already filled in.
 *
 *   1. this map's own saved lineup, if the map has been entered before
 *   2. the same team's lineup in the PREVIOUS map of this stage
 *   3. the registered roster, first `maxPlayed`
 *
 * Rule 3 is a deliberate CHANGE, not today's behaviour: today a member is ticked only if they have
 * a saved row for this map, so a fresh map opens with nobody selected and the organizer ticks four
 * by hand on every single map. That is most of the reported pain.
 *
 * `savedPlayedIds: []` is a real answer ("entered, nobody played") and must not fall through to
 * rule 2. The question is whether the value is present, never whether it contains anything.
 */
export function resolveLineup(args: {
  savedPlayedIds: number[] | null;
  previousPlayedIds: number[] | null;
  rosterIds: number[];
  maxPlayed: number;
}): number[] {
  const { savedPlayedIds, previousPlayedIds, rosterIds, maxPlayed } = args;
  const onRoster = (ids: number[]) => ids.filter((id) => rosterIds.includes(id));

  // Presence, not truthiness. `[]` is entered-and-empty; `null` is never-entered.
  if (savedPlayedIds !== null) return onRoster(savedPlayedIds).slice(0, maxPlayed);

  // A player can leave the event roster between maps, so a carried lineup is filtered before use:
  // posting a user_id the team no longer has would be rejected by the backend.
  if (previousPlayedIds !== null) return onRoster(previousPlayedIds).slice(0, maxPlayed);

  return rosterIds.slice(0, maxPlayed);
}

/**
 * A stored finishing position, as a value the picker can hold.
 *
 * `0` becomes null. Written as an explicit comparison rather than `|| null`, because gating a
 * number on truthiness is how the zero bugs in this codebase have always started. The point here
 * is that 0 is not a POSSIBLE placement, not that it is falsy.
 */
function normalisePlacement(stored: unknown): ScoreValue {
  if (stored === null || stored === undefined) return null;
  const n = Number(stored);
  if (Number.isNaN(n)) return null;
  return n === 0 ? null : n;
}

/** A saved player row's id, whichever key this particular path used. */
function savedPlayerId(row: any): number | null {
  const id = row?.player_id ?? row?.user_id;
  return id == null ? null : id;
}

/** The ids a saved team row records as having played. Presence in `players` IS the record. */
function playedIdsOf(row: any): number[] {
  return ((row?.players ?? []) as any[])
    .map(savedPlayerId)
    .filter((id): id is number => id !== null);
}

/**
 * Seed one map's editable state from the roster, this map's saved stats, and the previous map.
 *
 * The INPUT end of the pipeline, extracted for the same reason as buildTeamPayload: with both ends
 * pure, the golden captured from the old screen can be replayed as a test instead of compared by
 * eye.
 *
 * `savedStats` and `previousStats` are the leaderboard API's `match.stats` shape: one row per team
 * carrying `tournament_team_id`, `placement`, and a `players` array. `null` means this map has
 * never been entered, which is a different thing from an empty array.
 */
export function buildEntryTeams(args: {
  teams: Array<{
    tournament_team_id: number;
    team_name: string;
    team_logo: string | null;
    members: Array<{ player_id: number; username: string }>;
  }>;
  savedStats: any[] | null;
  previousStats: any[] | null;
  maxPlayed: number;
}): EntryTeam[] {
  const { teams, savedStats, previousStats, maxPlayed } = args;

  const index = (rows: any[] | null) => {
    const m = new Map<number, any>();
    for (const r of rows ?? []) {
      if (r?.tournament_team_id != null) m.set(r.tournament_team_id, r);
    }
    return m;
  };
  const saved = index(savedStats);
  const previous = index(previousStats);

  return teams.map((team) => {
    const savedRow = saved.get(team.tournament_team_id) ?? null;
    const previousRow = previous.get(team.tournament_team_id) ?? null;

    const rosterIds = team.members.map((m) => m.player_id);
    const lineup = resolveLineup({
      savedPlayedIds: savedRow ? playedIdsOf(savedRow) : null,
      previousPlayedIds: previousRow ? playedIdsOf(previousRow) : null,
      rosterIds,
      maxPlayed,
    });

    const savedKills = new Map<number, ScoreValue>();
    for (const row of (savedRow?.players ?? []) as any[]) {
      const id = savedPlayerId(row);
      if (id !== null) savedKills.set(id, row.kills ?? null);
    }

    return {
      tournament_team_id: team.tournament_team_id,
      team_name: team.team_name,
      team_logo: team.team_logo ?? null,
      // A placement nobody has entered stays null so the backend refuses the save, rather than
      // being collapsed to 0 and scoring a played team zero points (owner bug 2026-08-06).
      //
      // A STORED 0 is read back as null, and that is a semantic call rather than a truthiness
      // one: there is no 0th place, so 0 can only mean the box was empty when it was saved. The
      // backend's own duplicate-placement message says the same thing.
      //
      // Reproduced on a real map 2026-08-27: save a map with two teams marked as not playing,
      // and the API stores placement 0 for both. Reopen it and every seeded 0 posts back as 0, so
      // validate_placements refuses the save for "two or more teams at the same finishing
      // position (0)" and the map can never be saved again. The pre-rebuild component seeded
      // `stat?.placement ?? null`, which reads a stored 0 as 0 in exactly the same way, so this
      // is an old bug being closed here rather than a new one being avoided.
      placement: normalisePlacement(savedRow?.placement),
      // The API's team row usually carries no `played` key, and absent means played.
      played: savedRow ? (savedRow.played ?? true) : true,
      // Team-level kills for the open-roster (team-only) form; the stored team row's kills is the
      // sum the backend keeps whichever way the map was entered, so it seeds cleanly either way.
      kills: savedRow && savedRow.kills != null ? Number(savedRow.kills) : null,
      players: team.members.map((m) => ({
        user_id: m.player_id,
        username: m.username,
        kills: savedKills.has(m.player_id) ? (savedKills.get(m.player_id) as ScoreValue) : null,
        played: lineup.includes(m.player_id),
      })),
    };
  });
}

/**
 * The saved stats of the map BEFORE this one in the same group, or null if this is the first.
 *
 * The lineup carry-forward is only as good as its idea of "previous". Two ways of getting that
 * wrong, both avoided here deliberately:
 *
 *   - by ARRAY POSITION. The matches array arrives ordered by match_number today, but that is an
 *     ordering the API chooses and could change; a reorder would silently carry the wrong map's
 *     lineup, which is precisely the kind of wrong answer nobody would notice.
 *   - by "the last one that has stats". A middle map entered before an earlier one would then
 *     become everybody's previous map.
 *
 * So: the highest match_number strictly below this match's own. A map with no earlier sibling
 * returns null, and resolveLineup then falls back to the roster, which is correct for map 1.
 *
 * `matches` is the group's matches array from the leaderboard API: `{ match_id, match_number,
 * stats }`. Returns the `stats` array itself, which is what buildEntryTeams takes.
 */
export function previousMatchStats(matches: any[], matchId: number): any[] | null {
  const list = matches ?? [];
  const current = list.find((m) => m?.match_id === matchId);
  if (!current || current.match_number == null) return null;

  let best: any = null;
  for (const m of list) {
    if (m?.match_number == null || m.match_number >= current.match_number) continue;
    if (best === null || m.match_number > best.match_number) best = m;
  }
  // A previous map that exists but was never entered has no stats. Returning null rather than []
  // matters: [] would mean "entered, nobody played" and would pin every lineup empty.
  if (!best) return null;
  return Array.isArray(best.stats) && best.stats.length > 0 ? best.stats : null;
}

/**
 * The `results` array for enter-team-match-result-manual / edit-match-result.
 *
 * The OUTPUT end. This body is unchanged by the rebuild apart from damage and assists, which were
 * dropped in Task 2, and the golden replay in the test file asserts exactly that.
 *
 * Two rules, both of them scars:
 *   • placement goes out RAW, so a blank one reaches the backend as null and its guard rejects the
 *     save. Collapsing it to 0 stored a played team at zero placement points (bug 2026-08-06).
 *   • only players who played are sent. Omitting the bench keeps a squad within the backend's cap
 *     of 4 and stops substitutes re-appearing as played on the next load, since the API carries no
 *     per-player played flag (bug 2026-06-15).
 */
export function buildTeamPayload(
  teams: EntryTeam[],
  opts: { teamOnly?: boolean } = {},
): Array<{
  tournament_team_id: number;
  placement: ScoreValue;
  played: boolean;
  players: Array<{ user_id: number; kills: number; played: true }>;
  kills?: number;
}> {
  // TEAM-ONLY mode (open-roster events, owner 2026-09-11): one kills number per team and NO
  // player list. The backend (result_writes.write_team_result_row) reads the team-level kills
  // only when no player entry is posted, so an empty players array is what makes it count.
  if (opts.teamOnly) {
    return teams.map((t) => ({
      tournament_team_id: t.tournament_team_id,
      placement: t.placement,
      played: t.played,
      players: [],
      kills: scoreOrZero(t.kills ?? null),
    }));
  }
  return teams.map((t) => ({
    tournament_team_id: t.tournament_team_id,
    placement: t.placement,
    played: t.played,
    players: t.players
      .filter((p) => p.played)
      .map((p) => ({
        user_id: p.user_id,
        // A blank kills box legitimately means none.
        kills: scoreOrZero(p.kills),
        played: true as const,
      })),
  }));
}

// ── EDITING A SAVED MAP: the one body for POST /events/edit-match-result/ (inbox #684) ─────────
// Three screens built this body by hand and had drifted apart: GroupResultsEditor sent the players
// who sat out, the admin edit page's "save adjustments" path sent `player_id` (the server reads
// `user_id`, so its player rows lost their names) and no bonus or penalty at all (so an adjustment
// wiped them). The admin editor's own save was the correct one, and is what this reproduces. Used by:
//   - app/(a)/a/leaderboards/_components/GroupResultsEditor.tsx (organizer whole-group editor)
//   - app/(a)/a/leaderboards/[id]/edit/page.tsx (admin "Save this map" and "save adjustments")
// teamOnly (the map's `team_results_only` from get-event-details, decided by the server's
// team_only.py): one kills number per team and no player list, the shape write_team_result_row
// stores as a typed team total.

export type EditTeamRow = {
  id: number;
  placement: ScoreValue;
  played: boolean;
  kills: ScoreValue;
  bonus_points: ScoreValue;
  penalty_points: ScoreValue;
};

export type EditPlayerRow = {
  player_id: number;
  kills: ScoreValue;
  damage: ScoreValue;
  assists: ScoreValue;
  played: boolean;
};

export type EditPlayerGroup = { teamId: number; players: EditPlayerRow[] };

export function buildEditTeamResults(
  rows: EditTeamRow[],
  groups: EditPlayerGroup[],
  opts: { teamOnly: boolean },
): Array<{
  tournament_team_id: number;
  placement: ScoreValue;
  played: boolean;
  bonus_points: number;
  penalty_points: number;
  players: Array<{ user_id: number; kills: number; damage: number; assists: number; played: true }>;
  kills?: number;
}> {
  return rows.map((r) => {
    const base = {
      tournament_team_id: r.id,
      // RAW: a blank placement reaches the server as null and its guard refuses the save, rather
      // than a played team being stored at zero placement points (bug 2026-08-06).
      placement: r.placement,
      played: r.played,
      bonus_points: scoreOrZero(r.bonus_points),
      penalty_points: scoreOrZero(r.penalty_points),
    };
    if (opts.teamOnly) {
      return { ...base, players: [], kills: scoreOrZero(r.kills) };
    }
    const group = groups.find((g) => g.teamId === r.id);
    return {
      ...base,
      // Only who played: a substitute sent as not-played came back looking played on the next load,
      // because the details API carries no per-player played flag (bug fix 2026-06-15).
      players: (group?.players ?? [])
        .filter((p) => p.played)
        .map((p) => ({
          user_id: p.player_id,
          kills: scoreOrZero(p.kills),
          damage: scoreOrZero(p.damage),
          assists: scoreOrZero(p.assists),
          played: true as const,
        })),
    };
  });
}

/**
 * Whether one map takes team totals, read from the get-event-details response the entry step already
 * loads. The server resolves it (team_only.py: the map's own switch, else the event switch, else an
 * open-roster event) and puts it on every match as `team_results_only` and
 * `team_results_only_source`; the screen never works the rule out itself. A server older than those
 * keys leaves them out, and then the open-roster rule this screen used before is the answer.
 */
export function matchTeamOnly(
  details: any,
  matchId: number,
): { teamOnly: boolean; source: string | null } {
  const m = findMatchIn(details, matchId);
  if (m && typeof m.team_results_only === "boolean") {
    return { teamOnly: m.team_results_only, source: m.team_results_only_source ?? null };
  }
  const open = Boolean(details?.open_roster);
  return { teamOnly: open, source: open ? "open_roster" : null };
}

/**
 * True when any of these maps is scored from team results only (the server's resolved
 * `team_results_only`). Such maps add no player rows, so the player standings and kill leaders of
 * the group carry a note saying so (organizer and admin leaderboard pages, inbox #684).
 */
export function someMapsTeamOnly(matches: Array<{ team_results_only?: boolean }> | undefined): boolean {
  return (matches ?? []).some((m) => m?.team_results_only === true);
}

/** One map from loaded event details (stages, then groups, then matches), or null. */
export function findMatchIn(details: any, matchId: number): any | null {
  for (const stage of details?.stages ?? []) {
    for (const group of stage?.groups ?? []) {
      for (const m of group?.matches ?? []) {
        if (m?.match_id === matchId) return m;
      }
    }
  }
  return null;
}

/**
 * Which note the grid shows under a team-only map, from the match payload's
 * `team_results_only_source` (team_only.py on the server). Open-roster events keep their own wording.
 */
export function teamOnlyNoteKey(
  source: string | null | undefined,
): "labels.openRosterNote" | "labels.teamOnlyNote" | null {
  if (source === "open_roster") return "labels.openRosterNote";
  if (source === "map" || source === "event") return "labels.teamOnlyNote";
  return null;
}

/**
 * Which of the map switch's three buttons is pressed, from the match payload's
 * `team_results_only_own` (the map's switch as stored; team_only.match_fields on the server).
 * Unset means the map follows the event. Used by MapTeamOnlySwitch.
 */
export function mapModeOf(match: { team_results_only_own?: boolean | null }): "follow" | "on" | "off" {
  if (match?.team_results_only_own === true) return "on";
  if (match?.team_results_only_own === false) return "off";
  return "follow";
}

/**
 * A group with the map switch's answers laid over its maps (`modes`: match_id -> the fields
 * POST /events/set-match-team-only/ answered). The leaderboard pages keep those answers in their own
 * state instead of writing them into the loaded event, because their grid re-seeds every map from
 * the loaded event whenever it changes, which would drop unsaved edits on the other maps. Readers
 * (the grid, the save builders) take the group through this. Returns `group` itself when no answer
 * applies, so nothing re-renders for nothing.
 */
export function withMapModes<G extends { matches?: any[] } | null | undefined>(
  group: G,
  modes: Record<number, Record<string, unknown>>,
): G {
  if (!group?.matches || !group.matches.some((m: any) => modes[m?.match_id])) return group;
  return {
    ...group,
    matches: group.matches.map((m: any) => (modes[m?.match_id] ? { ...m, ...modes[m.match_id] } : m)),
  } as G;
}

/**
 * True when some team on this saved map has player rows. Switching such a map to team results only
 * and saving it keeps each team's total kills and removes those player rows, so the map switch
 * warns first (design 5.2).
 */
export function hasSavedPlayerResults(match: { stats?: Array<{ players?: unknown[] }> } | undefined): boolean {
  return (match?.stats ?? []).some((s) => (s?.players ?? []).length > 0);
}

/**
 * Finishing positions already used by OTHER teams on this map.
 *
 * The backend refuses duplicates (validate_placements), but only at SAVE, after all twelve teams
 * have been entered. Showing it at entry turns a rejected save into a number that cannot be picked
 * in the first place. A team never counts its own placement, or it could not keep it.
 */
export function takenPlacements(teams: EntryTeam[], exceptTeamId: number): number[] {
  return teams
    .filter((t) => t.tournament_team_id !== exceptTeamId && t.played && t.placement !== null)
    .map((t) => t.placement as number);
}

/**
 * Whether the progress rail should mark this team done.
 *
 * A team that did not play counts as done: it has been dealt with, and the save does not want a
 * placement from it. Anything else needs a finishing position, which is the same thing the submit
 * guard checks, so the rail cannot disagree with the error message.
 */
export function teamIsComplete(team: EntryTeam): boolean {
  if (!team.played) return true;
  return team.placement !== null;
}
