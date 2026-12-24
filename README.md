# Marge

Prise de notes pour Arch Linux, avec la correction annotée dans la marge comme sur une copie.

## Installer

Télécharge [`install-marge.sh`](https://github.com/Chrlstopher-c/marge/releases/latest/download/install-marge.sh), puis :

```bash
bash install-marge.sh
```

Le même script sert à mettre à jour. Désinstaller : `sudo pacman -R marge`.

## Ce qu'elle fait

- Notes en `.md`, `.txt` et `.html` dans `~/Notes` ; un dossier = un carnet, `#mot` = une étiquette.
- Le Markdown s'affiche mis en forme pendant qu'on écrit ; la syntaxe ne réapparaît que sous le curseur.
- `/` en début de ligne : titres, listes, cases à cocher, citation, code, date, dessin.
- Orthographe à la frappe (Hunspell), grammaire à la pause (LanguageTool local). Rien ne sort de la machine.
- Feuille manuscrite à la tablette, avec pression, surligneur, gomme et papier au choix.
- Bibliothèque en grille ou en liste, carnets, étiquettes, épingles, corbeille récupérable.
- Aperçu Markdown / HTML, export HTML, DOCX et PDF (`pandoc-cli` et `typst`).
- Deux thèmes (copie de jour, copie de nuit) et un mode léger pour les petites machines.

## Raccourcis

| Touches | Action |
|---|---|
| Ctrl+P ou Ctrl+K | Chercher une note ou une action |
| Ctrl+N | Nouvelle note |
| Ctrl+L | Bibliothèque |
| Ctrl+D | Dessiner dans la note |
| Ctrl+E | Écrire / côte à côte / aperçu |
| Ctrl+B, Ctrl+I | Gras, italique |
| Ctrl+, | Réglages |
| Ctrl+\\ | Replier la barre latérale |

Sur la feuille : `P` stylo, `M` surligneur, `E` gomme, `1` à `5` pour l'encre, `Ctrl+Z` / `Ctrl+Maj+Z`, `Échap` pour terminer.

## Tablette graphique

WebKitGTK ne transmet pas la pression du stylet, donc Marge la lit directement dans GTK
(`src-tauri/src/tablet.rs`). Vérifié avec une souris sur écran virtuel, **pas encore avec une vraie tablette**.
La pression est active quand la feuille affiche « Stylet détecté ». Sinon, vérifie que le système
voit la tablette comme un stylet : `libinput list-devices` doit montrer la capacité `tablet`.

## Développer

```bash
npm ci
npx tauri dev
cargo test --manifest-path src-tauri/Cargo.toml
```

`cargo test -- --ignored` teste la grammaire avec un vrai `languagetool`.
