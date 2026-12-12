/**
 * app/(user)/awards/[edition]/judge/page.tsx - a KOL Awards judge's ranking (AFC inbox #671).
 *
 * Reached only from a judge's personal link (/awards/<edition>/judge#KOL-XXXX-XXXX) or by typing a code here. NOT
 * INDEXED: a code-reached page is nobody's search result, and the KOL edition itself stays hidden until its public
 * release. So this route never fetches the edition and never 404s on a hidden one: the ranking, its dates and its
 * refusals all come from AFC-B polls/kol-judging/<edition>/ (afc_polls/kol_judging.py), read in the browser by
 * KolJudge.tsx with the judge's own cookie. The creators' twin is ../nominate/page.tsx.
 *
 * The static "judge" segment wins over the [award] route beside it; no award slug is "judge".
 */
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { KolJudge } from "../../_kol/KolJudge";
import { kolMetadata } from "../../_kol/kolMetadata";

type Params = { params: Promise<{ edition: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { edition } = await params;
  const t = await getTranslations("awardsKol");
  return kolMetadata({
    title: t("judge.metaTitle"),
    description: t("judge.metaDescription"),
    path: `/awards/${edition}/judge`,
    noIndex: true,
  });
}

export default async function JudgePage({ params }: Params) {
  const { edition } = await params;
  return <KolJudge slug={edition} />;
}
