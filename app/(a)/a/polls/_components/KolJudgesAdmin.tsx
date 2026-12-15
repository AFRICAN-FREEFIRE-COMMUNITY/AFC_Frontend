"use client";

/**
 * app/(a)/a/polls/_components/KolJudgesAdmin.tsx - the "Judges" tab of /a/polls: the KOL Awards judges' vote, admin
 * side (owner, 11 Dec 2026, AFC inbox #671). AFC poll admins, and Garena's KOL admins (role kol_admin) on an edition
 * that has a creators' round: the same gate as the Nominations tab (AFC-B kol_nominations._admin_edition).
 *
 * WHAT AN ADMIN DOES HERE (design: WEBSITE/tasks/kol-judges-design-2026-12-11.md, section 6.3)
 *   1. Pick the KOL edition, set the judging open and close times, "Set up judging" (idempotent on the server:
 *      AFC-B afc_polls/kol_judging.py ensure_judging_round). The server refuses an opening date until every award
 *      has exactly five nominees.
 *   2. NOMINEES per award: five creators of the edition, searched by name or @handle (the Nominations tab's list,
 *      kolNominationsAdminApi.get), saved per award (setNominees). Somebody never on the list nor written in is
 *      added by TikTok handle (addCandidate: the creators' round's own write-in, the one way a candidate is made).
 *      "Edit name" makes a nominee's name match Garena's posts (kolNominationsAdminApi.rename: one name, every page).
 *      "Add photo" sets the creator's one photo (kolNominationsAdminApi.setPhoto / removePhoto), shown beside the
 *      name on the judges' ballot in every award they are in; a photo can change even after judging opens.
 *      Locked once judging opens, so a ranking never points at a removed nominee.
 *   3. JUDGES: add (name, email, WhatsApp), make a code, copy the code or the ready message (read back from the
 *      server's sealed copy, never kept in the page), email the invitation (the creators' paced sender), switch a
 *      judge off (their code stops and their ranking leaves the results). Progress per judge: not started, or Counts
 *      with how many awards are fully ranked (every place a judge fills counts, #674).
 *   4. RESULTS per award, over the judges who ranked in it: place (equal points share one), points (5 / 4 / 3 / 2 / 1),
 *      times ranked 1st, average place, score out of 30; each judge's ranking (admins only); the CSV for Garena.
 *
 * The numbers (points per place, the 30) come from the server's answer (`points`, `panel_share`), never from here.
 * CALLS: lib/kolJudging.ts kolJudgingAdminApi and lib/kolNominations.ts (get, rename, setPhoto, removePhoto). Mounted by
 * app/(a)/a/polls/page.tsx in both the poll admins' tabs and the KOL admins' tabs.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import axios from "axios";

import { FullLoader } from "@/components/Loader";
import { LocalTime } from "@/components/LocalTime";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fuzzyFilter } from "@/lib/fuzzyMatch";
import { formatNumber } from "@/lib/i18n/number";
import { isoToLocalInput, localInputToIso } from "@/lib/i18n/time";
import { kolJudgingAdminApi, type JudgingAdmin, type JudgingAdminJudge } from "@/lib/kolJudging";
import { kolNominationsAdminApi, type NominationAdminCreator } from "@/lib/kolNominations";
import type { AwardsEdition } from "@/lib/polls";

const CONFIRM_MS = 8000;
// While any invitation is still on its way, the tab reads the round again this often (the Nominations tab's pace).
const SENDING_POLL_MS = 4000;
const SEARCH_ROWS = 6;

type Person = { creator_id: number; name: string; handle: string };

/** Save a Blob as a file the browser downloads. */
function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function KolJudgesAdmin({ editions }: { editions: Pick<AwardsEdition, "slug" | "title" | "theme">[] }) {
  const t = useTranslations("adminPolls");
  // The awards' explanations live with the creators' ballot (one text for every page).
  const tk = useTranslations("awardsKol");
  const kol = useMemo(() => editions.filter((e) => e.theme === "detty-royale"), [editions]);
  const [slug, setSlug] = useState(kol[0]?.slug || "");
  const [data, setData] = useState<JudgingAdmin | null>(null);
  const [creators, setCreators] = useState<NominationAdminCreator[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opensAt, setOpensAt] = useState("");
  const [closesAt, setClosesAt] = useState("");
  // Nominee drafts per award (question_id -> people), set when an admin changes an award and cleared on save.
  const [drafts, setDrafts] = useState<Record<number, Person[]>>({});
  const [queries, setQueries] = useState<Record<number, string>>({});
  const [addingFor, setAddingFor] = useState<number | null>(null);
  const [addHandle, setAddHandle] = useState("");
  const [addName, setAddName] = useState("");
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameText, setRenameText] = useState("");
  // Judges: the add form, the row being edited, and the row waiting for "New code"'s second press.
  const [judgeName, setJudgeName] = useState("");
  const [judgeEmail, setJudgeEmail] = useState("");
  const [judgeWhatsapp, setJudgeWhatsapp] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editWhatsapp, setEditWhatsapp] = useState("");
  const [confirmingCode, setConfirmingCode] = useState<number | null>(null);

  // The refusals of these endpoints, translated (adminPolls.kolJudge.errors), else the server's own sentence.
  const refusal = useCallback(
    (err: unknown) => {
      if (axios.isAxiosError(err)) {
        const body = err.response?.data as { code?: string; message?: string } | Blob | undefined;
        const code = body && !(body instanceof Blob) ? body.code : undefined;
        if (code && t.has(`kolJudge.errors.${code}`)) return t(`kolJudge.errors.${code}`);
        if (body && !(body instanceof Blob) && body.message) return body.message;
      }
      return t("kolJudge.failed");
    },
    [t],
  );

  const show = useCallback((next: JudgingAdmin) => {
    setData(next);
    setOpensAt(isoToLocalInput(next.round?.opens_at));
    setClosesAt(isoToLocalInput(next.round?.closes_at));
  }, []);

  const load = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    try {
      // The judging round, and the edition's creators for the nominee picker (the Nominations tab's list).
      const [judging, round] = await Promise.all([
        kolJudgingAdminApi.get(slug),
        kolNominationsAdminApi.get(slug).catch(() => null),
      ]);
      show(judging);
      setCreators(round?.creators ?? []);
    } catch (err) {
      toast.error(refusal(err));
    } finally {
      setLoading(false);
    }
  }, [slug, refusal, show]);

  useEffect(() => {
    setDrafts({});
    void load();
  }, [load]);

  // While an invitation is still on its way, read the round again so each row turns to sent or not sent.
  const sendingNow = (data?.judges ?? []).some((j) => j.last_email?.status === "queued");
  useEffect(() => {
    if (!sendingNow) return;
    const id = setInterval(() => {
      kolJudgingAdminApi.get(slug).then(setData).catch(() => undefined);
    }, SENDING_POLL_MS);
    return () => clearInterval(id);
  }, [sendingNow, slug]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast.error(refusal(err));
    } finally {
      setBusy(false);
    }
  };

  // ── 1. dates ──
  const saveDates = () =>
    run(async () => {
      show(await kolJudgingAdminApi.setUp(slug, { opens_at: localInputToIso(opensAt), closes_at: localInputToIso(closesAt) }));
      toast.success(t("kolJudge.datesSaved"));
    });

  // ── 2. nominees ──
  const locked = data?.round ? data.round.state !== "not_open" : false;
  const people = useMemo(
    () => creators.filter((c) => c.active).map((c) => ({ creator_id: c.creator_id, name: c.name, handle: c.handle })),
    [creators],
  );
  const current = (award: JudgingAdmin["awards"][number]): Person[] =>
    drafts[award.question_id] ?? award.nominees.map((n) => ({ creator_id: n.creator_id, name: n.name, handle: n.handle }));
  const setDraft = (questionId: number, next: Person[]) => setDrafts((d) => ({ ...d, [questionId]: next }));

  const saveNominees = (award: JudgingAdmin["awards"][number]) =>
    run(async () => {
      show(await kolJudgingAdminApi.setNominees(slug, award.question_id, current(award).map((p) => p.creator_id)));
      setDrafts((d) => {
        const next = { ...d };
        delete next[award.question_id];
        return next;
      });
      toast.success(t("kolJudge.nomineesSaved", { award: award.name }));
    });

  const addCandidate = (award: JudgingAdmin["awards"][number]) =>
    run(async () => {
      const found = await kolJudgingAdminApi.addCandidate(slug, addHandle, addName);
      toast.success(found.created ? t("kolJudge.candidateAdded", { name: found.name }) : t("kolJudge.candidateFound", { name: found.name }));
      const list = current(award);
      if (!list.some((p) => p.creator_id === found.creator_id) && list.length < 5) {
        setDraft(award.question_id, [...list, { creator_id: found.creator_id, name: found.name, handle: found.handle }]);
      }
      setAddingFor(null);
      setAddHandle("");
      setAddName("");
      const round = await kolNominationsAdminApi.get(slug).catch(() => null);
      if (round) setCreators(round.creators);
    });

  const rename = (person: Person) =>
    run(async () => {
      const out = await kolNominationsAdminApi.rename(slug, person.creator_id, renameText);
      toast.success(t("kolJudge.renamed", { name: out.name }));
      setRenaming(null);
      // the new name shows in every draft too
      setDrafts((d) =>
        Object.fromEntries(
          Object.entries(d).map(([k, list]) => [k, list.map((p) => (p.creator_id === person.creator_id ? { ...p, name: out.name } : p))]),
        ),
      );
      await load();
    });

  // A creator's photo, as the server answers it on any award they are nominated in ("" when none).
  const photoOf = useMemo(() => {
    const photos = new Map<number, string>();
    for (const award of data?.awards ?? []) for (const n of award.nominees) if (n.photo) photos.set(n.creator_id, n.photo);
    return photos;
  }, [data]);

  const savePhoto = (person: Person, file: File) =>
    run(async () => {
      await kolNominationsAdminApi.setPhoto(slug, person.creator_id, file);
      toast.success(t("kolJudge.photoSaved", { name: person.name }));
      await load();
    });

  const removePhoto = (person: Person) =>
    run(async () => {
      await kolNominationsAdminApi.removePhoto(slug, person.creator_id);
      toast.success(t("kolJudge.photoRemoved", { name: person.name }));
      await load();
    });

  // ── 3. judges ──
  const addJudge = () =>
    run(async () => {
      show(await kolJudgingAdminApi.addJudge(slug, { name: judgeName, email: judgeEmail, whatsapp: judgeWhatsapp }));
      toast.success(t("kolJudge.judgeAdded", { name: judgeName.trim() }));
      setJudgeName("");
      setJudgeEmail("");
      setJudgeWhatsapp("");
    });

  const saveJudge = (judge: JudgingAdminJudge) =>
    run(async () => {
      show(await kolJudgingAdminApi.updateJudge(slug, judge.judge_id, { name: editName, email: editEmail, whatsapp: editWhatsapp }));
      toast.success(t("kolJudge.judgeSaved", { name: editName.trim() }));
      setEditing(null);
    });

  const setActive = (judge: JudgingAdminJudge, active: boolean) =>
    run(async () => {
      show(await kolJudgingAdminApi.updateJudge(slug, judge.judge_id, { active }));
      toast.success(active ? t("kolJudge.switchedOn", { name: judge.name }) : t("kolJudge.switchedOff", { name: judge.name }));
    });

  const makeCode = (judge: JudgingAdminJudge) => {
    // Two presses when the judge already has a code: a new one stops the old, which they may already hold.
    if (judge.code_id && confirmingCode !== judge.judge_id) {
      setConfirmingCode(judge.judge_id);
      setTimeout(() => setConfirmingCode((c) => (c === judge.judge_id ? null : c)), CONFIRM_MS);
      return;
    }
    // Not copied here: a clipboard write outside the press itself can wait on a browser prompt and hold the tab busy.
    // "Copy code" and "Copy message" read it back (readCode) when the admin wants it.
    void run(async () => {
      await kolJudgingAdminApi.newCode(slug, judge.judge_id);
      toast.success(t("kolJudge.codeMade", { name: judge.name }));
      setConfirmingCode(null);
      show(await kolJudgingAdminApi.get(slug));
    });
  };

  const copy = async (judge: JudgingAdminJudge, what: "code" | "message") => {
    try {
      const out = await kolJudgingAdminApi.readCode(slug, judge.judge_id);
      await navigator.clipboard.writeText(what === "code" ? out.code : out.message);
      toast.success(t("kolJudge.copied"));
    } catch (err) {
      toast.error(axios.isAxiosError(err) ? refusal(err) : t("kolJudge.copyFailed"));
    }
  };

  const emailInvitation = (judge: JudgingAdminJudge) =>
    run(async () => {
      const out = await kolJudgingAdminApi.sendEmails(slug, [judge.judge_id]);
      const parts = [t("kolJudge.emailQueued", { n: out.queued })];
      if (out.no_email) parts.push(t("kolJudge.emailNoAddress", { n: out.no_email }));
      if (out.not_active) parts.push(t("kolJudge.emailNotActive", { n: out.not_active }));
      if (out.already_sending) parts.push(t("kolJudge.emailAlready", { n: out.already_sending }));
      (out.queued ? toast.success : toast.info)(parts.join(" "));
      show(await kolJudgingAdminApi.get(slug));
    });

  const downloadCsv = () =>
    run(async () => {
      saveFile(await kolJudgingAdminApi.resultsCsv(slug), `kol-judging-${slug}.csv`);
    });

  if (kol.length === 0) return <p className="text-sm text-muted-foreground">{t("kolJudge.noEdition")}</p>;

  const share = data?.panel_share ?? 0;
  const awardTotal = data?.awards.length ?? 0;
  const nomineeName = new Map<number, string>();
  for (const award of data?.awards ?? []) for (const n of award.nominees) nomineeName.set(n.nominee_id, n.name);
  const ranked = (data?.judges ?? []).filter((j) => Object.values(j.ranks).some((ids) => ids.length > 0));

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted-foreground">{t("kolJudge.intro")}</p>

      <div className="max-w-sm space-y-2">
        <Label>{t("kolJudge.pickEdition")}</Label>
        <Select value={slug} onValueChange={setSlug}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {kol.map((edition) => (
              <SelectItem key={edition.slug} value={edition.slug}>
                {edition.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading && !data && <FullLoader />}

      {data && (
        <>
          {/* ── 1. dates ── */}
          <Card className="bg-card rounded-md py-6 shadow-sm">
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-foreground">{t("kolJudge.datesTitle")}</h3>
                {data.round && (
                  <Badge variant="outline" className="rounded-full px-2 py-0.5 text-xs">
                    {t(`kolJudge.state.${data.round.state}`)}
                  </Badge>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="kol-jdg-opens">{t("kolJudge.opensAt")}</Label>
                  <Input id="kol-jdg-opens" type="datetime-local" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="kol-jdg-closes">{t("kolJudge.closesAt")}</Label>
                  <Input id="kol-jdg-closes" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
                </div>
              </div>
              <Button onClick={() => void saveDates()} disabled={busy}>
                {data.round ? t("kolJudge.saveDates") : t("kolJudge.setUp")}
              </Button>
              <p className="text-xs text-muted-foreground">{t("kolJudge.datesNote")}</p>
            </CardContent>
          </Card>

          {/* ── 2. nominees ── */}
          {data.round && (
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-foreground">{t("kolJudge.nomineesTitle")}</h3>
              <p className="max-w-3xl text-xs text-muted-foreground">{locked ? t("kolJudge.locked") : t("kolJudge.nomineesNote")}</p>
              <p className="max-w-3xl text-xs text-muted-foreground">{t("kolJudge.photoNote")}</p>
              {creators.length === 0 && !locked && <p className="text-sm text-muted-foreground">{t("kolJudge.noCreators")}</p>}
              <div className="grid gap-3 lg:grid-cols-2">
                {data.awards.map((award) => {
                  const list = current(award);
                  const dirty = drafts[award.question_id] !== undefined;
                  const query = queries[award.question_id] ?? "";
                  const taken = new Set(list.map((p) => p.creator_id));
                  const matches = query.trim()
                    ? fuzzyFilter(people.filter((p) => !taken.has(p.creator_id)), query, (p) => [p.name, p.handle]).slice(0, SEARCH_ROWS)
                    : [];
                  return (
                    <div key={award.question_id} className="min-w-0 space-y-3 rounded-md bg-muted/40 p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground">{award.name}</p>
                        <span className={`text-xs tabular-nums ${list.length === 5 ? "text-primary" : "text-muted-foreground"}`}>
                          {t("kolJudge.nomineeCount", { n: list.length })}
                        </span>
                      </div>
                      {award.key && tk.has(`nominate.awardHelp.${award.key}`) && (
                        <p className="text-xs text-muted-foreground">{tk(`nominate.awardHelp.${award.key}`)}</p>
                      )}
                      <ul className="space-y-1">
                        {list.map((p) => (
                          <li key={p.creator_id} className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 px-2 py-1.5 text-xs">
                            {renaming === p.creator_id ? (
                              <>
                                <Input
                                  className="h-8 max-w-56 text-xs"
                                  value={renameText}
                                  onChange={(e) => setRenameText(e.target.value)}
                                  aria-label={t("kolJudge.editName")}
                                  maxLength={60}
                                />
                                <Button size="sm" onClick={() => void rename(p)} disabled={busy || !renameText.trim()}>
                                  {t("kolJudge.nameSave")}
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setRenaming(null)} disabled={busy}>
                                  {t("kolJudge.cancel")}
                                </Button>
                              </>
                            ) : (
                              <>
                                {photoOf.get(p.creator_id) ? (
                                  // eslint-disable-next-line @next/next/no-img-element -- API-host media, not in the next/image allow-list
                                  <img
                                    src={photoOf.get(p.creator_id)}
                                    alt={t("kolJudge.photoOf", { name: p.name })}
                                    width={32}
                                    height={32}
                                    className="size-8 shrink-0 rounded-full object-cover"
                                  />
                                ) : (
                                  <span aria-hidden="true" className="size-8 shrink-0 rounded-full bg-muted" />
                                )}
                                <span className="min-w-0 flex-1">
                                  <span className="font-medium text-foreground">{p.name}</span>{" "}
                                  <span className="text-muted-foreground">@{p.handle}</span>
                                </span>
                                {/* A real file input inside a label per row: the label opens the picker, the input keeps
                                    the keyboard path (Tab, then Enter) and its focus shows as the label's fill. */}
                                <Button
                                  asChild
                                  size="sm"
                                  variant="ghost"
                                  className={`h-8 cursor-pointer has-[:focus-visible]:bg-accent has-[:focus-visible]:text-accent-foreground ${busy ? "pointer-events-none opacity-50" : ""}`}
                                >
                                  <label>
                                    {photoOf.get(p.creator_id) ? t("kolJudge.changePhoto") : t("kolJudge.addPhoto")}
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                                      className="sr-only"
                                      disabled={busy}
                                      aria-label={t("kolJudge.photoOf", { name: p.name })}
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = "";
                                        if (file) void savePhoto(p, file);
                                      }}
                                    />
                                  </label>
                                </Button>
                                {photoOf.get(p.creator_id) && (
                                  <Button size="sm" variant="ghost" className="h-8" onClick={() => void removePhoto(p)} disabled={busy}>
                                    {t("kolJudge.removePhoto")}
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8"
                                  onClick={() => {
                                    setRenaming(p.creator_id);
                                    setRenameText(p.name);
                                  }}
                                  disabled={busy}
                                >
                                  {t("kolJudge.editName")}
                                </Button>
                                {!locked && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8"
                                    onClick={() => setDraft(award.question_id, list.filter((x) => x.creator_id !== p.creator_id))}
                                    aria-label={t("kolJudge.removeNominee", { name: p.name })}
                                  >
                                    {String.fromCharCode(215)}
                                  </Button>
                                )}
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                      {!locked && (
                        <>
                          {list.length < 5 ? (
                            <Input
                              type="search"
                              value={query}
                              onChange={(e) => setQueries((q) => ({ ...q, [award.question_id]: e.target.value }))}
                              placeholder={t("kolJudge.searchCreators")}
                              aria-label={t("kolJudge.searchCreators")}
                              className="h-9"
                            />
                          ) : (
                            <p className="text-xs text-muted-foreground">{t("kolJudge.full")}</p>
                          )}
                          {matches.length > 0 && (
                            <ul className="space-y-1">
                              {matches.map((p) => (
                                <li key={p.creator_id}>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-9 w-full justify-start"
                                    onClick={() => {
                                      setDraft(award.question_id, [...list, p]);
                                      setQueries((q) => ({ ...q, [award.question_id]: "" }));
                                    }}
                                    aria-label={t("kolJudge.addNominee", { name: p.name })}
                                  >
                                    <span className="truncate">
                                      {p.name} <span className="text-muted-foreground">@{p.handle}</span>
                                    </span>
                                  </Button>
                                </li>
                              ))}
                            </ul>
                          )}
                          {query.trim() && matches.length === 0 && list.length < 5 && (
                            <p className="text-xs text-muted-foreground">{t("kolJudge.noCreatorMatch", { q: query.trim() })}</p>
                          )}
                          {list.length < 5 && addingFor !== award.question_id && (
                            <button
                              type="button"
                              className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                              onClick={() => {
                                setAddingFor(award.question_id);
                                setAddHandle(query.trim());
                                setAddName("");
                              }}
                            >
                              {t("kolJudge.notListedOpen")}
                            </button>
                          )}
                          {addingFor === award.question_id && (
                            <div className="grid gap-2 rounded-md bg-background/60 p-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                              <Input
                                className="h-9 text-xs"
                                value={addHandle}
                                onChange={(e) => setAddHandle(e.target.value)}
                                placeholder="@handle"
                                aria-label={t("kolJudge.handleLabel")}
                                autoCapitalize="none"
                                spellCheck={false}
                              />
                              <Input
                                className="h-9 text-xs"
                                value={addName}
                                onChange={(e) => setAddName(e.target.value)}
                                placeholder={t("kolJudge.nameLabel")}
                                aria-label={t("kolJudge.nameLabel")}
                                maxLength={60}
                              />
                              <Button size="sm" className="h-9" onClick={() => void addCandidate(award)} disabled={busy || !addHandle.trim()}>
                                {t("kolJudge.addCandidate")}
                              </Button>
                              <Button size="sm" variant="outline" className="h-9" onClick={() => setAddingFor(null)} disabled={busy}>
                                {t("kolJudge.cancel")}
                              </Button>
                            </div>
                          )}
                          {dirty && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button size="sm" onClick={() => void saveNominees(award)} disabled={busy}>
                                {t("kolJudge.saveNominees")}
                              </Button>
                              <span className="text-xs text-gold">{t("kolJudge.unsaved")}</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── 3. judges ── */}
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-foreground">{t("kolJudge.judgesTitle")}</h3>
            <div className="space-y-2 rounded-md bg-muted/40 p-3">
              <p className="text-sm font-medium text-foreground">{t("kolJudge.addJudgeTitle")}</p>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <Input value={judgeName} onChange={(e) => setJudgeName(e.target.value)} placeholder={t("kolJudge.judgeName")} aria-label={t("kolJudge.judgeName")} maxLength={120} />
                <Input type="email" value={judgeEmail} onChange={(e) => setJudgeEmail(e.target.value)} placeholder={t("kolJudge.judgeEmail")} aria-label={t("kolJudge.judgeEmail")} />
                <Input type="tel" value={judgeWhatsapp} onChange={(e) => setJudgeWhatsapp(e.target.value)} placeholder={t("kolJudge.judgeWhatsapp")} aria-label={t("kolJudge.judgeWhatsapp")} />
                <Button onClick={() => void addJudge()} disabled={busy || !judgeName.trim()}>
                  {t("kolJudge.addJudge")}
                </Button>
              </div>
            </div>
            {data.judges.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("kolJudge.noJudges")}</p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="h-10">
                      <TableHead className="text-foreground">{t("kolJudge.colJudge")}</TableHead>
                      <TableHead className="text-foreground">{t("kolJudge.colProgress")}</TableHead>
                      <TableHead className="text-foreground">{t("kolJudge.colLastUsed")}</TableHead>
                      <TableHead className="text-foreground">{t("kolJudge.colEmailed")}</TableHead>
                      <TableHead className="text-foreground">{t("kolJudge.colOn")}</TableHead>
                      <TableHead className="text-foreground" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.judges.map((j) => (
                      <TableRow key={j.judge_id} className={j.active ? "" : "opacity-60"}>
                        <TableCell className="min-w-48 p-2">
                          {editing === j.judge_id ? (
                            <div className="space-y-1">
                              <Input className="h-8 text-xs" value={editName} onChange={(e) => setEditName(e.target.value)} aria-label={t("kolJudge.judgeName")} maxLength={120} />
                              <Input className="h-8 text-xs" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} aria-label={t("kolJudge.judgeEmail")} placeholder={t("kolJudge.judgeEmail")} />
                              <Input className="h-8 text-xs" type="tel" value={editWhatsapp} onChange={(e) => setEditWhatsapp(e.target.value)} aria-label={t("kolJudge.judgeWhatsapp")} placeholder="+234 801 234 5678" />
                              <div className="flex gap-1">
                                <Button size="sm" onClick={() => void saveJudge(j)} disabled={busy || !editName.trim()}>
                                  {t("kolJudge.save")}
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setEditing(null)} disabled={busy}>
                                  {t("kolJudge.cancel")}
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <span className="font-medium text-foreground">{j.name}</span>
                              <span className="block text-muted-foreground">{j.email || t("kolJudge.noEmail")}</span>
                              {j.whatsapp && <span className="block text-muted-foreground">{j.whatsapp}</span>}
                              <button
                                type="button"
                                className="mt-1 text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                onClick={() => {
                                  setEditing(j.judge_id);
                                  setEditName(j.name);
                                  setEditEmail(j.email);
                                  setEditWhatsapp(j.whatsapp);
                                }}
                              >
                                {t("kolJudge.edit")}
                              </button>
                            </>
                          )}
                        </TableCell>
                        <TableCell className="p-2">
                          {j.counts || Object.values(j.ranks).some((ids) => ids.length) ? (
                            <span className="flex flex-wrap items-center gap-2">
                              {/* a switched-off judge has a ranking that does not count */}
                              {j.counts && (
                                <Badge variant="outline" className="rounded-full px-2 py-0.5 text-xs text-primary">{t("kolJudge.counts")}</Badge>
                              )}
                              {t("kolJudge.awardsDone", { done: j.awards_done, total: awardTotal })}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">{t("kolJudge.notStarted")}</span>
                          )}
                        </TableCell>
                        <TableCell className="p-2">
                          {j.last_used_at ? <LocalTime value={j.last_used_at} mode="relative" /> : <span className="text-muted-foreground">{t("kolJudge.never")}</span>}
                        </TableCell>
                        <TableCell className="p-2">
                          {j.last_email ? (
                            <span className={j.last_email.status === "failed" ? "text-destructive" : j.last_email.status === "sent" ? "text-primary" : "text-muted-foreground"}>
                              {t(`kolJudge.email${j.last_email.status === "queued" ? "Sending" : j.last_email.status === "sent" ? "Sent" : "Failed"}`)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">{j.code_id ? "" : t("kolJudge.noCode")}</span>
                          )}
                        </TableCell>
                        <TableCell className="p-2">
                          <Switch checked={j.active} onCheckedChange={(v) => void setActive(j, v)} disabled={busy} aria-label={t("kolJudge.colOn")} />
                        </TableCell>
                        <TableCell className="p-2">
                          {j.active && (
                            <div className="flex flex-wrap gap-1">
                              <Button size="sm" variant={j.code_id ? "outline" : "default"} onClick={() => makeCode(j)} disabled={busy}>
                                {confirmingCode === j.judge_id ? t("kolJudge.confirmNewCode") : j.code_id ? t("kolJudge.newCode") : t("kolJudge.makeCode")}
                              </Button>
                              {j.code_id && (
                                <>
                                  <Button size="sm" variant="outline" onClick={() => void copy(j, "code")}>
                                    {t("kolJudge.copyCode")}
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => void copy(j, "message")}>
                                    {t("kolJudge.copyMessage")}
                                  </Button>
                                </>
                              )}
                              {j.email && (
                                <Button size="sm" variant="outline" onClick={() => void emailInvitation(j)} disabled={busy}>
                                  {t("kolJudge.emailCode")}
                                </Button>
                              )}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* ── 4. results ── */}
          {data.round && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-foreground">{t("kolJudge.resultsTitle")}</h3>
                <Button size="sm" variant="outline" onClick={() => void downloadCsv()} disabled={busy}>
                  {t("kolJudge.download")}
                </Button>
              </div>
              <p className="max-w-3xl text-xs text-muted-foreground">{t("kolJudge.resultsNote", { n: data.counted, share })}</p>
              <div className="grid gap-3 lg:grid-cols-2">
                {data.results.map((award) => (
                  <Card key={award.question_id} className="min-w-0 bg-card rounded-md py-6 shadow-sm">
                    <CardContent className="space-y-2">
                      <p className="text-sm font-semibold text-foreground">{award.name}</p>
                      <p className="text-xs text-muted-foreground">{t("kolJudge.awardJudges", { n: award.judges })}</p>
                      <div className="overflow-x-auto">
                        <Table className="text-xs">
                          <TableHeader>
                            <TableRow className="h-10">
                              <TableHead className="text-foreground">{t("kolJudge.colPlace")}</TableHead>
                              <TableHead className="text-foreground">{t("kolJudge.colNominee")}</TableHead>
                              <TableHead className="text-right text-foreground">{t("kolJudge.colPoints")}</TableHead>
                              <TableHead className="text-right text-foreground">{t("kolJudge.colFirsts")}</TableHead>
                              <TableHead className="text-right text-foreground">{t("kolJudge.colAverage")}</TableHead>
                              <TableHead className="text-right text-foreground">{t("kolJudge.colScore", { share })}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {award.nominees.map((row) => (
                              <TableRow key={row.nominee_id}>
                                <TableCell className="p-2 font-semibold tabular-nums text-foreground">
                                  {/* no place before anybody ranked here: five 0-point nominees are not five firsts */}
                                  {award.judges > 0 ? `#${row.place}` : ""}
                                </TableCell>
                                <TableCell className="p-2">
                                  <span className="font-medium text-foreground">{row.name}</span>
                                  <span className="block text-muted-foreground">@{row.handle}</span>
                                </TableCell>
                                <TableCell className="p-2 text-right tabular-nums">{formatNumber(row.points)}</TableCell>
                                <TableCell className="p-2 text-right tabular-nums">{formatNumber(row.firsts)}</TableCell>
                                <TableCell className="p-2 text-right tabular-nums">
                                  {row.average_place === null ? "" : formatNumber(row.average_place)}
                                </TableCell>
                                <TableCell className="p-2 text-right font-semibold tabular-nums text-primary">{formatNumber(row.panel_score)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              <h3 className="pt-2 text-base font-semibold text-foreground">{t("kolJudge.rankingsTitle")}</h3>
              <p className="text-xs text-muted-foreground">{t("kolJudge.rankingsNote")}</p>
              {ranked.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("kolJudge.noRankings")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="h-10">
                        <TableHead className="text-foreground">{t("kolJudge.colJudge")}</TableHead>
                        {data.awards.map((a) => (
                          <TableHead key={a.question_id} className="min-w-36 text-foreground">{a.name}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ranked.map((j) => (
                        <TableRow key={j.judge_id}>
                          <TableCell className="p-2 align-top">
                            <span className="font-medium text-foreground">{j.name}</span>
                            <span className="block text-muted-foreground">{t("kolJudge.awardsDone", { done: j.awards_done, total: awardTotal })}</span>
                          </TableCell>
                          {data.awards.map((a) => (
                            <TableCell key={a.question_id} className="p-2 align-top">
                              <ol className="space-y-0.5">
                                {(j.ranks[String(a.question_id)] ?? []).map((id, i) => (
                                  <li key={id} className="tabular-nums">
                                    <span className="text-muted-foreground">{i + 1}.</span> {nomineeName.get(id) ?? ""}
                                  </li>
                                ))}
                              </ol>
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
