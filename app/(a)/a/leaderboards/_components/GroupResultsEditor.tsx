"use client";

// ── GroupResultsEditor ────────────────────────────────────────────────────────
// Self-contained "edit a whole stage GROUP at once" editor: map tabs across the
// group's maps + a per-map editable results table, with "Save this map" AND
// "Save all maps". It mirrors the AFC admin leaderboard editor's Match Results tab
// (app/(a)/a/leaderboards/[id]/edit/page.tsx) but is packaged as one component so the
// ORGANIZER leaderboard page (which is built on per-map step components, with no
// whole-group state of its own) gets the same whole-group capability without
// duplicating the editor.
//
// Saving reuses the EXISTING per-map endpoints (no new backend):
//   solo  -> POST /events/edit-solo-match-result/  { match_id, rows[] }
//   team  -> POST /events/edit-match-result/        { match_id, results[] with players[] }
// "Save all maps" fans these out across every map via Promise.allSettled and reports
// an "X of Y saved" summary (same idiom as the admin editor's scoring fan-out). Org
// members with can_upload_results are already authorized on these endpoints.
//
// Props:
//   participantType - "solo" | "duo" | "squad" (anything non-solo is treated as team).
//   group           - { group_id, group_name, matches:[{ match_id, match_number,
//                       match_map, stats:[RawStat] }] }.
//   apiBase, token  - backend base URL + Bearer token (AuthContext).
//   onSaved         - called after a save so the parent refetches the leaderboard.
//   onClose         - optional: render a "Back" button that calls this.

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { GroupBulkUploadPanel } from "./GroupBulkUploadPanel";
// "Team results only for this map" (inbox #684), under the map tabs.
import { MapTeamOnlySwitch, type MapTeamOnlyFields } from "./MapTeamOnlySwitch";
// Team results from a spreadsheet (inbox #684), beside the screenshot bulk upload.
import { TeamSheetUploadDialog } from "./TeamSheetUploadDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  IconDeviceFloppy,
  IconLoader2,
  IconChevronDown,
  IconChevronRight,
  IconArrowLeft,
} from "@tabler/icons-react";
// Team country flag beside team names in the placement editor + per-team player groups (owner
// 2026-07-03). team_country rides on each stat row (get_all_leaderboard_details_for_event) and is
// threaded onto EditRow / TeamPlayerGroup below. Solo/blank -> CountryFlag renders nothing.
import { CountryFlag } from "@/lib/countryFlag";
// Absent-vs-zero for the manual score boxes (owner bug 2026-08-06). A blank placement must stay
// null so the backend rejects it instead of scoring 0; a blank kills box collapses to 0.
// See lib/scoreInput.ts for the full write-up.
import {
  parseScoreInput,
  rowsMissingPlacement,
  scoreInputValue,
  scoreOrZero,
  type ScoreValue,
} from "@/lib/scoreInput";
// Team-only maps (inbox #684): the one edit-match-result body every editor shares, and the note's
// wording per reason. The map's mode comes from the server (team_only.py) on each match.
import { buildEditTeamResults, teamOnlyNoteKey, withMapModes } from "@/lib/resultEntry";
import { useTranslations } from "next-intl";
import { richFromRawPlayer, richStatsLine } from "@/components/leaderboards/MatchResultsGrid";

// ── Shapes (subset of the leaderboard-details API rows) ──────────────────────
interface RawPlayer {
  player_id: number;
  username: string;
  kills: number;
  damage: number;
  assists: number;
}
interface RawStat {
  competitor_id?: number;
  tournament_team_id?: number;
  username?: string;
  team_name?: string;
  // The team's auto-derived country (team rows); drives the flag beside the name.
  team_country?: string | null;
  placement: number;
  kills: number;
  bonus_points?: number;
  penalty_points?: number;
  players?: RawPlayer[];
}
interface MapData {
  match_id: number;
  match_number: number;
  match_map: string;
  stats?: RawStat[];
  // Team-only results (inbox #684), resolved per map by the server's team_only.py.
  team_results_only?: boolean;
  team_results_only_own?: boolean | null;
  team_results_only_source?: string | null;
}
interface GroupData {
  group_id: number;
  group_name: string;
  matches?: MapData[];
}

// Numeric cells are ScoreValue (number | null): null means "this box is empty", which is a
// DIFFERENT thing from 0 and must survive to buildRequest below.
interface EditRow {
  id: number;
  name: string;
  // Team country for the flag (undefined for solo rows -> no flag).
  teamCountry?: string | null;
  placement: ScoreValue;
  kills: ScoreValue;
  bonus_points: ScoreValue;
  penalty_points: ScoreValue;
  played: boolean;
}
interface PlayerEditRow {
  player_id: number;
  username: string;
  kills: ScoreValue;
  damage: ScoreValue;
  assists: ScoreValue;
  played: boolean;
  // Read-only per-player stats the game log recorded (AFC Capture / backfill), never sent on save.
  rich?: ReturnType<typeof richFromRawPlayer>;
}
interface TeamPlayerGroup {
  teamId: number;
  teamName: string;
  // Team country for the flag beside the group's team name.
  teamCountry?: string | null;
  players: PlayerEditRow[];
}

// Same row builders the admin editor uses, kept identical so behaviour matches.
function statToEditRow(stat: RawStat): EditRow {
  return {
    id: stat.competitor_id ?? stat.tournament_team_id ?? 0,
    name: stat.username ?? stat.team_name ?? "-",
    teamCountry: stat.team_country,
    placement: stat.placement,
    kills: stat.kills,
    bonus_points: stat.bonus_points ?? 0,
    penalty_points: stat.penalty_points ?? 0,
    played: true,
  };
}
function statToTeamPlayerGroup(stat: RawStat): TeamPlayerGroup {
  return {
    teamId: stat.tournament_team_id ?? 0,
    teamName: stat.team_name ?? "-",
    teamCountry: stat.team_country,
    players: (stat.players ?? []).map((p) => ({
      player_id: p.player_id,
      username: p.username,
      kills: p.kills ?? 0,
      damage: p.damage ?? 0,
      assists: p.assists ?? 0,
      played: true,
      rich: richFromRawPlayer(p),
    })),
  };
}

export function GroupResultsEditor({
  participantType,
  group,
  apiBase,
  token,
  onSaved,
  onClose,
}: {
  participantType: string;
  group: GroupData;
  apiBase: string;
  token: string | null | undefined;
  onSaved: () => void;
  onClose?: () => void;
}) {
  const isSolo = participantType === "solo";
  // The map switch's answers (inbox #684), laid over the parent's maps so a map changes mode at once
  // without a refetch, which would also wipe unsaved edits on the other maps.
  const [mapModes, setMapModes] = useState<Record<number, MapTeamOnlyFields>>({});
  const matches = useMemo(() => withMapModes(group, mapModes).matches ?? [], [group, mapModes]);
  const t = useTranslations("resultEntry");
  // A team-only map takes ONE kills number per team and no player rows (inbox #684).
  const teamOnlyFor = (matchId: number | null) =>
    !isSolo && Boolean(matches.find((m) => m.match_id === matchId)?.team_results_only);

  // Per-map editable state, seeded once from the group's current stats.
  const [editRows, setEditRows] = useState<Record<number, EditRow[]>>(() => {
    const init: Record<number, EditRow[]> = {};
    for (const m of matches) init[m.match_id] = (m.stats ?? []).map(statToEditRow);
    return init;
  });
  const [playerGroups, setPlayerGroups] = useState<
    Record<number, TeamPlayerGroup[]>
  >(() => {
    const init: Record<number, TeamPlayerGroup[]> = {};
    for (const m of matches)
      init[m.match_id] = (m.stats ?? []).map(statToTeamPlayerGroup);
    return init;
  });

  const [activeMatchId, setActiveMatchId] = useState<number | null>(
    matches[0]?.match_id ?? null,
  );
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>({});
  const [savingMatch, setSavingMatch] = useState(false);
  const [savingAll, setSavingAll] = useState(false);

  // Re-seed the editable tables from the group's CURRENT stats. Used after a bulk
  // upload (below) replaces a map's results server-side, so the manual tables show the
  // freshly-uploaded data. We DON'T reseed on every parent refetch (that would clobber
  // in-progress manual edits to other maps) - only when pendingReseed is set, which the
  // bulk-upload onComplete turns on right before triggering the parent refetch.
  const [pendingReseed, setPendingReseed] = useState(false);
  useEffect(() => {
    if (!pendingReseed) return;
    const r: Record<number, EditRow[]> = {};
    const pg: Record<number, TeamPlayerGroup[]> = {};
    for (const m of group.matches ?? []) {
      r[m.match_id] = (m.stats ?? []).map(statToEditRow);
      pg[m.match_id] = (m.stats ?? []).map(statToTeamPlayerGroup);
    }
    setEditRows(r);
    setPlayerGroups(pg);
    setPendingReseed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  const currentRows = activeMatchId !== null ? editRows[activeMatchId] ?? [] : [];
  const currentPlayerGroups =
    activeMatchId !== null ? playerGroups[activeMatchId] ?? [] : [];
  const matchIds = matches.map((m) => m.match_id);
  const activeTeamOnly = teamOnlyFor(activeMatchId);
  const activeTeamOnlySource =
    matches.find((m) => m.match_id === activeMatchId)?.team_results_only_source ?? null;

  // ── Row mutators (match-keyed, so they work for any map) ──
  const updateRow = (
    matchId: number,
    idx: number,
    field: keyof Omit<EditRow, "id" | "name">,
    value: ScoreValue | boolean,
  ) =>
    setEditRows((prev) => {
      const rows = [...(prev[matchId] ?? [])];
      rows[idx] = { ...rows[idx], [field]: value };
      return { ...prev, [matchId]: rows };
    });

  const updatePlayerRow = (
    matchId: number,
    teamIdx: number,
    playerIdx: number,
    field: keyof Omit<PlayerEditRow, "player_id" | "username">,
    value: ScoreValue | boolean,
  ) =>
    setPlayerGroups((prev) => {
      const groups = (prev[matchId] ?? []).map((g, ti) => {
        if (ti !== teamIdx) return g;
        const players = g.players.map((p, pi) =>
          pi === playerIdx ? { ...p, [field]: value } : p,
        );
        return { ...g, players };
      });
      return { ...prev, [matchId]: groups };
    });

  const toggleTeam = (key: string) =>
    setExpandedTeams((prev) => ({ ...prev, [key]: !prev[key] }));

  // ── Build + send one map's save (identical bodies to the admin editor) ──
  const buildRequest = (matchId: number): { endpoint: string; body: any } | null => {
    const rows = editRows[matchId] ?? [];
    if (rows.length === 0) return null;
    if (isSolo) {
      return {
        endpoint: `${apiBase}/events/edit-solo-match-result/`,
        body: {
          match_id: matchId.toString(),
          rows: rows.map((r) => ({
            competitor_id: r.id,
            // RAW: an empty placement box must arrive as null so the backend rejects the save
            // instead of storing 0 placement points (owner bug 2026-08-06).
            placement: r.placement,
            kills: scoreOrZero(r.kills),
            played: r.played,
            bonus_points: scoreOrZero(r.bonus_points),
            penalty_points: scoreOrZero(r.penalty_points),
          })),
        },
      };
    }
    // The shared builder (lib/resultEntry.ts, inbox #684): the same body the admin editor sends,
    // team totals on a team-only map. It no longer sends players who sat out (the admin editor's
    // 2026-06-15 rule), which this editor used to.
    return {
      endpoint: `${apiBase}/events/edit-match-result/`,
      body: {
        match_id: matchId,
        results: buildEditTeamResults(rows, playerGroups[matchId] ?? [], {
          teamOnly: teamOnlyFor(matchId),
        }),
      },
    };
  };

  const saveMatchById = async (matchId: number): Promise<void> => {
    const req = buildRequest(matchId);
    if (!req) return;
    // Name the rows that played but have no finishing position. The backend rejects this case
    // too, but its message cannot say WHICH rows are at fault. Throwing (not returning) makes the
    // "Save all maps" fan-out count this map as failed rather than silently skip it.
    const missingPlacement = rowsMissingPlacement(editRows[matchId] ?? []);
    if (missingPlacement.length > 0) {
      throw new Error(
        `No finishing position entered for: ${missingPlacement.join(", ")}. ` +
          "Type each one's position (1 for the winner, then 2, 3, and so on), " +
          "or untick Played, then save again.",
      );
    }
    const res = await fetch(req.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(req.body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || err.detail || "Save failed");
    }
  };

  const handleSaveMatch = async () => {
    if (activeMatchId === null) return;
    setSavingMatch(true);
    try {
      await saveMatchById(activeMatchId);
      toast.success("Map results saved!");
      onSaved();
    } catch (err: any) {
      toast.error(err.message || "Failed to save map results");
    } finally {
      setSavingMatch(false);
    }
  };

  const handleSaveAll = async () => {
    const saveable = matchIds.filter((mid) => (editRows[mid] ?? []).length > 0);
    if (saveable.length === 0) {
      toast.error("No map results to save in this group yet.");
      return;
    }
    setSavingAll(true);
    try {
      const results = await Promise.allSettled(saveable.map((mid) => saveMatchById(mid)));
      const failed = results.filter((r) => r.status === "rejected").length;
      const ok = saveable.length - failed;
      if (failed > 0)
        toast.warning(`Saved ${ok} of ${saveable.length} maps. ${failed} failed.`);
      else toast.success(`Saved all ${ok} map${ok !== 1 ? "s" : ""} in this group.`);
      onSaved();
    } catch (err: any) {
      toast.error(err.message || "Failed to save the group's maps");
    } finally {
      setSavingAll(false);
    }
  };

  const mapTabLabel = (m: MapData) => m.match_map || `Match ${m.match_number}`;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <CardTitle className="text-base">
              Edit whole group: {group.group_name}
            </CardTitle>
            <CardDescription>
              Edit every map below, then save one map or all maps at once.
            </CardDescription>
          </div>
          {onClose && (
            <Button variant="ghost" size="sm" onClick={onClose}>
              <IconArrowLeft size={16} className="mr-1" /> Back
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {matches.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No maps found for this group.
          </p>
        ) : (
          <>
            {/* Upload results (whole group) - drop screenshots, assign each to a map,
                upload + OCR all at once. Lives INSIDE the whole-group editor so this
                surface does both: upload AND manual edit, all scoped to this group.
                On completion we mark a reseed so the manual tables below refresh with
                the uploaded data. */}
            <GroupBulkUploadPanel
              matches={matches.map((m) => ({
                match_id: m.match_id,
                match_number: m.match_number,
                match_map: m.match_map,
              }))}
              groupName={group.group_name}
              apiBase={apiBase}
              token={token}
              onComplete={() => {
                setPendingReseed(true);
                onSaved();
              }}
            />

            {/* Team results from a spreadsheet (inbox #684): team events only. A save reseeds the
                tables like the bulk upload, and drops this editor's own map switch answers so the
                maps the sheet just made team-only are read fresh from the parent's refetch. */}
            {!isSolo && (
              <TeamSheetUploadDialog
                groupId={group.group_id}
                groupName={group.group_name}
                apiBase={apiBase}
                token={token}
                onSaved={() => {
                  setMapModes({});
                  setPendingReseed(true);
                  onSaved();
                }}
              />
            )}

            {/* Divider into the manual editor. */}
            <div className="flex items-center gap-3 pt-1">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs font-medium text-muted-foreground uppercase">
                Or edit maps manually
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            {/* Map tabs */}
            <div className="flex gap-2 flex-wrap">
              {matches.map((m) => (
                <Button
                  key={m.match_id}
                  variant={activeMatchId === m.match_id ? "default" : "secondary"}
                  size="sm"
                  onClick={() => setActiveMatchId(m.match_id)}
                >
                  {mapTabLabel(m)}
                </Button>
              ))}
            </div>

            {/* Team results only for the picked map (team events only; this editor is never opened
                on a Clash Squad stage). */}
            {!isSolo && activeMatchId !== null && (() => {
              const active = matches.find((m) => m.match_id === activeMatchId);
              return active ? (
                <MapTeamOnlySwitch
                  match={active}
                  onChanged={(matchId, fields) =>
                    setMapModes((prev) => ({ ...prev, [matchId]: fields }))
                  }
                />
              ) : null;
            })()}

            {currentRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground rounded-lg bg-muted/40">
                No results entered for this map yet. Use the per-map editor or bulk
                upload to enter them first.
              </p>
            ) : (
              <>
                {/* Placement table */}
                <div className="rounded-md overflow-hidden bg-muted/30">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{isSolo ? "Player" : "Team"}</TableHead>
                        <TableHead className="w-28">Placement</TableHead>
                        {isSolo && <TableHead className="w-24">Kills</TableHead>}
                        {activeTeamOnly && (
                          <TableHead className="w-24">{t("labels.teamKills")}</TableHead>
                        )}
                        <TableHead className="w-24">Bonus</TableHead>
                        <TableHead className="w-24">Penalty</TableHead>
                        <TableHead className="w-16 text-center">Played</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {currentRows.map((row, idx) => (
                        <TableRow key={row.id}>
                          <TableCell className="font-medium">
                            <span className="inline-flex items-center gap-1.5">
                              {/* Flag beside the team name (team's country; solo -> none). */}
                              <CountryFlag country={row.teamCountry} />
                              {row.name}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min="0"
                              className="h-8 w-20"
                              value={scoreInputValue(row.placement)}
                              onChange={(e) =>
                                updateRow(
                                  activeMatchId!,
                                  idx,
                                  "placement",
                                  parseScoreInput(e.target.value),
                                )
                              }
                            />
                          </TableCell>
                          {(isSolo || activeTeamOnly) && (
                            <TableCell>
                              <Input
                                type="number"
                                min="0"
                                className="h-8 w-20"
                                aria-label={isSolo ? undefined : t("labels.teamKills")}
                                disabled={activeTeamOnly && !row.played}
                                value={scoreInputValue(row.kills)}
                                onChange={(e) =>
                                  updateRow(
                                    activeMatchId!,
                                    idx,
                                    "kills",
                                    parseScoreInput(e.target.value),
                                  )
                                }
                              />
                            </TableCell>
                          )}
                          <TableCell>
                            <Input
                              type="number"
                              min="0"
                              className="h-8 w-20"
                              value={scoreInputValue(row.bonus_points)}
                              onChange={(e) =>
                                updateRow(
                                  activeMatchId!,
                                  idx,
                                  "bonus_points",
                                  parseScoreInput(e.target.value),
                                )
                              }
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min="0"
                              className="h-8 w-20"
                              value={scoreInputValue(row.penalty_points)}
                              onChange={(e) =>
                                updateRow(
                                  activeMatchId!,
                                  idx,
                                  "penalty_points",
                                  parseScoreInput(e.target.value),
                                )
                              }
                            />
                          </TableCell>
                          <TableCell className="text-center">
                            <Checkbox
                              checked={row.played}
                              onCheckedChange={(v) =>
                                updateRow(activeMatchId!, idx, "played", !!v)
                              }
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Team-only map (inbox #684): the kills column above is the team total. */}
                {activeTeamOnly && (
                  <p className="text-xs text-muted-foreground">
                    {t(teamOnlyNoteKey(activeTeamOnlySource) ?? "labels.teamOnlyNote")}
                  </p>
                )}

                {/* Player stats (team mode; not on a team-only map, which has no players) */}
                {!isSolo && !activeTeamOnly && currentPlayerGroups.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Player Stats</p>
                    {currentPlayerGroups.map((tg, teamIdx) => {
                      const key = `${activeMatchId}-${tg.teamId}`;
                      const isExpanded = expandedTeams[key] ?? false;
                      return (
                        <div
                          key={tg.teamId}
                          className="rounded-lg overflow-hidden bg-muted/30"
                        >
                          <button
                            type="button"
                            onClick={() => toggleTeam(key)}
                            className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors text-left"
                          >
                            <div className="flex items-center gap-2">
                              {isExpanded ? (
                                <IconChevronDown size={16} className="text-muted-foreground" />
                              ) : (
                                <IconChevronRight size={16} className="text-muted-foreground" />
                              )}
                              {/* Flag beside the team name in the per-team player group header. */}
                              <CountryFlag country={tg.teamCountry} />
                              <span className="font-medium text-sm">{tg.teamName}</span>
                            </div>
                            <Badge variant="secondary">
                              {tg.players.length} player
                              {tg.players.length !== 1 ? "s" : ""}
                            </Badge>
                          </button>
                          {isExpanded && (
                            <div className="border-t">
                              {tg.players.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center py-4">
                                  No player data for this team.
                                </p>
                              ) : (
                                <Table>
                                  <TableHeader>
                                    <TableRow>
                                      <TableHead>Player</TableHead>
                                      <TableHead className="w-24">Kills</TableHead>
                                      <TableHead className="w-24">Damage</TableHead>
                                      <TableHead className="w-24">Assists</TableHead>
                                      <TableHead className="w-16 text-center">Played</TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {tg.players.map((player, playerIdx) => (
                                      <TableRow key={player.player_id}>
                                        <TableCell className="font-medium">
                                          {player.username}
                                          {player.rich && (
                                            <span className="mt-0.5 block w-60 max-w-full text-xs font-normal break-words whitespace-normal text-muted-foreground sm:w-auto sm:max-w-none">
                                              {richStatsLine(player.rich)}
                                            </span>
                                          )}
                                        </TableCell>
                                        <TableCell>
                                          <Input
                                            type="number"
                                            min="0"
                                            className="h-8 w-20"
                                            value={scoreInputValue(player.kills)}
                                            onChange={(e) =>
                                              updatePlayerRow(
                                                activeMatchId!,
                                                teamIdx,
                                                playerIdx,
                                                "kills",
                                                parseScoreInput(e.target.value),
                                              )
                                            }
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <Input
                                            type="number"
                                            min="0"
                                            className="h-8 w-20"
                                            value={scoreInputValue(player.damage)}
                                            onChange={(e) =>
                                              updatePlayerRow(
                                                activeMatchId!,
                                                teamIdx,
                                                playerIdx,
                                                "damage",
                                                parseScoreInput(e.target.value),
                                              )
                                            }
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <Input
                                            type="number"
                                            min="0"
                                            className="h-8 w-20"
                                            value={scoreInputValue(player.assists)}
                                            onChange={(e) =>
                                              updatePlayerRow(
                                                activeMatchId!,
                                                teamIdx,
                                                playerIdx,
                                                "assists",
                                                parseScoreInput(e.target.value),
                                              )
                                            }
                                          />
                                        </TableCell>
                                        <TableCell className="text-center">
                                          <Checkbox
                                            checked={player.played}
                                            onCheckedChange={(v) =>
                                              updatePlayerRow(
                                                activeMatchId!,
                                                teamIdx,
                                                playerIdx,
                                                "played",
                                                !!v,
                                              )
                                            }
                                          />
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Save actions */}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                onClick={handleSaveAll}
                disabled={savingAll || savingMatch}
              >
                {savingAll ? (
                  <span className="flex items-center gap-2">
                    <IconLoader2 size={14} className="animate-spin" /> Saving all maps…
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <IconDeviceFloppy size={14} /> Save all maps ({matchIds.length})
                  </span>
                )}
              </Button>
              <Button
                onClick={handleSaveMatch}
                disabled={savingMatch || savingAll || currentRows.length === 0}
              >
                {savingMatch ? (
                  <span className="flex items-center gap-2">
                    <IconLoader2 size={14} className="animate-spin" /> Saving…
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <IconDeviceFloppy size={14} /> Save this map
                  </span>
                )}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
