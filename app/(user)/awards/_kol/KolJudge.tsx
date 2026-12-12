"use client";

/**
 * app/(user)/awards/_kol/KolJudge.tsx - a KOL Awards judge's ranking (AFC inbox #671, owner 11 Dec 2026). Mounted by
 * app/(user)/awards/[edition]/judge/page.tsx.
 *
 * WHO GETS IN: the judges of the panel (five, blind), each with a personal code (KOL-XXXX-XXXX) sent by email or
 * WhatsApp from the Judges tab. The link carries the code after "#", so it never reaches a server log or a referrer,
 * exactly as the creators' ballot does (KolNominate.tsx):
 *   1. on load, a code in the hash is read and the hash is STRIPPED from the address bar before anything else;
 *   2. the code is posted once to the door (lib/kolJudging openWithCode), which answers the ranking and sets an
 *      http-only cookie this page never sees;
 *   3. without a code in the hash, the page asks the cookie (getBallot); a 401 shows the code box.
 *
 * THE RANKING: six awards, each judge places all five nominees 1st to 5th (KolJudgeAward). Nothing is ranked until
 * the judge places it. Every change saves by itself SAVE_DELAY_MS after the last one, and on "Save my ranking"; the
 * server keeps partial awards, but the ranking COUNTS only once every award is fully ranked (the bar says which).
 * Not open yet or closed: everything shows, nothing can change; a save refused because the round turned reloads the
 * page read only.
 *
 * BLIND: the page shows the judge only their own name and ranking (the server sends nothing else). Works while the
 * KOL edition is still hidden from the public (the round has its own dates server-side). The KOL look (kol.css,
 * .kol-nom block), never the AFC name in the copy.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { LocalTime } from "@/components/LocalTime";
import { JudgingError, kolJudgingApi, type JudgingBallot } from "@/lib/kolJudging";
import { readSegment } from "@/lib/routes";
import { voteDeviceKey } from "@/lib/voteDevice";

import "./kol.css";
import { kolBody, kolSub } from "./fonts";
import { KolJudgeAward } from "./KolJudgeAward";

const SAVE_DELAY_MS = 800;

type View = "loading" | "door" | "ballot" | "error";
type SaveState = "idle" | "pending" | "saving" | "saved" | "error";

/** The code after "#" in the address, decoded and trimmed ("" when none), and the address bar cleaned of it at
 *  once (the creators' page does the same, KolNominate.takeCodeFromHash). */
function takeCodeFromHash(): string {
  const raw = readSegment(window.location.hash.replace(/^#/, "")).trim();
  if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return raw;
}

export function KolJudge({ slug }: { slug: string }) {
  const t = useTranslations("awardsKol");
  // The refusals of the judging endpoints, in the reader's language (awardsKol.judge.errors); an unknown code falls
  // back to the server's own sentence, then to `fallback`.
  const refusal = useCallback(
    (err: unknown, fallback?: string) => {
      if (err instanceof JudgingError) {
        const key = `judge.errors.${err.code}`;
        if (err.code && t.has(key)) return t(key);
        if (err.message) return err.message;
      }
      return fallback ?? t("judge.loadError");
    },
    [t],
  );

  const [view, setView] = useState<View>("loading");
  const [ballot, setBallot] = useState<JudgingBallot | null>(null);
  const [ranks, setRanks] = useState<Record<string, number[]>>({});
  const [code, setCode] = useState("");
  const [doorError, setDoorError] = useState("");
  const [opening, setOpening] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<Record<string, number[]>>({});
  // The code from the link, read ONCE (the address bar is cleaned on the first read; React's development double run
  // of the first-load effect must still find it here).
  const linkCode = useRef<string | null>(null);

  const show = useCallback((data: JudgingBallot) => {
    setBallot(data);
    setRanks(data.ranks);
    latest.current = data.ranks;
    setView("ballot");
  }, []);

  // A refusal that means "you are not in any more" sends the judge back to the code box with the reason.
  const toDoor = useCallback(
    (err: unknown) => {
      if (err instanceof JudgingError && (err.status === 401 || err.code === "kol_code_wrong")) {
        setDoorError(err.code === "kol_code_needed" ? "" : refusal(err));
        setBallot(null);
        setView("door");
        return true;
      }
      return false;
    },
    [refusal],
  );

  // ── first load: the code in the hash, else the cookie ──
  useEffect(() => {
    let live = true;
    if (linkCode.current === null) linkCode.current = takeCodeFromHash();
    const fromHash = linkCode.current;
    const first = fromHash ? kolJudgingApi.openWithCode(slug, fromHash) : kolJudgingApi.getBallot(slug);
    first
      .then((data) => live && show(data))
      .catch((err) => {
        if (!live) return;
        // A wrong or rate-limited code from the link: the code box, holding that code so it can be corrected.
        if (fromHash && err instanceof JudgingError && (err.status === 400 || err.status === 429)) {
          setCode(fromHash);
          setDoorError(refusal(err));
          setView("door");
          return;
        }
        if (toDoor(err)) return;
        setDoorError(err instanceof JudgingError ? refusal(err) : "");
        setView("error");
      });
    return () => {
      live = false;
    };
    // first load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  // A personal link opened while this page is already open only changes the hash (no reload): take that code too.
  useEffect(() => {
    const onHash = () => {
      const fromHash = takeCodeFromHash();
      if (!fromHash) return;
      setView("loading");
      kolJudgingApi
        .openWithCode(slug, fromHash)
        .then(show)
        .catch((err) => {
          setCode(fromHash);
          setDoorError(refusal(err));
          setView("door");
        });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [slug, show, refusal]);

  const open = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || opening) return;
    setOpening(true);
    setDoorError("");
    try {
      show(await kolJudgingApi.openWithCode(slug, code));
      setCode("");
    } catch (err) {
      setDoorError(refusal(err));
    } finally {
      setOpening(false);
    }
  };

  // ── saving: the whole sheet, debounced. The ranking on screen stays what the judge made (a change made while a
  // save is on its way must not be undone by that save's answer); the answer brings saved_at and `complete`. ──
  const save = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setSaveState("saving");
    setSaveError("");
    try {
      const data = await kolJudgingApi.saveRanks(slug, latest.current, voteDeviceKey());
      setBallot(data);
      setSaveState("saved");
    } catch (err) {
      if (toDoor(err)) return;
      if (err instanceof JudgingError && (err.code === "kol_judging_closed" || err.code === "kol_judging_not_open")) {
        // The round turned while the page was open: reload it read only, with what was last saved.
        kolJudgingApi.getBallot(slug).then(show).catch(() => undefined);
      }
      setSaveState("error");
      setSaveError(refusal(err, t("judge.saveError")));
    }
  }, [slug, refusal, show, t, toDoor]);

  const change = (questionId: number, next: number[]) => {
    const updated = { ...latest.current, [String(questionId)]: next };
    latest.current = updated;
    setRanks(updated);
    setSaveState("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // "Next award to rank" brings that award to the top of the screen.
  const goTo = (questionId: number) => {
    const el = document.querySelector<HTMLElement>(`.nom-awards [data-award="${questionId}"]`);
    if (!el) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  };

  const askForAnotherCode = async () => {
    await kolJudgingApi.signOut(slug).catch(() => undefined);
    setBallot(null);
    setDoorError("");
    setView("door");
  };

  const state = ballot?.round.state;
  const readOnly = state !== "open";
  const points = ballot?.points ?? [];
  // An award is done when every nominee is placed (the server's rule: kol_judging._awards_done).
  const undone = ballot ? ballot.awards.filter((a) => (ranks[String(a.question_id)] ?? []).length < a.nominees.length) : [];

  return (
    <div className={`kol ${kolSub.variable} ${kolBody.variable}`}>
      <main className="kol-nom">
        <div className="wrap nom-wrap">
          <p className="eyebrow">{ballot?.round.edition_title || t("judge.eyebrow")}</p>
          <h1 className="t2 nom-title">{t.rich("judge.title", { em: (c) => <em>{c}</em> })}</h1>

          {view === "loading" && <p className="nom-lede" role="status">{t("judge.loading")}</p>}

          {view === "error" && (
            <div className="nom-panel">
              <p className="nom-lede">{doorError || t("judge.loadError")}</p>
              <button type="button" className="btn y sm" onClick={() => window.location.reload()}>{t("judge.retry")}</button>
            </div>
          )}

          {view === "door" && (
            <form className="nom-panel nom-door" onSubmit={open}>
              <p className="nom-lede">{t("judge.door.body")}</p>
              <label className="nom-label" htmlFor="kol-jdg-code">{t("judge.door.label")}</label>
              <input
                id="kol-jdg-code"
                className="nom-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="KOL-XXXX-XXXX"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
              />
              <p className="err-line" role="alert">{doorError}</p>
              <button type="submit" className="btn y" disabled={opening || !code.trim()}>
                {opening ? t("judge.door.opening") : t("judge.door.go")}
              </button>
              <p className="nom-help">{t("judge.door.help")}</p>
            </form>
          )}

          {view === "ballot" && ballot && (
            <>
              <div className="nom-intro">
                <p className="nom-hi">{t("judge.hi", { name: ballot.me.name })}</p>
                <p className="nom-lede">
                  {t("judge.intro", { top: points[0] ?? "", bottom: points[points.length - 1] ?? "" })}
                </p>
                <p className="nom-when" role="status">
                  {state === "open" &&
                    (ballot.round.closes_at
                      ? t.rich("judge.until", { date: () => <LocalTime value={ballot.round.closes_at} /> })
                      : t("judge.untilNoDate"))}
                  {state === "not_open" &&
                    (ballot.round.opens_at
                      ? t.rich("judge.notOpen", { date: () => <LocalTime value={ballot.round.opens_at} /> })
                      : t("judge.notOpenNoDate"))}
                  {state === "closed" && t("judge.closed")}
                </p>
                <button type="button" className="nom-link" onClick={() => void askForAnotherCode()}>
                  {t("judge.notYou")}
                </button>
              </div>

              <div className="nom-awards">
                {ballot.awards.map((award, i) => (
                  <KolJudgeAward
                    key={award.question_id}
                    index={i}
                    award={award}
                    ranked={ranks[String(award.question_id)] ?? []}
                    points={points}
                    readOnly={readOnly}
                    onChange={(next) => change(award.question_id, next)}
                  />
                ))}
              </div>

              {!readOnly && (
                <div className="nom-bar">
                  <p className="nom-status" role="status" aria-live="polite">
                    {saveState === "saving" && t("judge.saving")}
                    {saveState === "pending" && t("judge.pending")}
                    {saveState === "error" && <span className="bad">{saveError}</span>}
                    {(saveState === "saved" || saveState === "idle") && ballot.saved_at &&
                      t.rich("judge.saved", { time: () => <LocalTime value={ballot.saved_at} mode="relative" /> })}
                  </p>
                  <button type="button" className="btn y sm" onClick={() => void save()} disabled={saveState === "saving"}>
                    {t("judge.save")}
                  </button>
                  {undone.length === 0 ? (
                    <p className="nom-progress done">{t("judge.counts", { total: ballot.awards.length })}</p>
                  ) : (
                    <p className="nom-progress">
                      <span>{t("judge.progress", { done: ballot.awards.length - undone.length, total: ballot.awards.length })}</span>
                      <button type="button" className="nom-link" onClick={() => goTo(undone[0].question_id)}>
                        {t("judge.nextEmpty")}
                      </button>
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
