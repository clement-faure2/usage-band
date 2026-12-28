# usage-band

Un mod qui affiche tes limites, ton contexte et tes coûts au-dessus de la zone de saisie de Claude Code.

![Le bandeau avec ses trois lignes : Session, Semaine et Contexte](docs/apercu.png)

*Aperçu avec des données d'exemple.*

| Ligne | Ce qu'elle montre |
| :- | :- |
| **Session** | La limite de 5 heures, le temps avant le reset, le prix estimé et une prévision |
| **Semaine** | La limite hebdomadaire, le temps avant le reset, le prix estimé et une prévision |
| **Contexte** | Le remplissage de la conversation ouverte et son prix estimé depuis le premier message |

Les barres sont vertes, puis jaunes à 50 %, orange à 75 % et rouges à 90 %.

La **prévision** prolonge ta vitesse moyenne depuis le dernier reset : « tient jusqu'au reset », ou le moment où tu risques d'être bloqué. Elle apparaît après 10 minutes pour la session, et après 24 heures pour la semaine.

## Installation

### Avec Claude Code (le plus simple)

Colle cette phrase dans une session Claude Code, dans le terminal ou dans l'onglet Code de l'app :

> Installe ce mod en suivant son README : https://github.com/clement-faure2/usage-band

Accepte les commandes qu'il te propose, puis tape `/reload-plugins`. Le bandeau apparaît au-dessus de la zone de saisie.

### À la main

Dans le terminal :

```bash
claude plugin marketplace add clement-faure2/usage-band
claude plugin install usage-band@clement-faure2
```

Ouvre ensuite une nouvelle session, ou tape `/reload-plugins` dans une session ouverte.

### Étapes pour l'assistant

Si on t'a demandé d'installer ce mod :

1. Vérifie que `claude --version` donne 2.1.287 ou plus. Sinon, propose de mettre Claude Code à jour avant de continuer.
2. Lance les deux commandes de la partie « À la main ».
3. Si la commande `claude` est introuvable (app de bureau seule), clone plutôt le dépôt dans le dossier des skills : `git clone --depth 1 https://github.com/clement-faure2/usage-band ~/.claude/skills/usage-band`. N'utilise qu'une des deux méthodes, pour ne pas installer le mod en double.
4. Dis à la personne de taper `/reload-plugins` ou d'ouvrir une nouvelle session : tu ne peux pas le faire à sa place.

### Compatibilité

- **Claude Code 2.1.287 ou plus**, dans le terminal ou dans l'onglet Code de l'app Claude. Les mods ne s'affichent pas dans le chat ni dans Cowork.
- **macOS et Linux.** Sous Windows, les prix de Session et de Semaine ne sont pas calculés et restent à « … ».
- **Abonnement Claude** pour les lignes Session et Semaine. Avec une clé API, seule la ligne Contexte s'affiche.

### Mettre à jour ou enlever

```bash
claude plugin marketplace update clement-faure2
claude plugin update usage-band@clement-faure2
```

```bash
claude plugin uninstall usage-band@clement-faure2
```

## À savoir sur les prix

- **Ce sont des estimations** au tarif API. Avec un abonnement, l'usage compris dans le forfait n'est pas facturé en dollars.
- **Le mod fait lui-même le total.** Il lit l'historique local de Claude Code et applique les [tarifs publics](https://platform.claude.com/docs/en/about-claude/pricing) à chaque réponse, sous-agents compris. Quelques appels internes, comme le résumé automatique d'une longue conversation, n'y sont pas : Session et Semaine peuvent donc être un peu en dessous du compteur de Claude Code.
- **Seul Claude Code sur cet ordinateur est compté.** Le chat, le téléphone et les autres ordinateurs n'y sont pas, alors qu'ils comptent dans les pourcentages.

## Ce que le mod lit et écrit

- Il lit l'usage que Claude Code lui donne.
- Il lit l'historique local des 8 derniers jours (`~/.claude/projects`) avec `find`, `wc`, `tail` et `awk` : en entier à l'ouverture, puis seulement ce qui s'y ajoute. Il n'en tire que des dates, des modèles et des nombres de tokens, jamais le texte.
- Il ne garde dans son stockage que tes limites, pour les afficher dès l'ouverture, et ne fait aucun appel réseau.

## Développement

```
.claude-plugin/       manifeste du mod et catalogue pour l'installation
hooks/register.tsx    lecture de l'usage et affichage
hooks/calcul.ts       calculs : limites, prévision, prix, textes
hooks/historique.ts   lecture de l'historique local et tarifs des modèles
types/                types partagés
tests/                tests des calculs
```

```bash
claude --plugin-dir .      # essayer le mod, avec rechargement à chaque modification
claude plugin validate .   # vérifier la structure
claude plugin test         # lancer les tests
```

## Crédits

Basé sur le mod [aiblueprint](https://github.com/Melvynx/aiblueprint) de Melvyn. Licence [MIT](LICENSE).
