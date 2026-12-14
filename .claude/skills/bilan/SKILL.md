---
name: bilan
description: Le bilan hebdo complet d'un client d'Alexandre, du téléchargement de la Sheet jusqu'au message prêt à envoyer. À lancer dès qu'Alexandre écrit « bilan » (seul ou presque : « bilan », « bilan stp », « fais le bilan », « bilan de la semaine ») dans la conversation attitrée à un client, sans rien lui demander d'autre.
---

# Le bilan d'un client, quand Alexandre écrit « bilan »

Alexandre écrit juste « bilan » : tu fais tout, sans question, dans cet ordre. Il a des
migraines : il veut le résultat fini, pas un échange.

## 0. Quel client

C'est **le client que suit cette conversation** : celui de son premier message, de son
travail passé, de sa branche git (`claude/franz-…`). L'identifiant est l'onglet de la
Sheet et la clé de `CLIENTS` dans `commun/analyse.js` (`franz`, `alexis`, `philippe`…).
Si la conversation ne suit aucun client précis (comme celle des outils), lance le tour
(`node outils/bilan.js <fichier.xlsx>`) et demande pour qui faire le bilan.
**Julie n'est pas une cliente** : on lui fait un point si Alexandre le demande, jamais
une relance ni une réclamation de bilan.

## 1. Les données, fraîches et en entier

1. `git fetch origin && git merge --ff-only origin/main` (ou fusionner) : le programme
   de l'appli a peut-être changé depuis une autre conversation.
2. Exporter la Sheet avec le connecteur Google Drive : `download_file_content`, fileId
   `1KVVjEU4onfNoesgMpgqpj7ZghiggfGJ9j_MreO7CbDQ`, exportMimeType
   `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`. **Jamais
   `read_file_content`** : il tronque les onglets et fait croire qu'un client n'a rien noté.
3. `node outils/bilan.js <fichier.xlsx> <client>` (la semaine est choisie toute seule ;
   `--semaine N` si Alexandre en nomme une). **Lire le rapport en entier**, les 8 parties.
4. Lire la partie du client dans `SUIVI.md` (décisions prises, consignes en cours,
   exceptions, ce qui a été promis au client, règle d'ajustement de sa diète) et son appli
   `suivi_<client>.html` si une décision touche au programme ou à la diète (cible du jour
   ou de la semaine, journées, paliers, `exception`, `depuis`).
5. Charger le skill `methode-alex` (il décide) ; `methode-hersovyac` en lecture
   secondaire si besoin (désaccord : `methode-alex` gagne, ou on pose la question).

## 2. Ce qu'on passe en revue, sans rien sauter

Le rapport a tout. Pour chaque point, ce qu'on en tire :

- **Les séances** : combien sur combien prévues, les jours, la durée. Une saisie douteuse
  (mauvais onglet), une série notée un autre jour : à dire, pas à interpréter.
- **Les charges, exo par exo** (partie 1, puis le tableau de la partie 3) :
  - qui est **prêt à monter** au prochain passage (le haut partout, une seule charge) ;
  - qui est **monté trop tôt**, qui **pouvait monter** et est resté ;
  - **plusieurs charges** dans la même séance : la charge à garder ;
  - **en baisse** : chercher pourquoi (note, repos, sommeil) avant de conclure ;
  - **stagnation** depuis 3 séances ou plus, **yo-yo** ;
  - ce que l'outil met de côté (nouvelle machine, note qui parle de matériel ou de
    technique, nouveau bloc, exception d'Alexandre, autre séance) : ce n'est pas une
    régression, et une exception ne se « corrige » pas.
- **Les repos réels** : écourtés (surtout si les reps chutent d'une série à l'autre :
  c'est la première chose à corriger), trop longs (la séance s'allonge), non mesurables
  (séries notées d'un coup : lui rappeler de noter chaque série au moment où il la fait).
- **Les notes** du client, **en entier** (parties 3 et 6) : douleur ou gêne (alerte en
  partie 1), machine changée, ressenti, questions posées. Répondre à chaque question.
- **Son bilan** (partie 2) : sommeil, énergie, fatigue, nutrition, ressenti, difficultés,
  questions. La récupération (bonne, moyenne, mauvaise) pèse sur le volume.
- **Le poids** : la moyenne de la semaine, jamais une pesée seule ; la tendance contre la
  cible de son appli ou de `SUIVI.md` (prise de masse 0,25 à 0,5 % par semaine, sèche
  selon la méthode). Pesées manquantes : le dire.
- **La diète** : les calories déclarées contre la cible (dans l'appli ou `SUIVI.md`),
  puis la **règle d'ajustement du client** appliquée sur la moyenne de la semaine (pas
  une semaine isolée si sa règle demande deux semaines). **Les protéines ne bougent
  jamais.** Si la cible change, l'écrire partout où elle vit (appli, `SUIVI.md`), et si
  le client a des journées types, les recalculer toutes.
- **Les mensurations** : tour de taille et onglet Corps (partie 1). Le tour de taille
  départage un poids qui monte (muscle ou gras).
- **Le volume par muscle** (partie 5) contre le repère (10 à 20 séries, plancher 12 pour
  un muscle prioritaire), et **le point des 4-6 semaines** avec l'arbre de décision de la
  méthode quand le bloc y arrive.
- **Ce qui reste incertain** (une valeur douteuse, une note ambiguë, une donnée qui
  manque) : le dire à Alexandre au lieu de trancher à sa place.

## 3. Ce que tu rends à Alexandre

1. **Quelques puces courtes** : ce qui monte, ce qui bloque et pourquoi, poids et diète,
   la décision proposée (charges, diète, volume), ce qui reste incertain.
2. **Le message au client**, dans un bloc prêt à copier sur WhatsApp :
   - la voix d'Alexandre, tutoiement, phrases simples et parlées ;
   - pas de tiret cadratin, aucun marqueur d'IA, pas d'absolu ;
   - ce qu'il a bien fait d'abord (précis, avec ses chiffres), puis les consignes de la
     semaine qui vient : exo par exo ce qui monte et de combien, ce qu'on garde, les
     repos, la diète (le chiffre s'il change), les pesées, la réponse à ses questions ;
   - aéré, sans pavé ; pas de chiffre de santé qu'il n'a pas lui-même donné.
3. **Proposer** la mise à jour de `SUIVI.md` (date, chiffres, décisions) et de l'appli
   quand une décision est prise. Alexandre valide, puis : écrire, `git fetch`, fusionner
   `origin/main`, pousser la branche puis `main` en avance rapide, jamais de push forcé,
   et vérifier que les SHA concordent. Un changement d'appli n'est visible par le client
   qu'une fois sur `main`.

## Toujours

- **Le dépôt est public** : aucune donnée de santé (poids, mensurations, contenu des
  bilans et des notes), aucun nom de famille, téléphone ou pseudo dans un fichier du dépôt
  ou un message de commit. Le rapport reste dans la conversation.
- **Ne jamais écrire dans l'appli d'un client pour tester** (la saisie part dans la Sheet
  à son nom). **Ne jamais contacter un client** : Alexandre envoie tout.
- Diurétiques : jamais. Eau et sel : on n'y touche pas par défaut.
