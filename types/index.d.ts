// Ce qui s'affiche au bout d'une ligne.
export type Prevision = { texte: string; niveau: 'ok' | 'alerte' | 'bloque' }

export type Ligne = {
  cle: 'session' | 'semaine' | 'contexte'
  nom: string
  percent: number
  detail: string
  // Pour les fenêtres étroites.
  detailCourt: string
  prix: string
  prevision?: Prevision
  mention?: string
}

declare module 'claude-code' {
  interface PluginState {
    'usage-band': { lignes: Ligne[] | null }
  }
}
