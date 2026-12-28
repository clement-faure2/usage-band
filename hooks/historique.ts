// Lit les coûts dans l'historique que Claude Code garde sur cet ordinateur. Seuls sortent des
// fichiers : la conversation, l'instant, le modèle et les nombres de tokens. Jamais le texte.

// Une réponse occupe plusieurs lignes, une par bloc, avec le même identifiant : on garde la dernière.
export const EXTRAIRE = String.raw`
function texte(source, motif, avant,   t) {
  if (!match(source, motif)) return ""
  t = substr(source, RSTART + avant, RLENGTH - avant)
  sub(/"$/, "", t)
  return t
}
function nombre(source, cle,   i, t) {
  i = index(source, "\"" cle "\":")
  if (!i) return 0
  t = substr(source, i + length(cle) + 3, 20)
  return t + 0
}
function depuisLeDernier(source, repere,   i, reste, trouve) {
  reste = source
  trouve = ""
  while ((i = index(reste, repere)) > 0) { trouve = substr(reste, i); reste = substr(reste, i + length(repere)) }
  return trouve
}
index($0, "\"usage\":{\"input_tokens\":") {
  id = texte($0, "\"id\":\"msg_[^\"]*\"", 6)
  modele = texte($0, "\"model\":\"claude-[^\"]*\"", 9)
  if (id == "" || modele == "") next
  usage = depuisLeDernier($0, "\"usage\":{\"input_tokens\":")
  quand = substr(depuisLeDernier($0, "\"timestamp\":\"20"), 14, 24)
  conversation = texte($0, "\"sessionId\":\"[^\"]*\"", 13)
  cle = id " " conversation
  if (!(cle in ligne)) ordre[++total] = cle
  ligne[cle] = id "\t" conversation "\t" quand "\t" modele \
    "\t" nombre(usage, "input_tokens") "\t" nombre(usage, "output_tokens") \
    "\t" nombre(usage, "cache_creation_input_tokens") "\t" nombre(usage, "ephemeral_1h_input_tokens") \
    "\t" nombre(usage, "cache_read_input_tokens") "\t" nombre(usage, "web_search_requests") \
    "\t" (index(usage, "\"speed\":\"fast\"") ? 1 : 0) "\t" (index(usage, "\"inference_geo\":\"us\"") ? 1 : 0)
}
END { for (i = 1; i <= total; i++) print ligne[ordre[i]] }
`

export type Reponse = {
  id: string
  conversation: string
  quand: number
  modele: string
  entree: number
  sortie: number
  cacheEcrit: number
  cacheEcrit1h: number
  cacheLu: number
  recherches: number
  rapide: boolean
  us: boolean
}

export function lireReponses(sortie: string): Reponse[] {
  const reponses: Reponse[] = []
  for (const brute of sortie.split('\n')) {
    const champs = brute.split('\t')
    if (champs.length !== 12) continue
    const [id = '', conversation = '', date = '', modele = '', ...nombres] = champs
    const quand = Date.parse(date)
    const [entree = 0, sortieTokens = 0, cacheEcrit = 0, cacheEcrit1h = 0, cacheLu = 0, recherches = 0, rapide = 0, us = 0] =
      nombres.map(Number)
    if (!conversation || Number.isNaN(quand)) continue
    reponses.push({
      id, conversation, quand, modele, entree, sortie: sortieTokens, cacheEcrit, cacheEcrit1h, cacheLu, recherches,
      rapide: rapide === 1, us: us === 1,
    })
  }
  return reponses
}

// Dollars par million de tokens : [entrée, sortie, part de l'entrée payée pour relire le cache].
// Source : https://platform.claude.com/docs/en/about-claude/pricing (28 décembre 2026).
const TARIFS: Record<string, readonly [number, number, number]> = {
  'fable-5-2': [8, 40, 0.025],
  'mythos-5-2': [8, 40, 0.025],
  'fable-5-1': [10, 50, 0.025],
  'mythos-5-1': [10, 50, 0.025],
  'fable-5': [10, 50, 0.1],
  'mythos-5': [10, 50, 0.1],
  'opus-5-6': [4, 20, 0.05],
  'opus-5-5': [4, 20, 0.05],
  'opus-5': [5, 25, 0.1],
  'opus-4-8': [5, 25, 0.1],
  'opus-4-7': [5, 25, 0.1],
  'opus-4-6': [5, 25, 0.1],
  'opus-4-5': [5, 25, 0.1],
  'opus-4-1': [15, 75, 0.1],
  'opus-4': [15, 75, 0.1],
  'sonnet-5-6': [2, 10, 0.05],
  'sonnet-5-5': [2, 10, 0.05],
  'sonnet-5': [2, 10, 0.1],
  'sonnet-4-6': [3, 15, 0.1],
  'sonnet-4-5': [3, 15, 0.1],
  'sonnet-4': [3, 15, 0.1],
  'haiku-5-5': [0.1, 0.5, 0.1],
  'haiku-4-5': [1, 5, 0.1],
}
// Un modèle plus récent que ce tableau prend le tarif du dernier connu de sa famille.
const DERNIER: Record<string, string> = {
  fable: 'fable-5-2',
  mythos: 'mythos-5-2',
  opus: 'opus-5-6',
  sonnet: 'sonnet-5-6',
  haiku: 'haiku-5-5',
}

export function coutDe(reponse: Reponse) {
  const nom = /claude-(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(reponse.modele)
  if (!nom) return 0
  const [, famille = '', majeure = '', mineure] = nom
  const cle = [famille, majeure, mineure].filter(Boolean).join('-')
  const connue = TARIFS[cle] ? cle : (DERNIER[famille] ?? '')
  const tarif = TARIFS[connue]
  if (!tarif) return 0
  const [entree, sortie, relecture] = tarif
  const cache5m = Math.max(0, reponse.cacheEcrit - reponse.cacheEcrit1h)
  const prompt = reponse.entree + reponse.cacheEcrit + reponse.cacheLu
  let usd =
    (entree * (reponse.entree + 1.25 * cache5m + 2 * reponse.cacheEcrit1h + relecture * reponse.cacheLu) +
      sortie * reponse.sortie) /
    1_000_000
  if (connue === 'haiku-5-5' && prompt > 100_000) usd *= 5
  if (reponse.rapide) usd *= 2
  if (reponse.us) usd *= 1.1
  return usd + reponse.recherches * 0.01
}

// Ce qu'une réponse a coûté. Une conversation copiée (/branch) reprend les réponses de l'original :
// elles appartiennent alors aux deux, mais n'ont été payées qu'une fois.
export type Depense = { conversations: Set<string>; quand: number; usd: number }
export type Depenses = Map<string, Depense>

export function ranger(depenses: Depenses, reponses: readonly Reponse[]) {
  for (const reponse of reponses) {
    const conversations = depenses.get(reponse.id)?.conversations ?? new Set<string>()
    conversations.add(reponse.conversation)
    depenses.set(reponse.id, { conversations, quand: reponse.quand, usd: coutDe(reponse) })
  }
}

export function totalDepuis(depenses: Depenses, debut: number) {
  let total = 0
  for (const { quand, usd } of depenses.values()) if (quand >= debut) total += usd
  return total
}

export function totalDeConversation(depenses: Depenses, conversation: string) {
  let total = 0
  for (const { conversations, usd } of depenses.values()) if (conversations.has(conversation)) total += usd
  return total
}

// La sortie de `wc -c` : une ligne « taille chemin » par fichier, puis un total.
export function lireTailles(sortie: string) {
  const tailles = new Map<string, number>()
  for (const ligne of sortie.split('\n')) {
    const [, taille, chemin] = /^\s*(\d+)\s(\/.*)$/.exec(ligne) ?? []
    if (taille && chemin) tailles.set(chemin, Number(taille))
  }
  return tailles
}
