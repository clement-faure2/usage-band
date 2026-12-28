import { expect, test } from 'claude-code/testing'

import { HEURE } from '../hooks/calcul'
import { coutDe, lireReponses, lireTailles, ranger, totalDeConversation, totalDepuis } from '../hooks/historique'
import type { Depenses } from '../hooks/historique'

const NOW = Date.parse('2026-12-28T12:00:00Z')

function ligne(id: string, conversation: string, date: string, modele: string, nombres: number[]) {
  return [id, conversation, date, modele, ...nombres].join('\t')
}

const M = 1_000_000

test('le prix suit le tarif du modèle, du cache et des options', () => {
  const prix = (modele: string, nombres: number[]) => {
    const [reponse] = lireReponses(ligne('msg_1', 'A', '2026-12-28T11:00:00.000Z', modele, nombres))
    return reponse ? Number(coutDe(reponse).toFixed(4)) : undefined
  }
  // entrée, sortie, cache écrit, dont 1 h, cache lu, recherches, rapide, us
  expect(prix('claude-opus-5-6', [M, M, 0, 0, 0, 0, 0, 0])).toBe(24)
  expect(prix('claude-opus-5-6', [0, 0, M, M / 2, M, 0, 0, 0])).toBe(6.7)
  expect(prix('claude-sonnet-4-5-20250929', [M, 0, 0, 0, 0, 10, 1, 1])).toBe(6.7)
  expect(prix('claude-opus-4-20250514', [M, 0, 0, 0, 0, 0, 0, 0])).toBe(15)
  expect(prix('claude-haiku-5-5', [100_000, 0, 0, 0, 0, 0, 0, 0])).toBe(0.01)
  expect(prix('claude-haiku-5-5', [200_000, 0, 0, 0, 0, 0, 0, 0])).toBe(0.1)
  expect(prix('claude-opus-9-1', [M, 0, 0, 0, 0, 0, 0, 0])).toBe(4)
})

test('une réponse relue ou copiée ne compte qu’une fois', () => {
  const un = [M, 0, 0, 0, 0, 0, 0, 0]
  const lues = lireReponses(
    [
      ligne('msg_1', 'A', '2026-12-28T11:00:00.000Z', 'claude-opus-5-6', un),
      ligne('msg_1', 'B', '2026-12-28T11:00:00.000Z', 'claude-opus-5-6', un),
      ligne('msg_2', 'B', '2026-12-28T11:30:00.000Z', 'claude-opus-5-6', un),
      ligne('msg_3', 'A', '2026-12-01T11:30:00.000Z', 'claude-opus-5-6', un),
    ].join('\n'),
  )
  const depenses: Depenses = new Map()
  ranger(depenses, lues)
  ranger(depenses, lues)
  expect(totalDepuis(depenses, NOW - 5 * HEURE)).toBe(8)
  expect(totalDeConversation(depenses, 'A')).toBe(8)
  expect(totalDeConversation(depenses, 'B')).toBe(8)
})

test('les tailles de fichiers sont lues, espaces compris, sans le total', () => {
  const tailles = lireTailles('     120 /Users/x/mon projet/a.jsonl\n      30 /b.jsonl\n     150 total\n')
  expect([...tailles]).toEqual([['/Users/x/mon projet/a.jsonl', 120], ['/b.jsonl', 30]])
})
