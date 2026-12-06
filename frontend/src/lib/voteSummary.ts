import type { VoteChoice, VoteDetail } from "../api/types";
import { billLabel } from "./format";

/** Grupos do resumo recolhido do cartão de votação ("1 sim · 1 não · 1 abst. · 1 aus."). */
export type Bucket = "sim" | "nao" | "abst" | "obst" | "aus" | "outro";

const ORDER: Bucket[] = ["sim", "nao", "abst", "obst", "aus", "outro"];

const LABEL: Record<Bucket, string> = {
  sim: "sim",
  nao: "não",
  abst: "abst.",
  obst: "obst.",
  aus: "aus.",
  outro: "outros",
};

/** Em que grupo do resumo cada estado de voto entra. No cartão aberto o estado aparece por extenso. */
export function bucketOf(choice: VoteChoice): Bucket {
  // TODO(human): agrupamento provisório. Decidir onde entram obstrução, ausência justificada,
  // "presente, não votou", voto secreto e quem presidia a sessão.
  switch (choice) {
    case "sim":
      return "sim";
    case "nao":
      return "nao";
    case "abstencao":
      return "abst";
    case "obstrucao":
      return "obst";
    case "ausente":
    case "justificada":
      return "aus";
    default:
      return "outro";
  }
}

/** Contagem em texto, para quem não distingue as cores das bordas. */
export function tallyLine(choices: VoteChoice[]): string {
  const count = new Map<Bucket, number>();
  for (const c of choices) count.set(bucketOf(c), (count.get(bucketOf(c)) ?? 0) + 1);
  return ORDER.filter((b) => count.has(b))
    .map((b) => `${count.get(b)} ${LABEL[b]}`)
    .join(" · ");
}

/** Tema da votação: resumo simples, ementa oficial ou a descrição da votação, nessa ordem. */
export function voteTitle(v: Pick<VoteDetail, "bill" | "description">): string {
  const topic = v.bill?.plain_summary || v.bill?.official_summary || v.description || "Votação nominal";
  const label = v.bill ? billLabel(v.bill) : "";
  return label ? `${label}: ${topic}` : topic;
}
