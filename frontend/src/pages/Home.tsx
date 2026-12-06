import { useState } from "react";
import { Link } from "react-router-dom";

import { useFeed, useFeedVotes, useFollows } from "../api/hooks";
import type { FeedType } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { FeedItemCard } from "../components/FeedItemCard";
import { FeedVoteCard } from "../components/FeedVoteCard";
import { SurveyInvite } from "../components/SurveyInvite";
import { Avatar } from "../components/PoliticianCard";
import { Empty, ErrorBox, LoadMore, Loading, UpdatedAt } from "../components/States";
import { beginVisit, isNew, sinceLabel } from "../lib/lastVisit";

// "votes" agrupa por votação (um cartão por votação); as demais abas listam um evento por político.
type View = "votes" | Exclude<FeedType, "vote"> | "";

const FILTERS: [View, string][] = [
  ["votes", "Votações"],
  ["bill", "Proposições"],
  ["agenda", "Agenda"],
  ["news", "Notícias"],
  ["", "Tudo"],
];

export default function Home() {
  const { loggedIn } = useAuth();
  return loggedIn ? <Feed /> : <Welcome />;
}

function Welcome() {
  return (
    <section className="flex flex-col gap-6 py-6">
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold leading-tight">Acompanhe quem você elegeu, todo dia.</h1>
        <p className="muted">
          Votações, presença, agenda e notícias de deputados e senadores num só lugar. Todo número tem link para a
          fonte oficial, e as mesmas regras valem para todos.
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link to="/cadastro" className="btn-primary">
          Criar conta e seguir políticos
        </Link>
        <Link to="/buscar" className="btn-secondary">
          Só navegar
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-3">
        {[
          ["Apartidário", "Sem nota, ranking ou selo de “bom político”."],
          ["Rastreável", "Cada dado leva à página oficial da Câmara ou do Senado."],
          ["Em contexto", "Ausências justificadas aparecem separadas das faltas."],
        ].map(([t, d]) => (
          <li key={t} className="card">
            <p className="font-semibold">{t}</p>
            <p className="text-sm muted">{d}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Feed() {
  const [view, setView] = useState<View>("votes");
  // Corte do selo de novidades: fixado ao abrir o Início, para não mudar enquanto a pessoa lê.
  const [since] = useState(() => beginVisit());
  const follows = useFollows();
  const hasFollows = (follows.data?.length ?? 0) > 0;
  const byVote = view === "votes";
  const votes = useFeedVotes(hasFollows && byVote);
  const events = useFeed(byVote ? "" : view, hasFollows && !byVote);
  const feed = byVote ? votes : events;

  if (follows.isLoading) return <Loading />;
  if (follows.error) return <ErrorBox error={follows.error} />;
  if (!follows.data?.length) {
    return (
      <Empty title="Você ainda não segue ninguém">
        <p className="mb-4">Escolha seu estado para ver os parlamentares que o representam.</p>
        <Link to="/comecar" className="btn-primary">
          Escolher parlamentares
        </Link>
      </Empty>
    );
  }

  const voteItems = votes.data?.pages.flatMap((p) => p.items) ?? [];
  const eventItems = events.data?.pages.flatMap((p) => p.items) ?? [];
  const freshVotes = voteItems.filter((v) => isNew(v.voted_at, since));
  const freshEvents = eventItems.filter((i) => isNew(i.occurred_at, since));
  const total = byVote ? voteItems.length : eventItems.length;
  const fresh = byVote ? freshVotes.length : freshEvents.length;
  const withNews = new Set(
    byVote
      ? freshVotes.flatMap((v) => v.records.map((r) => r.politician.id))
      : freshEvents.map((i) => i.politician.id),
  );
  // Se tudo o que já carregou é novo e ainda há páginas, o total pode ser maior.
  const more = fresh === total && feed.hasNextPage ? "+" : "";
  return (
    <div className="flex flex-col gap-4">
      <SurveyInvite />
      <section aria-label="Seguindo">
        <h2 className="mb-2 text-sm font-semibold muted">Seguindo</h2>
        <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
          {follows.data.map((f) => (
            <li key={f.politician.id}>
              <Link to={`/politico/${f.politician.slug}`} className="flex w-16 flex-col items-center gap-1 text-center">
                <span className="relative">
                  <Avatar p={f.politician} size={52} />
                  {withNews.has(f.politician.id) && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-0 size-3 rounded-full border-2 border-white bg-marca dark:border-slate-950"
                    />
                  )}
                </span>
                <span className="line-clamp-2 text-xs">
                  {f.politician.name}
                  {withNews.has(f.politician.id) && <span className="sr-only"> (tem novidade)</span>}
                </span>
              </Link>
            </li>
          ))}
          <li>
            <Link to="/buscar" className="flex w-16 flex-col items-center gap-1 text-center" aria-label="Seguir mais">
              <span className="grid size-[52px] place-items-center rounded-full border-2 border-dashed border-slate-300 text-xl dark:border-slate-700">
                +
              </span>
              <span className="text-xs">Seguir</span>
            </Link>
          </li>
        </ul>
      </section>

      <div role="tablist" aria-label="Filtrar feed" className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={view === value}
            onClick={() => setView(value)}
            className={`btn min-h-9 shrink-0 rounded-full px-4 ${view === value ? "bg-marca text-white" : "btn-secondary"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <UpdatedAt />

      {feed.isLoading ? (
        <Loading />
      ) : feed.error ? (
        <ErrorBox error={feed.error} />
      ) : total === 0 ? (
        <Empty title="Nada por aqui ainda">Novidades aparecem depois da sincronização diária com as fontes oficiais.</Empty>
      ) : (
        <>
          {since && fresh > 0 && (
            <p className="text-sm font-semibold" role="status">
              {fresh}
              {more} {fresh === 1 && !more ? "novidade" : "novidades"} {sinceLabel(since)}
            </p>
          )}
          <ul className="flex flex-col gap-3">
            {byVote
              ? voteItems.map((v, i) => (
                  // A primeira votação já vem aberta; as demais, recolhidas.
                  <FeedVoteCard key={v.id} vote={v} defaultOpen={i === 0} isNew={isNew(v.voted_at, since)} />
                ))
              : eventItems.map((i) => <FeedItemCard key={i.id} item={i} isNew={isNew(i.occurred_at, since)} />)}
          </ul>
        </>
      )}
      <LoadMore hasNext={feed.hasNextPage} loading={feed.isFetchingNextPage} onClick={() => feed.fetchNextPage()} />
    </div>
  );
}
