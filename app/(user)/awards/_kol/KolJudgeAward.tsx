"use client";

/**
 * app/(user)/awards/_kol/KolJudgeAward.tsx - ONE award on a KOL judge's ranking (AFC inbox #671, owner 11 Dec 2026).
 *
 * The owner's pick "C": the judge ranks ALL FIVE nominees, 1st to 5th (1st worth `points[0]`, 5 points, down to 1).
 * NOTHING IS RANKED UNTIL THE JUDGE PLACES IT (design 6.2: the default order must never count as a ranking): the
 * nominees start in "Not ranked yet", alphabetical as the server sends them; tapping one places it next (1st, then
 * 2nd ...). Placed nominees sit above, numbered, with up / down buttons to change the order and a remove button that
 * sends one back. Buttons, not drag: dragging inside a scrolling page is bad on a phone (the poll engine's own ranking
 * control, QuestionCard RankingList, made the same choice).
 *
 * Each nominee's @handle opens their TikTok profile in a new tab so a judge can look at the work. The link sits
 * BESIDE the place button, never inside it, so opening a profile never places anybody.
 *
 * Each nominee shows their face (the creator's one photo, kol_nominations.creator_photo_url; owner 12 Dec 2026:
 * "build everything else left"), or their initial when no photo is set. Decorative (alt ""): the name beside it is
 * what a screen reader reads.
 *
 * Under the title, what the award means (awardsKol.nominate.awardHelp.<key>, the text the creators read). No counts:
 * a judge never sees how anybody else ranked.
 *
 * CONSUMED BY KolJudge.tsx, which owns the ranking, the saving and the round's state.
 */
import { useTranslations } from "next-intl";

import type { JudgingNominee } from "@/lib/kolJudging";

import { KolIcon } from "./icons";

// The first letter or digit of a name, for a nominee with no photo ("sᴄᴀʀʟᴇᴛᴛ" folds to "S").
function initial(name: string) {
  const first = Array.from(name.normalize("NFKC")).find((ch) => /[\p{L}\p{N}]/u.test(ch));
  return (first || "?").toUpperCase();
}

function Face({ nominee }: { nominee: JudgingNominee }) {
  if (nominee.photo) {
    // eslint-disable-next-line @next/next/no-img-element -- API-host media, not in the next/image allow-list
    return <img className="jdg-face" alt="" src={nominee.photo} width={40} height={40} loading="lazy" />;
  }
  return <span className="jdg-face jdg-initial" aria-hidden="true">{initial(nominee.name)}</span>;
}

export function KolJudgeAward({
  index,
  award,
  ranked,
  points,
  readOnly,
  onChange,
}: {
  index: number;
  award: { question_id: number; name: string; key: string; nominees: JudgingNominee[] };
  // nominee ids, best first
  ranked: number[];
  // points[place - 1], from the server
  points: number[];
  readOnly: boolean;
  onChange: (next: number[]) => void;
}) {
  const t = useTranslations("awardsKol");
  const byId = new Map(award.nominees.map((n) => [n.nominee_id, n]));
  const placed = ranked.map((id) => byId.get(id)).filter((n): n is JudgingNominee => Boolean(n));
  const waiting = award.nominees.filter((n) => !ranked.includes(n.nominee_id));
  const total = award.nominees.length;
  const done = placed.length === total && total > 0;
  const headingId = `kol-jdg-award-${award.question_id}`;
  const place = (n: number) => t("judge.place", { n });

  const move = (id: number, step: -1 | 1) => {
    const at = ranked.indexOf(id);
    const to = at + step;
    if (at < 0 || to < 0 || to >= ranked.length) return;
    const next = [...ranked];
    [next[at], next[to]] = [next[to], next[at]];
    onChange(next);
  };

  const profile = (n: JudgingNominee) => (
    <a
      className="jdg-tt"
      href={`https://www.tiktok.com/@${encodeURIComponent(n.handle)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("judge.profile", { handle: n.handle })}
    >
      @{n.handle}
    </a>
  );

  return (
    <section className={`nom-award${done ? " done" : ""}`} aria-labelledby={headingId} data-award={award.question_id}>
      <header className="nom-award-head">
        <span className="nom-num" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
        <h2 id={headingId} className="nom-award-name">{award.name}</h2>
      </header>
      {award.key && t.has(`nominate.awardHelp.${award.key}`) && (
        <p className="nom-award-help">{t(`nominate.awardHelp.${award.key}`)}</p>
      )}

      <div className={`nom-rule jdg-rule${done ? " full" : ""}`}>
        <p className="nom-rule-text">{t("judge.rule", { total })}</p>
        <p className="nom-rule-count">{t("judge.count", { n: placed.length, total })}</p>
        <div className="nom-slots jdg-slots" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i < placed.length ? "on" : ""} />
          ))}
        </div>
      </div>

      {placed.length > 0 && (
        <ol className="jdg-ranked" aria-label={t("judge.yourRanking")}>
          {placed.map((n, i) => (
            <li key={n.nominee_id} className="jdg-slot">
              <span className="jdg-place">
                <span className="pl">{place(i + 1)}</span>
                {points[i] !== undefined && <span className="pt">{t("judge.worth", { points: points[i] })}</span>}
              </span>
              <span className="jdg-who">
                <Face nominee={n} />
                <span className="jdg-id">
                  <span className="nm">{n.name}</span>
                  {profile(n)}
                </span>
              </span>
              {!readOnly && (
                <span className="jdg-moves">
                  <button
                    type="button"
                    className="jdg-btn"
                    onClick={() => move(n.nominee_id, -1)}
                    disabled={i === 0}
                    aria-label={t("judge.moveUp", { name: n.name })}
                  >
                    <KolIcon name="up" />
                  </button>
                  <button
                    type="button"
                    className="jdg-btn"
                    onClick={() => move(n.nominee_id, 1)}
                    disabled={i === placed.length - 1}
                    aria-label={t("judge.moveDown", { name: n.name })}
                  >
                    <KolIcon name="down" />
                  </button>
                  <button
                    type="button"
                    className="jdg-btn"
                    onClick={() => onChange(ranked.filter((id) => id !== n.nominee_id))}
                    aria-label={t("judge.remove", { name: n.name })}
                  >
                    <KolIcon name="x" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}

      {waiting.length > 0 && (
        <div className="jdg-waiting">
          <p className="jdg-sub">{t("judge.toRank")}</p>
          {!readOnly && <p className="nom-help">{t("judge.tapToPlace", { place: place(placed.length + 1) })}</p>}
          <ul className="jdg-list">
            {waiting.map((n) => (
              <li key={n.nominee_id} className="jdg-item">
                {readOnly ? (
                  <span className="jdg-pick ro">
                    <span className="jdg-pick-who">
                      <Face nominee={n} />
                      <span className="nm">{n.name}</span>
                    </span>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="jdg-pick"
                    onClick={() => onChange([...ranked, n.nominee_id])}
                    aria-label={t("judge.placeAs", { name: n.name, place: place(placed.length + 1) })}
                  >
                    <span className="jdg-pick-who">
                      <Face nominee={n} />
                      <span className="nm">{n.name}</span>
                    </span>
                    <span className="nx" aria-hidden="true">{place(placed.length + 1)}</span>
                  </button>
                )}
                {profile(n)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {done && !readOnly && <p className="nom-help">{t("judge.allPlaced", { total })}</p>}
      {readOnly && placed.length === 0 && <p className="nom-empty">{t("judge.noneHere")}</p>}
    </section>
  );
}
