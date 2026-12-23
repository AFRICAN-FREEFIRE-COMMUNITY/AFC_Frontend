"use client";

// ─────────────────────────────────────────────────────────────────────────────
// TeamSheetUploadDialog - team results from a spreadsheet (inbox #684, owner 2026-12-23)
//
// WHAT IT IS
//   The owner asked for team-only results "typed in the grid AND a spreadsheet upload" and, on the
//   mockup, "let there be a sample of how the spreadsheet should look like that people can
//   download". One sheet per group (lobby), every map at once: Team, then "MATCH n placement" and
//   "MATCH n kills" per map. Approved in mockups/team-only-results (screen 3 and its dialog).
//
// THE THREE STEPS
//   1. Download the group's template (or the filled sample), choose the filled file.
//   2. Preview: what saving would do, nothing saved yet. Rows the server could not match to a team
//      come first and get a team picker; each pick re-runs the preview with every pick so far, so
//      the SERVER decides when the sheet is ready (`ok`), including a pick that puts one team on
//      two rows. Confirm stays off until then. Table on a wide screen, one card per row on a phone.
//   3. Saved: how many maps, now scored from team results only.
//
// HOW IT CONNECTS (AFC-B views_team_results_sheet.py, rules in team_results_sheet.py)
//   GET  /events/team-sheet-sample/                 the filled example (any signed-in user)
//   GET  /events/team-sheet-template/?group_id=     the group's own teams and maps
//   POST /events/team-sheet-preview/  multipart {group_id, file, picks}   -> preview, saves nothing
//   POST /events/team-sheet-commit/   multipart {group_id, file, picks}   -> {saved_maps[]}
//   Gate: AFC event admins, or an organizer member with can_upload_results. Refusals carry codes;
//   useServerMessage prints our sentence for a code we have one for, else the server's.
//   The file is parsed in memory on the server (xlsx or csv, 2 MB) and never stored.
//
// MOUNTED BY
//   app/(a)/a/leaderboards/[id]/edit/page.tsx (Upload tab, beside GroupBulkUploadPanel) and
//   GroupResultsEditor (the organizer's and the admin view page's whole-group editor). Parents mount
//   it for team battle royale groups only. `onSaved` lets the parent reload its standings.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NewBadge } from "@/components/NewBadge";
import { useServerMessage } from "@/lib/i18n/serverMessage";

// The day the upload went live, for the 5-day NEW badge.
const LIVE_SINCE = "2026-12-23";
// The server's cap (team_results_sheet.MAX_BYTES); checked here only to say so before uploading.
const MAX_BYTES = 2 * 1024 * 1024;
// Sentinel for "no team picked" in the Select (Radix refuses an empty-string item value).
const NO_PICK = "none";

type Msg = { code: string; message: string };
type GroupTeam = { tournament_team_id: number; team_name: string };
type SheetTeam = {
  row: number;
  sheet_name: string;
  status: "matched" | "picked" | "ambiguous" | "unmatched";
  tournament_team_id: number | null;
  team_name: string | null;
  candidates: GroupTeam[];
  maps: Record<string, { placement: number | null; kills: number | null }>;
  errors: Msg[];
};
type SheetMap = {
  match_id: number;
  match_number: number;
  errors: Msg[];
  warnings: Msg[];
  becomes_team_only: boolean;
};
type Preview = {
  ok: boolean;
  teams: SheetTeam[];
  maps: SheetMap[];
  unknown_columns: string[];
  warnings: Msg[];
  group_teams: GroupTeam[];
};

// A row the server could not tie to one team by name, so a person picks it.
const needsPick = (t: SheetTeam) => t.status === "unmatched" || t.status === "ambiguous";

export function TeamSheetUploadDialog({
  groupId,
  groupName,
  apiBase,
  token,
  onSaved,
}: {
  groupId: number;
  groupName?: string;
  apiBase: string;
  token: string | null | undefined;
  onSaved: () => void;
}) {
  const t = useTranslations("resultEntry");
  const serverMessage = useServerMessage();
  const fileInput = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [picks, setPicks] = useState<Record<string, number>>({});
  // Row order fixed when the file is first read (rows needing a pick first), so a row never jumps
  // away from under the person picking its team.
  const [order, setOrder] = useState<number[]>([]);
  const [busy, setBusy] = useState<null | "read" | "pick" | "save" | "sample" | "template">(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  const auth = { Authorization: `Bearer ${token}` };

  function reset() {
    setStep(1);
    setFile(null);
    setPreview(null);
    setPicks({});
    setOrder([]);
    setProblem(null);
    setSavedCount(0);
    if (fileInput.current) fileInput.current.value = "";
  }

  // ── downloads: the endpoints need the session, so fetch the bytes and hand them to the browser ──
  async function download(path: string, filename: string, kind: "sample" | "template") {
    setBusy(kind);
    try {
      const res = await fetch(`${apiBase}${path}`, { headers: auth });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(serverMessage(data, t("sheet.downloadFailed")));
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(t("sheet.downloadFailed"));
    } finally {
      setBusy(null);
    }
  }
  const downloadSample = () =>
    download("/events/team-sheet-sample/", t("sheet.sampleFileName"), "sample");
  const downloadTemplate = () =>
    download(
      `/events/team-sheet-template/?group_id=${groupId}`,
      t("sheet.templateFileName", { group: groupName ?? "" }),
      "template",
    );

  // ── preview and commit share one multipart body: the file, the group and every pick so far ──
  function body(f: File, p: Record<string, number>) {
    const fd = new FormData();
    fd.append("group_id", String(groupId));
    fd.append("file", f);
    fd.append("picks", JSON.stringify(p));
    return fd;
  }

  async function readPreview(f: File, p: Record<string, number>): Promise<Preview | null> {
    const res = await fetch(`${apiBase}/events/team-sheet-preview/`, {
      method: "POST",
      headers: auth,
      body: body(f, p),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setProblem(serverMessage(data, t("sheet.readFailed")));
      return null;
    }
    setProblem(null);
    return data as Preview;
  }

  async function onFileChosen(f: File | undefined) {
    if (!f) return;
    if (f.size > MAX_BYTES) {
      setProblem(t("sheet.tooLarge"));
      return;
    }
    setFile(f);
    setPicks({});
    setBusy("read");
    try {
      const pv = await readPreview(f, {});
      if (!pv) return;
      const first = pv.teams.filter(needsPick).map((x) => x.row);
      const rest = pv.teams.filter((x) => !needsPick(x)).map((x) => x.row);
      setOrder([...first, ...rest]);
      setPreview(pv);
      setStep(2);
    } catch {
      setProblem(t("sheet.readFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function onPick(row: number, value: string) {
    if (!file) return;
    const next = { ...picks };
    if (value === NO_PICK) delete next[String(row)];
    else next[String(row)] = Number(value);
    setPicks(next);
    setBusy("pick");
    try {
      const pv = await readPreview(file, next);
      if (pv) setPreview(pv);
    } catch {
      setProblem(t("sheet.readFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function onConfirm() {
    if (!file || !preview?.ok) return;
    setBusy("save");
    try {
      const res = await fetch(`${apiBase}/events/team-sheet-commit/`, {
        method: "POST",
        headers: auth,
        body: body(file, picks),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProblem(serverMessage(data, t("sheet.saveFailed")));
        return;
      }
      const count = Array.isArray(data.saved_maps) ? data.saved_maps.length : 0;
      setSavedCount(count);
      setStep(3);
      toast.success(t("sheet.savedToast", { count }));
      onSaved();
    } catch {
      setProblem(t("sheet.saveFailed"));
    } finally {
      setBusy(null);
    }
  }

  // ── preview helpers ──
  const rows = order
    .map((r) => preview?.teams.find((x) => x.row === r))
    .filter((x): x is SheetTeam => Boolean(x));
  const mapNumbers = (preview?.maps ?? []).map((m) => m.match_number);
  const pickCount = rows.filter((r) => r.tournament_team_id === null).length;
  const matchedCount = rows.length - pickCount;
  const cell = (r: SheetTeam, n: number) => {
    const c = r.maps[String(n)];
    if (!c || (c.placement === null && c.kills === null)) return "-";
    return `${c.placement ?? "-"} / ${c.kills ?? 0}`;
  };
  // Map-level and sheet-level notes, errors first: they are what keeps Confirm off.
  const mapErrors = (preview?.maps ?? []).flatMap((m) => m.errors);
  const notes = [...(preview?.maps ?? []).flatMap((m) => m.warnings), ...(preview?.warnings ?? [])];

  const teamPicker = (r: SheetTeam) => (
    <Select
      value={picks[String(r.row)] ? String(picks[String(r.row)]) : NO_PICK}
      onValueChange={(v) => onPick(r.row, v)}
      disabled={busy !== null}
    >
      <SelectTrigger
        className="h-9 w-full min-w-44 text-xs"
        aria-label={t("sheet.pickFor", { name: r.sheet_name })}
      >
        <SelectValue placeholder={t("sheet.pickTeam")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_PICK}>{t("sheet.pickTeam")}</SelectItem>
        {/* Two teams with the same name: those two first, then the rest of the group. */}
        {[...r.candidates, ...(preview?.group_teams ?? []).filter(
          (g) => !r.candidates.some((c) => c.tournament_team_id === g.tournament_team_id),
        )].map((g) => (
          <SelectItem key={g.tournament_team_id} value={String(g.tournament_team_id)}>
            {g.team_name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  // What a row says about its team: the team it matched, or a picker plus why.
  const siteTeam = (r: SheetTeam) =>
    r.status === "matched" ? (
      <span className="text-foreground">{r.team_name}</span>
    ) : (
      <div className="space-y-1">
        {teamPicker(r)}
        {needsPick(r) && !picks[String(r.row)] && (
          <p className="text-xs text-red-400">
            {r.status === "ambiguous" ? t("sheet.ambiguous") : t("sheet.notMatched")}
          </p>
        )}
      </div>
    );

  const rowErrors = (r: SheetTeam) =>
    r.errors.length > 0 && (
      <ul className="mt-1 space-y-0.5 text-xs text-red-400">
        {r.errors.map((e, i) => (
          <li key={i}>{serverMessage(e)}</li>
        ))}
      </ul>
    );

  return (
    <>
      {/* ── entry point: a filled surface, never an outlined box (design rule) ── */}
      <div className="space-y-3 rounded-md bg-muted/30 p-4">
        <div className="space-y-0.5">
          <p className="flex items-center gap-2 text-sm font-medium">
            {t("sheet.title")}
            <NewBadge since={LIVE_SINCE} />
          </p>
          <p className="text-xs text-muted-foreground">{t("sheet.description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={downloadSample} disabled={busy !== null}>
            {busy === "sample" && <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />}
            {t("sheet.downloadSample")}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              reset();
              setOpen(true);
            }}
          >
            {t("sheet.open")}
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={(v) => (busy === "save" ? null : setOpen(v))}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {groupName ? t("sheet.dialogTitleGroup", { group: groupName }) : t("sheet.dialogTitle")}
            </DialogTitle>
            <DialogDescription>{t("sheet.dialogDescription")}</DialogDescription>
          </DialogHeader>

          {/* Where you are: three short bars, filled up to the current step. */}
          <div className="flex gap-1.5" aria-hidden="true">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`h-1 flex-1 rounded-full ${n <= step ? "bg-primary" : "bg-muted"}`}
              />
            ))}
          </div>

          {problem && (
            <p role="alert" className="rounded-md bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {problem}
            </p>
          )}

          {/* ── step 1: template and file ── */}
          {step === 1 && (
            <div className="space-y-3">
              <div className="space-y-3 rounded-md bg-muted/40 p-4">
                <div>
                  <p className="text-sm font-medium">{t("sheet.step1Title")}</p>
                  <p className="text-xs text-muted-foreground">{t("sheet.step1Help")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={downloadTemplate} disabled={busy !== null}>
                    {busy === "template" && (
                      <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                    )}
                    {t("sheet.downloadTemplate")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={downloadSample} disabled={busy !== null}>
                    {t("sheet.downloadSample")}
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/40 p-4">
                <div>
                  <p className="text-sm font-medium">{t("sheet.step2Title")}</p>
                  <p className="text-xs text-muted-foreground">{file ? file.name : t("sheet.fileHelp")}</p>
                </div>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="sr-only"
                  onChange={(e) => onFileChosen(e.target.files?.[0])}
                />
                <Button size="sm" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
                  {busy === "read" && <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />}
                  {busy === "read" ? t("sheet.reading") : t("sheet.chooseFile")}
                </Button>
              </div>
            </div>
          )}

          {/* ── step 2: preview, nothing saved yet ── */}
          {step === 2 && preview && (
            <div className="space-y-3">
              <p className="rounded-md bg-muted/40 px-3 py-2 text-xs">
                {t("sheet.summary", { rows: rows.length, matched: matchedCount, maps: mapNumbers.length })}
                {pickCount > 0 && <> {t("sheet.summaryPick", { count: pickCount })}</>}
              </p>
              {mapErrors.map((e, i) => (
                <p key={`e${i}`} className="rounded-md bg-red-500/10 px-3 py-2 text-xs text-red-400">
                  {serverMessage(e)}
                </p>
              ))}
              {notes.map((w, i) => (
                <p
                  key={`w${i}`}
                  className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400"
                >
                  {serverMessage(w)}
                </p>
              ))}
              {preview.unknown_columns.length > 0 && (
                <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
                  {t("sheet.unknownColumns", { columns: preview.unknown_columns.join(", ") })}
                </p>
              )}

              {/* Wide screens: one table. Zebra rows, no lines between them. */}
              <div className="hidden overflow-x-auto rounded-md md:block">
                <Table className="text-xs">
                  <TableHeader className="[&_tr]:border-b-0">
                    <TableRow className="border-b-0 bg-muted/50 hover:bg-muted/50">
                      <TableHead className="h-10 p-2 text-foreground">{t("sheet.colSheetName")}</TableHead>
                      <TableHead className="h-10 p-2 text-foreground">{t("sheet.colSiteTeam")}</TableHead>
                      {mapNumbers.map((n) => (
                        <TableHead key={n} className="h-10 p-2 text-foreground">
                          {t("sheet.colMatch", { number: n })}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.row} className="border-b-0 even:bg-muted/20">
                        <TableCell className="p-2 align-top">
                          {r.sheet_name}
                          {rowErrors(r)}
                        </TableCell>
                        <TableCell className="p-2 align-top">{siteTeam(r)}</TableCell>
                        {mapNumbers.map((n) => (
                          <TableCell key={n} className="p-2 align-top tabular-nums">
                            {cell(r, n)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Phones: one card per row, the same facts stacked. */}
              <div className="space-y-2 md:hidden">
                {rows.map((r) => (
                  <div key={r.row} className="space-y-2 rounded-md bg-muted/40 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium">{r.sheet_name}</span>
                      <span
                        className={`shrink-0 text-xs ${r.tournament_team_id ? "text-primary" : "text-red-400"}`}
                      >
                        {r.tournament_team_id ? t("sheet.matched") : t("sheet.notMatched")}
                      </span>
                    </div>
                    {r.status === "matched" ? (
                      <p className="text-xs text-muted-foreground">{r.team_name}</p>
                    ) : (
                      teamPicker(r)
                    )}
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {mapNumbers.map((n) => (
                        <div key={n}>
                          <span className="text-muted-foreground">{t("sheet.colMatch", { number: n })}</span>
                          <br />
                          <span className="tabular-nums">{cell(r, n)}</span>
                        </div>
                      ))}
                    </div>
                    {rowErrors(r)}
                  </div>
                ))}
              </div>

              <p className="text-xs text-muted-foreground">{t("sheet.cellHelp")}</p>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <Button variant="ghost" onClick={reset} disabled={busy !== null}>
                  {t("sheet.chooseAnother")}
                </Button>
                <Button onClick={onConfirm} disabled={!preview.ok || busy !== null}>
                  {(busy === "save" || busy === "pick") && (
                    <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                  )}
                  {t("sheet.confirm", { count: mapNumbers.length })}
                </Button>
              </div>
            </div>
          )}

          {/* ── step 3: saved ── */}
          {step === 3 && (
            <div className="space-y-3">
              <p className="rounded-md bg-primary/10 px-3 py-2 text-sm">
                {groupName
                  ? t("sheet.doneGroup", { count: savedCount, group: groupName })
                  : t("sheet.done", { count: savedCount })}
              </p>
              <div className="flex justify-end">
                <Button onClick={() => setOpen(false)}>{t("sheet.close")}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
