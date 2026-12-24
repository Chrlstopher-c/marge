# Direction artistique : « La copie »

Une copie corrigée par quelqu'un de bienveillant. Le texte est à toi, l'encre rouge reste dans la marge.

## Principes

1. **La page d'abord.** Une feuille posée sur un bureau. Les outils restent autour.
2. **La marge parle, le texte ne bouge pas.** Une correction se lit en face de sa ligne et s'applique d'un clic.
3. **La couleur a un sens.** Rouge : orthographe. Ambre : grammaire. Vert : fait. Bleu : lien et focus.
4. **On retrouve tout.** Carnets reconnaissables à leur couverture, étiquettes, épingles, Ctrl+P.
5. **Aucun contrôle natif.** Menus, interrupteurs, curseurs et cases sont dessinés par l'app : rien ne ressemble à un widget GTK.
6. **Léger.** Ni flou ni effet coûteux ; seules l'opacité et la position s'animent, et tout se coupe.

## Couleurs

Définies dans `src/styles/tokens.css`.

| Rôle | Jour | Nuit |
|---|---|---|
| Bureau | `#f0ede5` | `#0c0d10` |
| Feuille | `#fdfcf8` | `#16181e` |
| Encre | `#1c2340` | `#ecebe6` |
| Réglure | bleu à 12 % | bleu à 8,5 % |
| Orthographe | `#cc2b45` | `#ff4d6a` |
| Grammaire | `#a35f00` | `#f0a030` |
| Fait | `#0c8a62` | `#00c781` |
| Lien, focus | `#2563d9` | `#4a9eff` |

## Typographie

- **Fraunces** : titres et texte par défaut.
- **Instrument Sans** : l'interface.
- **Caveat** : la voix du correcteur et les rares mots écrits « à la main ».
- **JetBrains Mono** : code, ou tout le texte si on préfère.

Grille verticale de 32 px : le texte, la réglure et les annotations partagent la même ligne.

## Écrans

- **Bibliothèque** : saisie rapide, étagère de carnets, puis des fiches à marge rouge groupées par période, en grille ou en liste.
- **Note** : la marge à gauche, le texte à droite, aperçu à la demande. La réglure court sur toute la feuille, la colonne de texte reste bornée.
- **Feuille manuscrite** : plein écran, barre flottante. Elle reste claire la nuit, les encres sont faites pour le papier.
- **Recherche** (Ctrl+P) : notes et actions dans la même liste.
- **Réglages** : Apparence, Correction, Manuscrit, Performance, Raccourcis.

## Comportements

- Aucune sauvegarde manuelle. Une modification faite ailleurs n'est jamais écrasée : Marge écrit une copie `-conflit`.
- La corbeille est un dossier (`~/Notes/.trash`), rien n'est détruit.
- LanguageTool démarre à la première vérification, s'arrête après 5 minutes d'inactivité et meurt avec l'app.
