import { expect, test } from 'claude-code/testing'

import {
  actualiser,
  avantReset,
  CINQ_HEURES,
  duree,
  fenetreDe,
  HEURE,
  JOUR,
  MINUTE,
  prevoirSemaine,
  prevoirSession,
  prix,
  SEPT_JOURS,
  tokens,
} from '../hooks/calcul'

const NOW = Date.parse('2026-12-28T12:00:00Z')

test('les durées sont précises à la minute', () => {
  const lu = (ms: number) => duree(ms).replaceAll('\u00a0', ' ')
  expect(lu(30_000)).toBe('< 1 min')
  expect(lu(47 * MINUTE)).toBe('47 min')
  expect(lu(2 * HEURE + 5 * MINUTE)).toBe('2 h 05 min')
  expect(lu(3 * JOUR + 4 * HEURE + 12 * MINUTE)).toBe('3 j 4 h 12 min')
})

test('les prix et les tokens sont écrits à la française', () => {
  expect(prix(4.368).replaceAll('\u00a0', ' ')).toBe('≈ 4,37 $')
  expect(tokens(78_400)).toBe('78k')
  expect(tokens(1_000_000)).toBe('1M')
})

test('une fenêtre terminée repart de zéro', () => {
  const fenetre = fenetreDe({ percentUsed: 80, resetsAt: NOW - MINUTE }, CINQ_HEURES, NOW)
  expect(fenetre.percent).toBe(0)
  expect(avantReset(fenetre).detail).toBe('limite remise à zéro')
})

test('une lecture d’une fenêtre plus ancienne est ignorée, une baisse dans la même fenêtre est acceptée', () => {
  const gardee = { percentUsed: 40, resetsAt: NOW + HEURE }
  expect(actualiser({ percentUsed: 90, resetsAt: NOW - HEURE }, gardee)).toBe(gardee)
  expect(actualiser({ percentUsed: 5, resetsAt: NOW + HEURE }, gardee)?.percentUsed).toBe(5)
})

test('la prévision dit si la limite tiendra jusqu’au reset', () => {
  const a = (percentUsed: number, resteMs: number) =>
    prevoirSession(fenetreDe({ percentUsed, resetsAt: NOW + resteMs }, CINQ_HEURES, NOW), NOW)?.niveau
  expect(a(32, 80 * MINUTE)).toBe('ok')
  expect(a(62, 125 * MINUTE)).toBe('alerte')
  expect(a(100, 60 * MINUTE)).toBe('bloque')
  expect(a(3, CINQ_HEURES - 5 * MINUTE)).toBe(undefined)
})

test('la prévision de la semaine donne le jour, et attend 24 heures', () => {
  const a = (percentUsed: number, resteMs: number) =>
    prevoirSemaine(fenetreDe({ percentUsed, resetsAt: NOW + resteMs }, SEPT_JOURS, NOW), NOW)
  expect(a(18, 76 * HEURE)?.niveau).toBe('ok')
  // 60 % en 3 jours : il reste 2 jours avant la limite, donc mercredi 30 décembre.
  expect(a(60, 4 * JOUR)?.texte.startsWith('limite vers mercredi ')).toBe(true)
  expect(a(30, 6.5 * JOUR)).toBe(undefined)
})
