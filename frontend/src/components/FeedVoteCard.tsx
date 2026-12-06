import { useId, useState } from "react";
import { Link } from "react-router-dom";

import type { VoteDetail } from "../api/types";
import { formatDate, houseLabel } from "../lib/format";
import { type Bucket, bucketOf, tallyLine, voteTitle } from "../lib/voteSummary";
import { Avatar } from "./PoliticianCard";
import { VoteBadge } from "./VoteBadge";

// A borda repete a cor do voto; a contagem em texto ao lado diz o mesmo sem depender de cor.
const RING: Record<Bucket, string> = {
  sim: "ring-voto-sim",
  nao: "ring-voto-nao",
  abst: "ring-voto-abstencao",
  obst: "ring-voto-obstrucao",
  aus: "ring-ausente",
  outro: "ring-ausente",
};

const MAX_FACES = 8;

/** Cartão do feed: a votação é o título e os seguidos ficam num toggle logo abaixo. */
export function FeedVoteCard({
  vote,
  defaultOpen = false,
  isNew = false,
}: {
  vote: VoteDetail;
  defaultOpen?: boolean;
  isNew?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panel = useId();
  const total = vote.yes_count + vote.no_count + vote.abstention_count;
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`;
  const n = vote.records.length;

  return (
    <li className={`card flex flex-col gap-3 ${isNew ? "border-l-4 border-l-marca" : ""}`}>
      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold uppercase tracking-wide muted">
          {isNew && (
            <span className="mr-2 rounded-full bg-marca px-2 py-0.5 normal-case tracking-normal text-white">Novo</span>
          )}
          {houseLabel(vote.house)} · <time dateTime={vote.voted_at}>{formatDate(vote.voted_at)}</time>
        </p>
        <h3 className="font-semibold leading-snug">
          <Link to={`/votacao/${vote.id}`} className="line-clamp-3 hover:underline">
            {voteTitle(vote)}
          </Link>
        </h3>
      </div>

      <div>
        <p className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-bold tabular-nums text-voto-sim">
            {vote.yes_count} <span className="text-xs font-semibold">SIM</span>
          </span>
          {vote.result && <span className="truncate text-xs font-semibold">{vote.result}</span>}
          <span className="font-bold tabular-nums text-voto-nao">
            <span className="text-xs font-semibold">NÃO</span> {vote.no_count}
          </span>
        </p>
        <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden="true">
          <span className="bg-voto-sim" style={{ width: pct(vote.yes_count) }} />
          <span className="bg-voto-abstencao" style={{ width: pct(vote.abstention_count) }} />
          <span className="bg-voto-nao" style={{ width: pct(vote.no_count) }} />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-semibold"
        >
          <span>{n === 1 ? "Como seu seguido votou" : `Como seus ${n} seguidos votaram`}</span>
          <span aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>
        {open ? (
          <ul id={panel} className="divide-y divide-slate-100 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {vote.records.map((r) => (
              <li key={r.politician.id} className="flex items-center gap-3 px-3 py-2">
                <Avatar p={r.politician} size={36} />
                <Link to={`/politico/${r.politician.slug}`} className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-medium hover:underline">{r.politician.name}</span>
                  <span className="block truncate text-xs muted">
                    {r.politician.party ?? "sem partido"}-{r.politician.uf}
                    {r.party_orientation && ` · Orientação do partido: ${r.party_orientation}`}
                  </span>
                </Link>
                <VoteBadge choice={r.choice} size="sm" />
              </li>
            ))}
          </ul>
        ) : (
          <div id={panel} className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-3 py-2 dark:border-slate-800">
            <span className="flex gap-1.5" aria-hidden="true">
              {vote.records.slice(0, MAX_FACES).map((r) => (
                <span key={r.politician.id} className={`rounded-full ring-2 ${RING[bucketOf(r.choice)]}`}>
                  <Avatar p={r.politician} size={24} />
                </span>
              ))}
            </span>
            {n > MAX_FACES && <span className="text-xs muted">+{n - MAX_FACES}</span>}
            <span className="text-xs muted">{tallyLine(vote.records.map((r) => r.choice))}</span>
          </div>
        )}
      </div>
    </li>
  );
}
