// Bandeau d'usage : Session (5 h), Semaine, Contexte.
// Basé sur le mod aiblueprint de Melvyn : https://github.com/Melvynx/aiblueprint
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionUsage } from 'claude-code'

import type { Ligne, Prevision } from '../types'
import {
  actualiser,
  avantReset,
  CINQ_HEURES,
  fenetreDe,
  lireLimite,
  MINUTE,
  pourcent,
  prevoirSemaine,
  prevoirSession,
  prix,
  SEPT_JOURS,
  tokens,
} from './calcul'
import type { Limites } from './calcul'
import { EXTRAIRE, lireReponses, lireTailles, ranger, totalDeConversation, totalDepuis } from './historique'
import type { Depenses } from './historique'

const RAFRAICHIR = 15_000
const CLE_LIMITES = 'limites'
const JOURS_LUS = 8
const FICHIERS_PAR_LOT = 50
// Relu avant l'endroit où l'on s'était arrêté, pour ne pas couper une réponse en deux.
const RECOUVREMENT = 1_000_000

const VERT = '#57ab5a'
const JAUNE = '#d4a72c'
const ORANGE = '#ff8700'
const ROUGE = '#e5534b'
const PISTE = '#8b8b8b'
const COULEUR_PREVISION: Record<Prevision['niveau'], string> = { ok: VERT, alerte: ORANGE, bloque: ROUGE }

const lignesAtom = atom({ plugin: 'usage-band', key: 'lignes' } as const, null)

// Chaque réponse connue, par identifiant : la relire ne la compte jamais deux fois.
const depenses: Depenses = new Map()
// Ce qui a déjà été lu de chaque fichier, en octets.
const lus = new Map<string, number>()
let derniereLectureA = 0
let conversationLue = ''

let limitesConnues: Limites = {}
let derniereLecture = ''

let enCours = false
let enAttente = false

function couleur(percent: number) {
  if (percent < 50) return VERT
  if (percent < 75) return JAUNE
  if (percent < 90) return ORANGE
  return ROUGE
}

function barreSvg(percent: number, largeur: number) {
  const rempli = Math.max(0, Math.min(largeur, Math.round((percent / 100) * largeur)))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="5" viewBox="0 0 ${largeur} 5"><rect width="${largeur}" height="5" rx="2.5" fill="${PISTE}" fill-opacity="0.28"/><rect width="${rempli}" height="5" rx="2.5" fill="${couleur(percent)}"/></svg>`
}

function barreTexte(percent: number) {
  const rempli = Math.max(0, Math.min(10, Math.round(percent / 10)))
  return `${'█'.repeat(rempli)}${'░'.repeat(10 - rempli)}`
}

async function garder($: EngineInterface, commande: readonly string[]) {
  const lu = await $.process.run(commande, { env: { LC_ALL: 'C' }, timeoutMs: 120_000 })
  if (lu.exitCode !== 0 || lu.isStdoutTruncated) throw new Error('lecture de l’historique impossible')
  ranger(depenses, lireReponses(lu.stdout))
}

async function lireFichiers($: EngineInterface, chemins: readonly string[]) {
  if (chemins.length === 0) return
  const tailles = lireTailles((await $.process.run(['wc', '-c', ...chemins])).stdout)
  const nouveaux: string[] = []
  for (const [chemin, taille] of tailles) {
    const dejaLu = lus.get(chemin)
    if (dejaLu === undefined || taille < dejaLu) {
      nouveaux.push(chemin)
    } else if (taille > dejaLu) {
      const depart = String(Math.max(1, dejaLu - RECOUVREMENT))
      await garder($, ['sh', '-c', 'tail -c +"$1" "$2" | awk "$3"', 'sh', depart, chemin, EXTRAIRE])
      lus.set(chemin, taille)
    }
  }
  for (let i = 0; i < nouveaux.length; i += FICHIERS_PAR_LOT) {
    const lot = nouveaux.slice(i, i + FICHIERS_PAR_LOT)
    await garder($, ['awk', EXTRAIRE, ...lot])
    for (const chemin of lot) lus.set(chemin, tailles.get(chemin) ?? 0)
  }
}

// L'historique dit tout ce qui a été dépensé sur cet ordinateur, sous-agents compris. Il est lu en
// entier à l'ouverture, puis seulement là où il a grandi.
async function lireHistorique($: EngineInterface, id: string, now: number) {
  if (conversationLue === id && now - derniereLectureA < 5000) return
  const { transcriptPath } = await $.session.info()
  const fin = transcriptPath.lastIndexOf('/projects/')
  if (fin < 0) return
  const racine = transcriptPath.slice(0, fin + '/projects'.length)
  const depuis =
    derniereLectureA === 0
      ? ['-mtime', `-${JOURS_LUS}`]
      : ['-mmin', `-${Math.ceil((now - derniereLectureA) / MINUTE) + 1}`]
  const recents = await $.process.run(['find', racine, '-name', '*.jsonl', ...depuis])
  const chemins = new Set(recents.stdout.split('\n').filter(Boolean))
  if (conversationLue !== id) {
    // Le prix de la conversation entière demande aussi ses vieux fichiers.
    const siens = await $.process.run(['find', transcriptPath, transcriptPath.replace(/\.jsonl$/, ''), '-name', '*.jsonl'])
    for (const chemin of siens.stdout.split('\n').filter(Boolean)) chemins.add(chemin)
  }
  await lireFichiers($, [...chemins])
  derniereLectureA = now
  conversationLue = id
}

// Une conversation ne connaît que les limites de sa propre dernière réponse. Chacune partage donc ce
// qu'elle apprend, et toutes affichent la lecture la plus récente.
async function lireLimites($: EngineInterface, usage: SessionUsage) {
  const gardees = ((await $.store.get(CLE_LIMITES)) as Limites | undefined) ?? {}
  const lues: Limites = {
    cinqHeures: lireLimite(usage.rateLimits, 'five_hour'),
    semaine: lireLimite(usage.rateLimits, 'seven_day'),
  }
  const lecture = JSON.stringify(lues)
  if (lecture === derniereLecture) {
    limitesConnues = { ...lues, ...gardees }
    return
  }
  derniereLecture = lecture
  limitesConnues = {
    cinqHeures: actualiser(lues.cinqHeures, gardees.cinqHeures),
    semaine: actualiser(lues.semaine, gardees.semaine),
  }
  if (JSON.stringify(limitesConnues) !== JSON.stringify(gardees)) await $.store.set(CLE_LIMITES, limitesConnues)
}

async function calculer($: EngineInterface): Promise<Ligne[]> {
  const usage = await $.session.usage()
  const now = await $.clock.now()
  const id = await $.session.id()

  // Le stockage peut refuser un accès : le bandeau s'affiche quand même, avec ce qu'il sait.
  await lireLimites($, usage).catch(() => undefined)
  const session = limitesConnues.cinqHeures && fenetreDe(limitesConnues.cinqHeures, CINQ_HEURES, now)
  const semaine = limitesConnues.semaine && fenetreDe(limitesConnues.semaine, SEPT_JOURS, now)
  const estLu = derniereLectureA > 0
  const depuis = (debut: number) => (estLu ? prix(totalDepuis(depenses, debut)) : '…')

  const lignes: Ligne[] = []
  if (session) {
    lignes.push({
      cle: 'session',
      nom: 'Session',
      percent: session.percent,
      ...avantReset(session),
      prix: depuis(session.debut),
      prevision: prevoirSession(session, now),
    })
  }
  if (semaine) {
    lignes.push({
      cle: 'semaine',
      nom: 'Semaine',
      percent: semaine.percent,
      ...avantReset(semaine),
      prix: depuis(semaine.debut),
      prevision: prevoirSemaine(semaine, now),
    })
  }
  const utilises = usage.context.tokens ?? 0
  const taille = usage.context.window
  const remplissage = `${tokens(utilises)} / ${tokens(taille)}`
  lignes.push({
    cle: 'contexte',
    nom: 'Contexte',
    percent: usage.context.percent ?? (taille > 0 ? (utilises / taille) * 100 : 0),
    detail: remplissage,
    detailCourt: remplissage,
    // Le compteur de Claude Code compte aussi ses propres résumés, mais peut repartir de zéro quand on
    // rouvre une conversation. Le plus grand des deux est le plus complet.
    prix: prix(Math.max(usage.cost?.usd ?? 0, totalDeConversation(depenses, id))),
    mention: 'conversation entière',
  })
  return lignes
}

async function afficher($: EngineInterface) {
  const lignes = await calculer($)
  await update($, lignesAtom, () => lignes)
}

// Les versions 1.0 à 1.2 additionnaient les coûts dans le stockage. L'historique suffit.
async function oublierAnciensComptes($: EngineInterface) {
  for (const cle of await $.store.keys()) if (cle !== CLE_LIMITES) await $.store.delete(cle)
}

async function rafraichir($: EngineInterface): Promise<void> {
  if (enCours) {
    enAttente = true
    return
  }
  enCours = true
  try {
    // Les limites s'affichent tout de suite, les prix dès que l'historique est lu.
    if (derniereLectureA === 0) await afficher($)
    await lireHistorique($, await $.session.id(), await $.clock.now()).catch(() => undefined)
    await afficher($)
  } catch {
    // On garde le dernier bandeau.
  } finally {
    enCours = false
  }
  if (enAttente) {
    enAttente = false
    await rafraichir($)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // Sans écran (claude -p), il n'y a rien à dessiner.
    if (e.isInteractive === false) return started
    void oublierAnciensComptes($).catch(() => undefined)
    void rafraichir($)
    $.clock.every(RAFRAICHIR, () => rafraichir($))
    return started
  })

  on('session.measure', async ($, e, next) => {
    const measured = await next(e)
    void rafraichir($)
    return measured
  })

  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    void rafraichir($)
    return completed
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const lignes = await read($, lignesAtom)
    if (e.props.hasSurvey || lignes === null) return next(e)

    // Fenêtre étroite : on raccourcit la barre et le temps pour que chaque ligne tienne encore.
    const estEtroit = e.props.bodyColumns < 88

    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          {lignes.map(ligne => (
            <Box key={ligne.cle} flexDirection="row" flexWrap="wrap" columnGap={1}>
              <Box width={8} flexShrink={0}>
                <Text dimColor>{ligne.nom}</Text>
              </Box>
              <Box width={10} flexShrink={0}>
                <Text color={couleur(ligne.percent)}>{barreTexte(ligne.percent)}</Text>
              </Box>
              <Box width={5} flexShrink={0} justifyContent="flex-end">
                <Text bold>{pourcent(ligne.percent)}</Text>
              </Box>
              <Box width={estEtroit ? 15 : 26} flexShrink={0}>
                <Text dimColor>{estEtroit ? ligne.detailCourt : ligne.detail}</Text>
              </Box>
              <Box width={11} flexShrink={0} justifyContent="flex-end">
                <Text bold>{ligne.prix}</Text>
              </Box>
              {ligne.prevision && <Text color={COULEUR_PREVISION[ligne.prevision.niveau]}>{ligne.prevision.texte}</Text>}
              {ligne.mention && <Text dimColor>{ligne.mention}</Text>}
            </Box>
          ))}
        </Box>
      )
    }

    const barre = estEtroit ? 48 : 100
    const { Box, Text, Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="row">
        <Box flexDirection="column" rowGap={0} borderStyle="round" borderDimColor paddingX={1}>
          {lignes.map(ligne => (
            <Box key={ligne.cle} flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1}>
              <Box width={9} flexShrink={0}>
                <Text dimColor>{ligne.nom}</Text>
              </Box>
              <Svg source={barreSvg(ligne.percent, barre)} alt={`${ligne.nom} ${pourcent(ligne.percent)}`} width={barre} height={5} />
              <Box width={6} flexShrink={0} justifyContent="flex-end">
                <Text bold>{pourcent(ligne.percent)}</Text>
              </Box>
              <Box width={estEtroit ? 14 : 22} flexShrink={0}>
                <Text dimColor>{estEtroit ? ligne.detailCourt : ligne.detail}</Text>
              </Box>
              <Box width={10} flexShrink={0} justifyContent="flex-end">
                <Text bold>{ligne.prix}</Text>
              </Box>
              {ligne.prevision && <Text color={COULEUR_PREVISION[ligne.prevision.niveau]}>{ligne.prevision.texte}</Text>}
              {ligne.mention && <Text dimColor>{ligne.mention}</Text>}
            </Box>
          ))}
        </Box>
      </Box>
    )
  })
}
