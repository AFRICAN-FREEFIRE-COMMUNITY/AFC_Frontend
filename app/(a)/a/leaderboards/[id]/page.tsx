"use client";

import React, { useState, useEffect, use } from "react";
import { Card, CardContent, CardTitle, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
// Badge: used for the per-map "No winner" booyah flag in the View Type match picker below.
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollableTabsList } from "@/components/ui/scrollable-tabs";
// Flagged-kill controls (owner 2026-06-16): manage "ringer" kills (UIDs that played for a team
// they're not on) for this TEAM event. Backend: events/flagged-kills/* (lib/flaggedKills).
import { FlaggedKillsPanel } from "@/components/leaderboards/FlaggedKillsPanel";
// Multi-map .log upload (owner 2026-06-22): drop every map's match-log at once, assign each to a
// match, review, apply. Reuses /events/upload-team-match-result/ per file (dry_run for review).
import { MultiMapLogUpload, type MatchOption } from "../_components/MultiMapLogUpload";
// Design-based export (owner 2026-06-16): the existing DownloadLeaderboardButton renders onto the
// FIXED AFC template; this dialog lets the admin pick a CUSTOM design + size and render via the
// backend renderer (events/<id>/stages/<sid>/graphic/). Shared with the organizer leaderboard.
import { EventStageExportGraphicDialog } from "@/app/(organizer)/organizer/events/[slug]/leaderboard/_components/EventStageExportGraphicDialog";
import {
  IconTrophy,
  IconUsers,
  IconMap,
  IconPencil,
  IconEdit,
  IconUpload,
} from "@tabler/icons-react";
import Link from "next/link";
import { env } from "@/lib/env";
// Team country flag beside team names in the team + player standings (owner 2026-07-03). Each
// standings row (overall_leaderboard / match.stats from get_all_leaderboard_details_for_event)
// carries team_country; the player rows inherit it from their team stat below. Blank -> no flag.
import { CountryFlag } from "@/lib/countryFlag";
// Live refresh (owner 2026-07-02): site-wide heartbeat; re-pulls the standings in place.
import { useLiveTick } from "@/hooks/useLiveTick";
import { useAuth } from "@/contexts/AuthContext";
import { FullLoader, Loader } from "@/components/Loader";
// The address is the event's slug (owner rule R22); every endpoint below takes the numeric id,
// so the slug is resolved once here and an old numeric link is rewritten in place.
import { useEventRef } from "@/lib/addressRef";
import { PageHeader } from "@/components/PageHeader";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MatchMethodSelectionStep } from "../_components/MatchMethodSelectionStep";
import { ManualMatchResultStep } from "../_components/ManualMatchResultStep";
// Picks the previous map's saved stats for the lineup carry-forward. Pure and tested, so the page
// does not decide "which map is previous" by hand.
import { previousMatchStats, someMapsTeamOnly } from "@/lib/resultEntry";
import { FileUploadStep } from "../_components/FileUploadStep";
import { ImageUploadStep } from "../_components/ImageUploadStep";
import { DownloadLeaderboardButton } from "../_components/DownloadLeaderboardButton";
// Whole-group editor (manual edit + bulk upload, all per group) - the SAME component
// the organizer leaderboard page uses, so AFC official events get identical
// "Upload / Edit Whole Group" behaviour.
import { GroupResultsEditor } from "../_components/GroupResultsEditor";
import { InfoTip } from "@/components/ui/info-tip";
// Kill stats tab (inbox #467, approved mockup mockups/kill-stats-admin/): the event page's tab in staff mode,
// always open here; reads AFC-B events/kill-stats/ through lib/killStats.ts.
import { KillStatsTab } from "@/components/events/KillStatsTab";
import { NewBadge } from "@/components/NewBadge";
import { KILL_STATS_LEADERBOARD_SINCE } from "@/lib/killStats";
import { useTranslations } from "next-intl";

type Params = { id: string };
type MatchView = "method" | "manual" | "image_upload" | "room_file_upload";

export default function IndividualLeaderboardPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const resolvedParams = use(params);
  const { id: ref } = resolvedParams;
  const { id, slug: eventAddress } = useEventRef(ref, (slug) => `/a/leaderboards/${slug}`);
  const { token } = useAuth();
  const tKills = useTranslations("killStats");
  // Team-only results copy (inbox #684): the note on the player standings.
  const tEntry = useTranslations("resultEntry");
  // Live refresh (owner 2026-07-02): tick advances every 30s while the tab is visible.
  const tick = useLiveTick();

  const [eventData, setEventData] = useState<any>(null);
  const [eventSlug, setEventSlug] = useState<string>("");
  // the Kill stats tab's event (inbox #467): the leaderboard answer's slug, else this address's own
  const killStatsSlug = eventSlug || eventAddress || "";
  const [selectedStageId, setSelectedStageId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [selectedMatchId, setSelectedMatchId] = useState<string>("overall");

  const [editingMatch, setEditingMatch] = useState<{
    match: { match_id: number; match_name: string };
    view: MatchView;
    // The matches of the GROUP that owns this match - fed to FileUploadStep so its "All maps at
    // once" mode (3D Room File) targets the right group, even if the picker chose a different group.
    groupMatches?: MatchOption[];
  } | null>(null);

  const [matchPickerOpen, setMatchPickerOpen] = useState(false);
  const [pickerGroupId, setPickerGroupId] = useState<string>("");
  const [pickerMatchId, setPickerMatchId] = useState<string>("");
  // Whole-group editor sub-view (upload + manual edit + Save all, per group).
  const [groupEditOpen, setGroupEditOpen] = useState(false);
  // Bumped after a multi-map upload applies so the FlaggedKillsPanel remounts + re-fetches its flags
  // (applying .log files rewrites MatchKillFlag rows; fetchLeaderboard alone doesn't refresh the panel).
  const [flagRefreshKey, setFlagRefreshKey] = useState(0);

  const fetchLeaderboard = async () => {
    try {
      const res = await fetch(
        `${env.NEXT_PUBLIC_BACKEND_API_URL}/events/get-all-leaderboard-details-for-event/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ event_id: id }),
        },
      );
      const data = await res.json();
      setEventData(data);

      // Try to get the event slug from the response directly
      const slug = data.event_slug ?? data.slug ?? "";
      if (slug) {
        setEventSlug(slug);
      }

      if (!selectedStageId && data.stages?.length > 0) {
        setSelectedStageId(data.stages[0].stage_id.toString());
        setSelectedGroupId(data.stages[0].groups[0]?.group_id.toString());
      }
    } catch (error) {
      // Surface the failure instead of swallowing it silently: a failed
      // get-all-leaderboard-details-for-event fetch left the page showing stale
      // data with no signal. Logged so the broken load is visible in the console.
      console.error("Failed to load leaderboard details for event", id, error);
    }
  };

  // If the leaderboard response doesn't include the slug, look it up from the events list
  const fetchEventSlug = async () => {
    try {
      const res = await fetch(
        `${env.NEXT_PUBLIC_BACKEND_API_URL}/events/get-all-events/`,
      );
      const data = await res.json();
      const event = (data.events ?? []).find(
        (e: any) => e.event_id.toString() === id,
      );
      if (event?.slug) setEventSlug(event.slug);
    } catch {}
  };

  useEffect(() => {
    // Live refresh (owner 2026-07-02): standings re-pull on the site-wide tick. Paused while a
    // match editor or the whole-group editor is open so a background refetch can't reseed them
    // mid-edit. Stage/group/match selections live in separate state and are never reset by this
    // (fetchLeaderboard only seeds them when still unset). No spinner: the FullLoader only
    // gates the very first load (!eventData).
    if (tick > 0 && (editingMatch || groupEditOpen)) return;
    if (!id) return; // the slug is still resolving
    fetchLeaderboard();
  }, [tick, id, token]);

  // Run the slug lookup once after eventData loads (if slug wasn't in the leaderboard response)
  useEffect(() => {
    if (eventData && !eventSlug) {
      fetchEventSlug();
    }
  }, [eventData]);

  // When the selected stage changes, reset group and match to the first defaults
  useEffect(() => {
    if (!selectedStageId || !eventData) return;
    const stage = eventData.stages?.find(
      (s: any) => s.stage_id.toString() === selectedStageId,
    );
    const firstGroup = stage?.groups?.[0];
    setSelectedGroupId(firstGroup?.group_id?.toString() ?? "");
    setSelectedMatchId("overall");
  }, [selectedStageId]);

  // When the selected group changes, reset match to overall
  useEffect(() => {
    if (!selectedGroupId) return;
    setSelectedMatchId("overall");
  }, [selectedGroupId]);

  // Derived helpers
  const currentStage = eventData?.stages?.find(
    (s: any) => s.stage_id.toString() === selectedStageId,
  );
  const currentGroup = currentStage?.groups?.find(
    (g: any) => g.group_id.toString() === selectedGroupId,
  );
  const currentMatch = currentGroup?.matches?.find(
    (m: any) => m.match_id.toString() === selectedMatchId,
  );

  // ── the match being EDITED, which is NOT the match being VIEWED ─────────────────────────────
  // `currentMatch` follows the VIEW TYPE dropdown at the top of the page. `editingMatch` is what
  // the "Edit Match Results" dialog chose. They are different things, and conflating them was a
  // real bug: with the dropdown on "Overall Leaderboard", editing map 1 passed NO saved stats, so
  // a map that already had results opened completely blank. Reproduced 2026-08-27, 0 filled inputs
  // versus 129 with the dropdown pointed at the same map.
  //
  // It did not silently destroy anything, because the missing-placement guard refuses a save with
  // no positions. It did mean the form claimed to pre-populate and did not.
  const editedMatch = editingMatch
    ? (currentGroup?.matches?.find(
        (m: any) => m.match_id === editingMatch.match.match_id,
      ) ?? currentMatch)
    : currentMatch;

  // "kills": the Kill stats tab, staff view of components/events/KillStatsTab (inbox #467).
  const [leaderboardTab, setLeaderboardTab] = useState<"team" | "player" | "kills">(
    "team",
  );

  const getTableData = () => {
    if (selectedMatchId === "overall")
      return currentGroup?.overall_leaderboard || [];
    const match = currentGroup?.matches?.find(
      (m: any) => m.match_id.toString() === selectedMatchId,
    );
    return match?.stats || [];
  };

  const getPlayerData = () => {
    if (selectedMatchId === "overall") {
      const playerMap = new Map<number, any>();
      for (const match of currentGroup?.matches ?? []) {
        for (const teamStat of match.stats ?? []) {
          for (const player of teamStat.players ?? []) {
            const existing = playerMap.get(player.player_id);
            if (existing) {
              existing.total_kills += player.kills;
              existing.total_damage += player.damage;
              existing.total_assists += player.assists;
            } else {
              playerMap.set(player.player_id, {
                player_id: player.player_id,
                username: player.username,
                team_name: teamStat.team_name ?? "-",
                // Carry the team's country onto the player row so the Player tab shows the same flag.
                team_country: teamStat.team_country,
                total_kills: player.kills,
                total_damage: player.damage,
                total_assists: player.assists,
              });
            }
          }
        }
      }
      return [...playerMap.values()].sort(
        (a, b) => b.total_kills - a.total_kills,
      );
    } else {
      const players: any[] = [];
      for (const teamStat of currentMatch?.stats ?? []) {
        for (const player of teamStat.players ?? []) {
          players.push({
            player_id: player.player_id,
            username: player.username,
            team_name: teamStat.team_name ?? "-",
            // Carry the team's country onto the player row so the Player tab shows the same flag.
            team_country: teamStat.team_country,
            total_kills: player.kills,
            total_damage: player.damage,
            total_assists: player.assists,
          });
        }
      }
      return players.sort((a, b) => b.total_kills - a.total_kills);
    }
  };

  // Derive participant type from API response ("squad" → "team")
  const detailsParticipantType: "solo" | "team" =
    eventData?.participant_type === "solo" ? "solo" : "team";

  // formData shape expected by ManualMatchResultStep / FileUploadStep
  const detailsFormData = {
    event_slug: eventSlug,
    event_id: id,
    // Use edit endpoint only when the match already has results
    completed_match_ids:
      editingMatch && editedMatch?.result_inputted
        ? [editingMatch.match.match_id]
        : [],
    group_matches: currentGroup?.matches ?? [],
    competitors_in_group: [],
    group_leaderboard: currentGroup?.leaderboard ?? null,
    placement_points: {},
    kill_point: String(currentGroup?.leaderboard?.kill_point ?? "1"),
    assist_point: String(currentGroup?.leaderboard?.assist_point ?? "0.5"),
    damage_point: String(currentGroup?.leaderboard?.damage_point ?? "0.5"),
    apply_to_all_maps: true,
    leaderboard_id: currentGroup?.leaderboard?.leaderboard_id ?? null,
    group_id: selectedGroupId,
    stage_id: selectedStageId,
  };

  const handleStartEditMatch = () => {
    if (selectedMatchId !== "overall") {
      const m = currentGroup?.matches?.find(
        (x: any) => x.match_id.toString() === selectedMatchId,
      );
      if (!m) return;
      setEditingMatch({
        match: {
          match_id: m.match_id,
          match_name: `Match ${m.match_number} (${m.match_map})`,
        },
        view: "method",
        groupMatches: currentGroup?.matches ?? [],
      });
    } else {
      setPickerGroupId(selectedGroupId);
      setPickerMatchId("");
      setMatchPickerOpen(true);
    }
  };

  const handlePickerConfirm = () => {
    const stage = eventData?.stages?.find(
      (s: any) => s.stage_id.toString() === selectedStageId,
    );
    const group = stage?.groups?.find(
      (g: any) => g.group_id.toString() === pickerGroupId,
    );
    const m = group?.matches?.find(
      (x: any) => x.match_id.toString() === pickerMatchId,
    );
    if (!m) return;
    setMatchPickerOpen(false);
    setEditingMatch({
      match: {
        match_id: m.match_id,
        match_name: `Match ${m.match_number} (${m.match_map})`,
      },
      view: "method",
      // Use the PICKED group's matches (the picker may target a different group than the one shown).
      groupMatches: group?.matches ?? [],
    });
  };

  const handleEditComplete = () => {
    fetchLeaderboard();
    setEditingMatch(null);
  };

  if (!eventData) return <FullLoader />;

  return (
    <div className="space-y-2 pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between gap-2 mb-4">
        {/* data-tour anchor (leaderboard-view-title): admin tour "Leaderboard standings" step. */}
        <span data-tour="leaderboard-view-title" className="inline-flex">
          <PageHeader
            back={!editingMatch}
            // ⓘ next to the title explains the whole leaderboard flow: auto-created on
            // event setup, then seed + start the tournament, then enter/upload results.
            title={
              <span className="inline-flex items-center gap-2">
                {eventData.event_name}
                <InfoTip id="leaderboards.detail._page" />
              </span>
            }
            description={`${detailsParticipantType === "solo" ? "Solo" : "Team"} Tournament • ${eventData?.stages?.length ?? 0} Stages`}
          />
        </span>
        {!editingMatch && (
          <div className="flex gap-2 w-full md:w-auto">
            {/* Old fixed-template "Download" button removed (owner 2026-07-04): the design-based
                "Export graphic" below supersedes it. */}
            {/* Design-based export (owner 2026-06-16): pick a CUSTOM design + size and render the
                selected stage's standings onto it (the Download button above uses the fixed AFC
                template, which is why a freshly-edited design never showed up there). */}
            <span className="inline-flex flex-1">
              <EventStageExportGraphicDialog
                eventId={id}
                stageId={selectedStageId}
                // Default to the GROUP the user is viewing so the image matches the on-screen
                // "Overall Leaderboard" (owner 2026-06-16); the dialog also lets them re-pick any
                // stage/group via `stages`. Falls back to the whole stage when no group is set.
                groupId={selectedGroupId}
                stages={eventData?.stages ?? []}
                organizationId={eventData?.organization_id ?? null}
                defaultTitle={eventData.event_name}
                defaultSubtitle={
                  eventData.stages.find(
                    (s: any) => s.stage_id.toString() === selectedStageId,
                  )?.stage_name ?? ""
                }
              />
            </span>
            <Button asChild variant="outline" size="sm" className="flex-1">
              <Link href={`/a/leaderboards/${eventAddress || ref}/edit`}>
                <IconPencil size={16} /> Edit Leaderboard
              </Link>
            </Button>
          </div>
        )}
      </div>

      {/* Stage tabs - hidden while editing a match */}
      {!editingMatch && (
        <Tabs value={selectedStageId} onValueChange={setSelectedStageId}>
          <ScrollableTabsList className="w-full justify-start">
            {eventData.stages.map((s: any) => (
              <TabsTrigger key={s.stage_id} value={s.stage_id.toString()}>
                {s.stage_name}
              </TabsTrigger>
            ))}
          </ScrollableTabsList>
        </Tabs>
      )}

      {/* ── Normal leaderboard view ── */}
      {!editingMatch && !groupEditOpen && (
        <Card>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {/* data-tour anchor (leaderboard-view-stage-group): admin tour "Stage and group
                  picker" step. The stage picker is the tabs above; this is the group dropdown. */}
              <div data-tour="leaderboard-view-stage-group" className="space-y-2">
                <Label>
                  <IconUsers size={14} /> Group
                </Label>
                <Select
                  value={selectedGroupId}
                  onValueChange={setSelectedGroupId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Group" />
                  </SelectTrigger>
                  <SelectContent>
                    {currentStage?.groups.map((g: any) => (
                      <SelectItem
                        key={g.group_id}
                        value={g.group_id.toString()}
                      >
                        {g.group_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* data-tour anchor (leaderboard-view-match-picker): admin tour "Match selector"
                  step. Overall leaderboard vs a single match's standings. */}
              <div data-tour="leaderboard-view-match-picker" className="space-y-2">
                <Label>
                  <IconMap size={14} /> View Type
                </Label>
                <Select
                  value={selectedMatchId}
                  onValueChange={setSelectedMatchId}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="overall">Overall Leaderboard</SelectItem>
                    {currentGroup?.matches?.map((m: any) => (
                      <SelectItem
                        key={m.match_id}
                        value={m.match_id.toString()}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          Match {m.match_number} ({m.match_map})
                          {/* Booyah "map winner missing" flag (backend missing_winner on
                              get-all-leaderboard-details-for-event): this map has results but no
                              1st-place team, so it adds 0 booyahs. English copy: this is an admin
                              (a) surface, exempt from i18n and English throughout. */}
                          {m.missing_winner && (
                            <Badge
                              variant="outline"
                              className="rounded-full px-2 py-0.5 text-xs text-amber-600 dark:text-amber-400"
                              title="This map has no 1st-place team, so it adds 0 booyahs."
                            >
                              No winner
                            </Badge>
                          )}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="p-3 bg-primary/5 rounded-lg">
                <p className="text-[10px] font-semibold text-primary uppercase">
                  Current Kill Points
                </p>
                <p className="text-xl font-bold">
                  {currentGroup?.leaderboard?.kill_point || 0}
                </p>
              </div>
            </div>

            {/* data-tour anchor (leaderboard-view-table): admin tour "Standings table" step.
                Anchored on the always-present Rankings heading that sits directly above the
                solo/team standings table (the table itself is conditional on participant type). */}
            <CardTitle
              data-tour="leaderboard-view-table"
              className="text-lg flex items-center gap-2"
            >
              <IconTrophy size={18} className="text-yellow-500" />
              Rankings
            </CardTitle>

            {detailsParticipantType === "solo" ? (
              /* ── Solo: single player table, no tabs ── */
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Rank</TableHead>
                      <TableHead>Player</TableHead>
                      {selectedMatchId === "overall" && (
                        <TableHead>Matches</TableHead>
                      )}
                      <TableHead>Kills</TableHead>
                      <TableHead className="text-right">Total Pts</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {getTableData().map((row: any, idx: number) => (
                      <TableRow key={idx}>
                        <TableCell>#{idx + 1}</TableCell>
                        <TableCell className="font-bold">
                          {row.competitor__user__username ||
                            row.username ||
                            "Unknown"}
                        </TableCell>
                        {selectedMatchId === "overall" && (
                          <TableCell className="text-zinc-400">
                            {row.matches_played || 0}
                          </TableCell>
                        )}
                        <TableCell>
                          {(row.total_kills || row.kills) ?? "0"}
                        </TableCell>
                        <TableCell className="text-right font-bold text-primary">
                          {(row.total_points || row.total_pts || 0).toFixed(1)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {getTableData().length === 0 && (
                  <div className="text-center py-14 text-muted-foreground italic rounded-lg bg-muted/30">
                    No result found!
                  </div>
                )}
              </>
            ) : (
              /* ── Team: two tabs ── */
              <Tabs
                value={leaderboardTab}
                onValueChange={(v) => setLeaderboardTab(v as "team" | "player" | "kills")}
              >
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="team">Team Leaderboard</TabsTrigger>
                  <TabsTrigger value="player">Player Leaderboard</TabsTrigger>
                  <TabsTrigger value="kills" className="gap-1.5">
                    {tKills("tab")}
                    <NewBadge since={KILL_STATS_LEADERBOARD_SINCE} />
                  </TabsTrigger>
                </TabsList>

                {/* ── Team Leaderboard ── */}
                <TabsContent value="team" className="mt-4">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rank</TableHead>
                        <TableHead>Team</TableHead>
                        {selectedMatchId === "overall" && (
                          <TableHead>Matches</TableHead>
                        )}
                        {selectedMatchId === "overall" && (
                          <TableHead>Booyahs</TableHead>
                        )}
                        <TableHead>Kills</TableHead>
                        <TableHead className="text-right">Total Pts</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {getTableData().map((row: any, idx: number) => (
                        <TableRow key={idx}>
                          <TableCell>#{idx + 1}</TableCell>
                          <TableCell className="font-bold">
                            <span className="inline-flex items-center gap-1.5">
                              {/* Flag beside the team name (team's country). */}
                              <CountryFlag country={row.team_country} />
                              {row.team_name || row.username || "Unknown"}
                            </span>
                          </TableCell>
                          {selectedMatchId === "overall" && (
                            <TableCell className="text-zinc-400">
                              {row.matches_played || 0}
                            </TableCell>
                          )}
                          {selectedMatchId === "overall" && (
                            <TableCell className="text-zinc-400">
                              {row.total_booyah ?? 0}
                            </TableCell>
                          )}
                          <TableCell>
                            {(row.total_kills || row.kills) ?? "0"}
                          </TableCell>
                          <TableCell className="text-right font-bold text-primary">
                            {(row.total_points || row.total_pts || 0).toFixed(
                              1,
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {getTableData().length === 0 && (
                    <div className="text-center py-14 text-muted-foreground italic rounded-lg bg-muted/30">
                      No result found!
                    </div>
                  )}
                </TabsContent>

                {/* ── Player Leaderboard ── */}
                <TabsContent value="player" className="mt-4">
                  {/* Maps scored from team results only add no player rows (inbox #684): say so
                      above the player standings of this group, so a missing player is explained. */}
                  {someMapsTeamOnly(currentGroup?.matches) && (
                    <p className="mb-3 text-xs text-muted-foreground">{tEntry("labels.teamOnlyMapsNote")}</p>
                  )}
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rank</TableHead>
                        <TableHead>Player</TableHead>
                        <TableHead>Team</TableHead>
                        <TableHead className="text-right">Kills</TableHead>
                        <TableHead className="text-right">Damage</TableHead>
                        <TableHead className="text-right">Assists</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {getPlayerData().map((player: any, idx: number) => (
                        <TableRow key={player.player_id}>
                          <TableCell className="text-muted-foreground">
                            #{idx + 1}
                          </TableCell>
                          <TableCell className="font-bold">
                            {player.username}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            <span className="inline-flex items-center gap-1.5">
                              {/* Flag beside the player's team name (team's country). */}
                              <CountryFlag country={player.team_country} />
                              {player.team_name}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-bold text-primary">
                            {player.total_kills}
                          </TableCell>
                          <TableCell className="text-right">
                            {player.total_damage}
                          </TableCell>
                          <TableCell className="text-right">
                            {player.total_assists}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {getPlayerData().length === 0 && (
                    <div className="text-center py-14 text-muted-foreground italic rounded-lg bg-muted/30">
                      No player data available!
                    </div>
                  )}
                </TabsContent>

                {/* ── Kill stats (inbox #467): the whole event, its own stage chips; staff mode. The slug is the
                    leaderboard answer's, else the one this page's own address resolved to (useEventRef): the
                    answer does not always carry it, and the events-list fallback misses unlisted events ── */}
                <TabsContent value="kills">
                  {killStatsSlug ? <KillStatsTab slug={killStatsSlug} exportOn={false} staff /> : <Loader />}
                </TabsContent>
              </Tabs>
            )}

            {/* Action buttons:
                • Edit Match Results - per-map flow (manual / image / room file) for ONE map.
                • Upload / Edit Whole Group - this group's hub: UPLOAD results (bulk, all
                  maps) AND edit every map manually, then Save all. Identical to the
                  organizer leaderboard surface. */}
            {/* ⓘ sit as siblings (not nested) - InfoTip is itself a button. */}
            <div className="flex gap-2 flex-wrap items-center">
              <Button onClick={handleStartEditMatch}>
                <IconEdit size={18} /> Edit Match Results
              </Button>
              <InfoTip id="leaderboards.detail.edit_match_results" />
              {currentGroup?.matches?.length > 0 && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setGroupEditOpen(true)}
                  >
                    <IconUpload size={18} /> Upload / Edit Whole Group
                  </Button>
                  <InfoTip id="leaderboards.detail.upload_edit_group" />
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Multi-map .log upload (owner 2026-06-22; SOLO support 2026-06-25): drop every map's
          match-log at once, assign each to a match in THIS group, review, then apply - reuses the
          single-map upload pipeline per file. Works for team AND solo events (participantType picks
          the endpoint). Fed the current group's matches. */}
      {!editingMatch && !groupEditOpen && eventData && currentGroup && (
        <div className="mt-4 flex justify-end">
          <MultiMapLogUpload
            matches={currentGroup?.matches ?? []}
            token={token}
            participantType={detailsParticipantType}
            onChanged={() => {
              fetchLeaderboard();
              setFlagRefreshKey((k) => k + 1); // re-fetch the flagged-kills panel too
            }}
          />
        </div>
      )}

      {/* Flagged-kill controls (owner 2026-06-16): only TEAM events have ringer flags (they come
          from the team match-log file upload). Lets the admin count/exclude flagged players' kills.
          key=flagRefreshKey forces a remount + re-fetch after a multi-map upload rewrites the flags. */}
      {eventData && detailsParticipantType !== "solo" && (
        <div className="mt-4">
          <FlaggedKillsPanel
            key={flagRefreshKey}
            eventId={id}
            token={token}
            canManage
            onChanged={fetchLeaderboard}
            // Flagged players follow the stage/group being viewed (owner 2026-07-10); combine picker overrides.
            selectedStageId={selectedStageId}
            selectedGroupId={selectedGroupId}
          />
        </div>
      )}

      {/* ── Whole-group editor: upload (bulk) + manual edit + Save all, per group ── */}
      {groupEditOpen && currentGroup && (
        <GroupResultsEditor
          // Remount on group switch so it always seeds from the current group.
          key={currentGroup.group_id}
          participantType={detailsParticipantType}
          group={currentGroup}
          apiBase={env.NEXT_PUBLIC_BACKEND_API_URL}
          token={token}
          onSaved={fetchLeaderboard}
          onClose={() => setGroupEditOpen(false)}
        />
      )}

      {/* ── Edit sub-views (inline, replacing the card) ── */}

      {editingMatch?.view === "method" && (
        <MatchMethodSelectionStep
          matchName={editingMatch.match.match_name}
          onSelect={(method) =>
            setEditingMatch({ ...editingMatch, view: method as MatchView })
          }
          onBack={() => setEditingMatch(null)}
        />
      )}

      {editingMatch?.view === "manual" && (
        <ManualMatchResultStep
          match={editingMatch.match}
          formData={detailsFormData}
          participantTypeOverride={detailsParticipantType}
          initialStats={editedMatch?.stats ?? []}
          // The map BEFORE this one in the group, so a team's lineup carries forward instead of
          // being re-ticked on every map (owner brief 2026-08-27). Chosen by match_number rather
          // than by array position, and null on the first map, both of which are tested in
          // lib/resultEntry.test.ts. A map that was already entered keeps its OWN lineup: the
          // carry-forward is a default for an empty map, never a correction to a filled one.
          previousMatchStats={
            previousMatchStats(
              currentGroup?.matches ?? [],
              editingMatch.match.match_id,
            ) ?? undefined
          }
          // Surface the ordered-entry banner only on Champion-Point stages.
          championPointEnabled={currentStage?.champion_point_enabled ?? false}
          onComplete={handleEditComplete}
          onBack={() => setEditingMatch({ ...editingMatch, view: "method" })}
        />
      )}

      {editingMatch?.view === "image_upload" && (
        <ImageUploadStep
          onNext={handleEditComplete}
          onBack={() => setEditingMatch({ ...editingMatch, view: "method" })}
        />
      )}

      {editingMatch?.view === "room_file_upload" && (
        <FileUploadStep
          match={editingMatch.match}
          formData={detailsFormData}
          participantTypeOverride={detailsParticipantType}
          // Enables the "All maps at once" toggle (3D Room File), scoped to this match's group.
          groupMatches={editingMatch.groupMatches ?? currentGroup?.matches ?? []}
          onAllMapsApplied={() => {
            fetchLeaderboard();
            setFlagRefreshKey((k) => k + 1);
          }}
          // Inline flag approval (name-matching feature): same refresh as the all-maps apply.
          onFlagsChanged={() => {
            fetchLeaderboard();
            setFlagRefreshKey((k) => k + 1);
          }}
          onNext={handleEditComplete}
          onBack={() => setEditingMatch({ ...editingMatch, view: "method" })}
        />
      )}

      {/* Match picker modal */}
      <Dialog open={matchPickerOpen} onOpenChange={setMatchPickerOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Match Results</DialogTitle>
            <DialogDescription>
              Select the group and match you want to edit.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>
                <IconUsers size={14} className="inline mr-1" />
                Group
              </Label>
              <Select
                value={pickerGroupId}
                onValueChange={(v) => {
                  setPickerGroupId(v);
                  setPickerMatchId("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select group" />
                </SelectTrigger>
                <SelectContent>
                  {currentStage?.groups?.map((g: any) => (
                    <SelectItem key={g.group_id} value={g.group_id.toString()}>
                      {g.group_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {pickerGroupId &&
              (() => {
                const pickerGroup = currentStage?.groups?.find(
                  (g: any) => g.group_id.toString() === pickerGroupId,
                );
                return (
                  <div className="space-y-2">
                    <Label>
                      <IconMap size={14} className="inline mr-1" />
                      Match
                    </Label>
                    <Select
                      value={pickerMatchId}
                      onValueChange={setPickerMatchId}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select match" />
                      </SelectTrigger>
                      <SelectContent>
                        {pickerGroup?.matches?.map((m: any) => (
                          <SelectItem
                            key={m.match_id}
                            value={m.match_id.toString()}
                          >
                            Match {m.match_number} - {m.match_map}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })()}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setMatchPickerOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!pickerMatchId} onClick={handlePickerConfirm}>
              Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
