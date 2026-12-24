"use client";

// ─────────────────────────────────────────────────────────────────────────────
// MapTeamOnlySwitch - "Team results only for this map" (inbox #684, owner 2026-12-23)
//
// WHAT IT IS
//   The per-map half of the two switches the owner picked ("2 and 3"): three buttons, "Follow the
//   event", "On for this map", "Off for this map", a line saying what applies now, and a warning
//   when this map already holds player results that saving it as team results would replace
//   (design 5.2). Approved in mockups/team-only-results (the map screen).
//
// HOW IT CONNECTS
//   - Writes:  POST /events/set-match-team-only/ {match_id, team_results_only: true|false|null}
//              (AFC-B views_team_only.set_match_team_only; organizer or admin who manages results).
//              The answer carries the map's new team_results_only / _own / _source
//              (team_only.match_fields), which the parent keeps per map and lays over its group
//              with lib/resultEntry.ts withMapModes, so the grid changes mode without a reload
//              and without re-seeding (unsaved edits on the other maps stay).
//   - Reads:   the match payload's resolved fields. It never works the rule out itself: when the
//              map follows the event, `team_results_only` IS the event's answer.
//   - Mounted: ManualMatchResultStep (entry wizard), GroupResultsEditor (whole group) and, through
//              MatchResultsGrid's mapModeSlot, the admin leaderboard edit page and the organizer
//              leaderboard page. Parents mount it on TEAM battle royale maps only: never on solo
//              events, never on Clash Squad stages (design call 2).
//   - Refusals come back with codes; useServerMessage prints our own sentence for them.
//
// Saving the switch rewrites no results (design call 4): the grid shows what is stored, and the
// next save of the map writes it in its new mode.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

import { env } from "@/lib/env";
import { useAuth } from "@/contexts/AuthContext";
import { NewBadge } from "@/components/NewBadge";
import { useServerMessage } from "@/lib/i18n/serverMessage";
import { hasSavedPlayerResults, mapModeOf } from "@/lib/resultEntry";

// The day the switch went live, for the 5-day NEW badge.
const LIVE_SINCE = "2026-12-23";

type Mode = "follow" | "on" | "off";

export type MapTeamOnlyFields = {
  team_results_only: boolean;
  team_results_only_own: boolean | null;
  team_results_only_source: string | null;
};

export type MapTeamOnlyMatch = {
  match_id: number;
  team_results_only?: boolean;
  team_results_only_own?: boolean | null;
  team_results_only_source?: string | null;
  // Saved team rows with their player rows, when the parent has them (leaderboard details).
  stats?: Array<{ players?: unknown[] }>;
};

const MODES: Mode[] = ["follow", "on", "off"];
// What each button posts: null clears the map's own choice so it follows the event again.
const POSTED: Record<Mode, boolean | null> = { follow: null, on: true, off: false };

export function MapTeamOnlySwitch({
  match,
  onChanged,
  canEdit = true,
}: {
  match: MapTeamOnlyMatch;
  onChanged: (matchId: number, fields: MapTeamOnlyFields) => void;
  canEdit?: boolean;
}) {
  const t = useTranslations("resultEntry");
  const serverMessage = useServerMessage();
  const { token } = useAuth();
  // The button pressed while the server answers, shown at once (R91, Doherty) and dropped after.
  const [pending, setPending] = useState<Mode | null>(null);

  const mode = mapModeOf(match);
  const shown = pending ?? mode;
  const on = Boolean(match.team_results_only);

  const line =
    mode === "follow"
      ? on
        ? t("mapMode.followsOn")
        : t("mapMode.followsOff")
      : mode === "on"
        ? t("mapMode.ownOn")
        : t("mapMode.ownOff");

  // Team results only now, and the saved map still has player rows: saving it replaces them.
  const replacesPlayers = on && hasSavedPlayerResults(match);

  async function choose(next: Mode) {
    if (!canEdit || next === mode || pending) return;
    setPending(next);
    try {
      const res = await fetch(`${env.NEXT_PUBLIC_BACKEND_API_URL}/events/set-match-team-only/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ match_id: match.match_id, team_results_only: POSTED[next] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(serverMessage(data, t("mapMode.saveFailed")));
        return;
      }
      onChanged(match.match_id, {
        team_results_only: Boolean(data.team_results_only),
        team_results_only_own:
          typeof data.team_results_only_own === "boolean" ? data.team_results_only_own : null,
        team_results_only_source: data.team_results_only_source ?? null,
      });
      toast.success(t("mapMode.saved"));
    } catch {
      toast.error(t("mapMode.saveFailed"));
    } finally {
      setPending(null);
    }
  }

  return (
    // Filled surface, no outline (design rule).
    <div className="space-y-3 rounded-md bg-muted/30 p-4">
      <div className="space-y-0.5">
        <p className="flex items-center gap-2 text-sm font-medium">
          {t("mapMode.title")}
          <NewBadge since={LIVE_SINCE} />
        </p>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {line}
        </p>
      </div>

      {/* Pill segment like the site's tabs: bg-muted track, the pressed one filled. Three equal
          columns so it fits a 390px phone without scrolling sideways. */}
      <div role="group" aria-label={t("mapMode.title")} className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={shown === m}
            disabled={!canEdit || pending !== null}
            onClick={() => choose(m)}
            className={`flex min-h-9 items-center justify-center gap-1.5 rounded-sm px-2 py-1.5 text-center text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed ${
              shown === m
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {pending === m && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
            {t(`mapMode.${m}`)}
          </button>
        ))}
      </div>

      {replacesPlayers && (
        <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
          {t("mapMode.replacesPlayers")}
        </p>
      )}
    </div>
  );
}
