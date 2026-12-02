# outils

## L'espace coach : `../coach.html`

Le tableau de bord des coachés, en direct. Adresse :
https://alexkjoly-cloud.github.io/coaching/coach.html

La page ne contient **aucune donnée**. À l'ouverture, elle lit la Sheet
`SUIVI FINAL !` par l'Apps Script des applis, avec une clé qui reste sur les
appareils d'Alexandre. Sans la clé, la lecture ne renvoie rien. Elle peut
aussi lire un export `.xlsx` de la Sheet, sans aucune connexion.

Ce qu'elle montre :

- **En cours** : une carte par client actif (saisie depuis moins de 21 jours) avec
  les jours de séance de la semaine, le dernier bilan (ou celui qui manque), une
  note à vérifier (douleur, gêne, blessure dans les notes des 14 derniers jours),
  et les exos où la règle de progression mérite un œil.
- **Le fil** : tout ce qui est arrivé depuis « Tout marquer comme vu ».
- **La fiche client** : les séances semaine par semaine (chaque exo comparé à la
  fois d'avant), la progression exo par exo (à regarder d'abord, ou par séance),
  les bilans (poids, taille, notes sur 10, textes) et toutes les notes.

### Ce qu'elle calcule

- La règle vient de `../commun/plus.js`, la même que dans les applis : on ne
  monte que quand le haut de la fourchette est atteint sur toutes les séries, avec
  une seule charge. Une charge laissée vide après la première série compte comme
  la même charge, et un chiffre oublié ou doublé (« 6 » au milieu de « 65 ») est lu
  comme la charge des autres séries, avec la puce « faute de frappe ? ».
- Les fourchettes ne sont pas dans la Sheet : la page les relit dans le code de
  chaque appli (`pres:'3 × 8-12'` ou `reps:[10,15]`). Une appli modifiée est donc
  suivie toute seule.
- « Monté trop tôt » : la charge a monté alors que la fois d'avant n'avait pas le
  haut partout. « Pouvait monter » : le haut partout, et la charge n'a pas bougé.
  « Stagne » : 3 séances ou plus sans charge ni répétition en plus.
- Une séance d'un seul exo, le même jour qu'une vraie séance, est signalée comme
  un probable mauvais onglet et n'est pas comptée.
- Un exo qui change de séance (nouveau programme) se compare à sa dernière fois
  ailleurs, de préférence avec la même fourchette.
- Un bilan compte comme rempli s'il a une note sur 10 ou un ressenti : le poids
  seul se note en cours de semaine. Il est réclamé seulement aux clients marqués
  `bilan:true` dans `CLIENTS`, et à partir du samedi pour la semaine en cours.

### Nouveau client

Ajouter sa ligne dans `CLIENTS` en haut du script de `coach.html` (prénom, fichier
de l'appli, `bilan:true` s'il a un bilan à rendre). Sans ça, il apparaît quand même,
avec l'appli supposée `suivi_<onglet>.html`.

## `espace-coach.gs`

La lecture côté Google, à coller une fois dans le projet Apps Script de la Sheet
(un fichier à part : le `doPost` des applis n'est pas touché). La page fabrique la
clé et donne ce fichier déjà rempli (Réglages). **La clé ne va jamais dans ce
dépôt, qui est public.** Mise en ligne sans changer l'adresse des applis :
Déployer, Gérer les déploiements, crayon, Nouvelle version.

## `lire.py` et `perf.py`

Lecture de l'export xlsx dans une session Claude (openpyxl) : en-tête et premières
lignes, puis perfs, bilans et notes d'un onglet. La lecture directe par le
connecteur tronque autour de 226 lignes par onglet : toujours passer par l'export.

## `tableau_coaches.html`

L'ancien tableau, dont les données étaient figées dans le fichier (poids et notes
de clients, sur un site public). Vidé le 02/12/2026 : il renvoie vers l'espace coach.
