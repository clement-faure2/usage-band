import type { Prevision } from '../types'

export const MINUTE = 60_000
export const HEURE = 60 * MINUTE
export const JOUR = 24 * HEURE
export const CINQ_HEURES = 5 * HEURE
export const SEPT_JOURS = 7 * JOUR

// Espace insécable : un nombre et son unité ne se séparent jamais.
const NB = '\u00a0'

// ---------- Limites ----------

export type Limite = { percentUsed: number; resetsAt: number }
export type Limites = { cinqHeures?: Limite; semaine?: Limite }

type LimiteBrute = { kind: string; percentUsed: number; resetsAt?: string }

export function lireLimite(brutes: readonly LimiteBrute[], kind: string): Limite | undefined {
  const brute = brutes.find(item => item.kind === kind)
  if (!brute?.resetsAt) return undefined
  const resetsAt = Date.parse(brute.resetsAt)
  return Number.isNaN(resetsAt) ? undefined : { percentUsed: brute.percentUsed, resetsAt }
}

// Remplace la limite gardée par celle qu'on vient de lire, sauf si elle parle d'une fenêtre plus ancienne.
export function actualiser(lue: Limite | undefined, gardee: Limite | undefined): Limite | undefined {
  if (!lue || !gardee) return lue ?? gardee
  return lue.resetsAt < gardee.resetsAt - MINUTE ? gardee : lue
}

export type Fenetre = { percent: number; debut: number; resteMs: number }

export function fenetreDe(limite: Limite, duree: number, now: number): Fenetre {
  const resteMs = limite.resetsAt - now
  // La fenêtre est finie et aucune réponse n'a encore ouvert la suivante : on repart de zéro.
  if (resteMs <= 0) return { percent: 0, debut: limite.resetsAt, resteMs: 0 }
  return { percent: limite.percentUsed, debut: limite.resetsAt - duree, resteMs }
}

// ---------- Prévision ----------

function heure(ms: number) {
  const date = new Date(ms)
  return `${date.getHours()}${NB}h${NB}${String(date.getMinutes()).padStart(2, '0')}`
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

// Sur une semaine, l'heure ronde suffit : le rythme change trop d'un jour à l'autre.
function jourEtHeure(ms: number, now: number) {
  const date = new Date(Math.round(ms / HEURE) * HEURE)
  const estAujourdhui = date.toDateString() === new Date(now).toDateString()
  return `${estAujourdhui ? 'aujourd’hui' : JOURS[date.getDay()]} ${date.getHours()}${NB}h`
}

// Prolonge la vitesse moyenne depuis le début de la fenêtre. Trop tôt, elle ne veut encore rien dire.
function limitePrevue(fenetre: Fenetre, duree: number, now: number, attente: number, dire: (ms: number) => string) {
  if (fenetre.resteMs <= 0) return undefined
  if (fenetre.percent >= 100) return { texte: 'limite atteinte', niveau: 'bloque' } satisfies Prevision
  const ecouleMs = duree - fenetre.resteMs
  if (ecouleMs < attente) return undefined
  const avantLimiteMs = fenetre.percent > 0 ? ((100 - fenetre.percent) * ecouleMs) / fenetre.percent : Infinity
  if (avantLimiteMs >= fenetre.resteMs) return { texte: 'tient jusqu’au reset', niveau: 'ok' } satisfies Prevision
  return { texte: `limite vers ${dire(now + avantLimiteMs)}`, niveau: 'alerte' } satisfies Prevision
}

export function prevoirSession(fenetre: Fenetre, now: number): Prevision | undefined {
  return limitePrevue(fenetre, CINQ_HEURES, now, 10 * MINUTE, heure)
}

export function prevoirSemaine(fenetre: Fenetre, now: number): Prevision | undefined {
  return limitePrevue(fenetre, SEPT_JOURS, now, JOUR, ms => jourEtHeure(ms, now))
}

// ---------- Textes ----------

export function duree(ms: number) {
  const minutes = Math.floor(ms / MINUTE)
  if (minutes < 1) return `<${NB}1${NB}min`
  const jours = Math.floor(minutes / 1440)
  const heures = Math.floor((minutes % 1440) / 60)
  const reste = minutes % 60
  const parts: string[] = []
  if (jours > 0) parts.push(`${jours}${NB}j`)
  if (jours > 0 || heures > 0) parts.push(`${heures}${NB}h`)
  parts.push(`${jours > 0 || heures > 0 ? String(reste).padStart(2, '0') : reste}${NB}min`)
  return parts.join(NB)
}

export function avantReset(fenetre: Fenetre) {
  if (fenetre.resteMs <= 0) return { detail: 'limite remise à zéro', detailCourt: 'remise à zéro' }
  const reste = duree(fenetre.resteMs)
  return { detail: `reset dans ${reste}`, detailCourt: reste }
}

export function prix(usd: number) {
  return `≈${NB}${usd.toFixed(2).replace('.', ',')}${NB}$`
}

export function pourcent(percent: number) {
  return `${Math.round(percent)}${NB}%`
}

export function tokens(nombre: number) {
  if (nombre >= 1_000_000) return `${String(Math.round(nombre / 100_000) / 10).replace('.', ',')}M`
  return nombre >= 1000 ? `${Math.round(nombre / 1000)}k` : `${nombre}`
}
