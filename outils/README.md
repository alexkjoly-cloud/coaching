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

## `bilan.js` : le rapport de bilan des conversations Claude

    node outils/bilan.js <export.xlsx>                tous les clients actifs, en bref
    node outils/bilan.js <export.xlsx> franz          le bilan complet de Franz
    node outils/bilan.js <export.xlsx> franz --semaine 6

L'export vient du connecteur Google Drive (`download_file_content`, format xlsx). Le
programme est relu dans l'appli du client, dans le dépôt. Rien n'est écrit : le rapport
sort à l'écran. Sa semaine par défaut : celle du dernier bilan complet s'il date de
moins de 8 jours, sinon la dernière semaine terminée.

Le rapport : l'essentiel (règle exo par exo, repos, récupération, poids, point des 4-6
semaines, alertes), le bilan du client en entier, chaque séance en tableau (prévu, fait,
la fois d'avant, lecture de la règle, repos réel), chaque exo depuis le début du bloc,
le volume par muscle, toutes les notes des 14 derniers jours, la semaine en cours, et
les règles d'interprétation (methode-alex qui décide, Hersovyac en lecture secondaire).

## `../commun/analyse.js` : le moteur commun

Utilisé par `coach.html` et par `bilan.js` : les deux voient les mêmes chiffres.

- **Repos réels** : l'écart entre les heures de saisie de deux séries qui se suivent
  (colonne MAJ, à la minute près). Il contient la série elle-même. Moins d'une minute :
  séries notées d'un coup, non mesurable. Une série tapée à la même minute qu'une autre
  série de la séance, ou que la note, a été notée en retard : écart écarté. Plus de 15 min :
  écarté. Écourté sous 70 % du repos prescrit dans l'appli, long au-dessus de 150 %
  (comme l'onglet de Franz).
- **Jour et durée d'une séance** : le groupe de saisies sans trou de plus de 75 min (une
  longue pause ne coupe pas la séance) ; un paquet tapé d'un coup (tout en moins de 2 min,
  le lendemain par exemple) ne l'emporte pas sur des séries notées en direct. C'est ce jour
  qui sert partout (ordre des séances, saisie douteuse, fois d'avant, semaine en cours).
- **Lecture des programmes** : les constantes de l'appli (`PROGRAMME`, `BLOCS`, `PROG_…`,
  `PLAN`, `PR_DEPUIS`…) sont relues telles quelles, avec les instructions de premier niveau
  qui les complètent (un bloc ajouté par une fonction appelée tout de suite, la boucle qui
  crée les variantes par club), puis parcourues : tout objet qui a un tableau `exos` est une
  séance. Rien qui touche à la page, au stockage, au réseau ou à une fonction de l'appli
  n'est exécuté (le moteur tourne aussi dans l'espace coach, sur le même site que les
  applis). Chaque semaine se lit avec la version de son bloc (fourchette, séries). Si une
  appli ne s'y prête pas, lecture par motifs.
- **Clubs** (appli d'Alexandre) : une séance par club (`base_club`), nommée avec son club
  (« 1 · Torse A · Bron »). Jamais de comparaison d'un club à l'autre : autres machines,
  charges notées à part.
- **`min` et `decide`** : `min:N` = séries à faire, toutes celles notées comptent (Philippe) ;
  `decide:N` = seules les N premières décident de la montée (Alexandre, comme son badge).
- **Début de bloc** : `desDe:N` (programme en blocs) ou `PR_DEPUIS = N` (technique revue)
  dans l'appli. À travers un début de bloc, la règle ne se juge pas et la tendance
  repart de là. La 1re semaine d'un programme (`1`, `desDe`, `PREMIERE_SEMAINE`) est une
  semaine de calage : une montée juste après n'est pas une faute. Un bloc qui garde le nom
  du précédent (copie pour changer deux exos) continue le même programme.
- **La fois d'avant** : dans la même séance, comme le guide de l'appli. La première fois dans
  une séance se compare à une autre séance du même club, à titre indicatif (pas de faute de
  règle). Une saisie douteuse (un seul exo, le même jour qu'une autre séance) n'est ni
  comparée ni prise comme référence.
- **Exo changé** : `depuis:N` sur un exo (nouvelle machine, même nom ou non) : ses
  comparaisons repartent de la semaine N, la baisse de charge n'est pas une baisse.
- **Exo qui évolue** : `evolue:N` avec `avant:{…}` (même nom, même machine, séries ou
  fourchette changées en semaine N) : chaque semaine se lit avec sa version, et la
  comparaison continue d'une semaine à l'autre (pas de nouveau départ comme avec `depuis`).
- **Exception** : `exception:"…"` sur un exo (décision d'Alexandre) : pas de jugement de la
  règle de charge, rappel en tête du rapport, « Aujourd'hui » affiche la consigne.
- **Charges différentes** : la référence des comparaisons est la plus lourde qui a atteint
  le bas de la fourchette (une montée partielle reste une montée : « monté de 10 kg sur 2
  séries sur 3 »). La charge conseillée pour la prochaine fois est la même, ou la plus
  légère pour un client marqué `unifier:'legere'` dans `CLIENTS` (Philippe, comme son
  appli depuis le 07/12). Les répétitions se comparent sur les séries communes.
- **Série notée un autre jour** que sa séance : notée avant, sans doute une autre séance
  (mauvais onglet) ; notée après coup, un rattrapage de mémoire. Signalée dans les deux cas.
- **Tendance du bloc** : chaque exo fait au moins deux fois sur les 4 dernières semaines
  du bloc, première fois contre dernière (charge, sinon répétitions moyennes). La
  majorité monte (60 %) : « ça monte » ; la moitié stagne ou baisse : « ça stagne ».
  Croisé avec la récupération du bilan, ça donne la branche de l'arbre de décision.
- **Récupération** (repère de l'outil, pas de la méthode) : bonne si sommeil ≥ 7,
  énergie ≥ 7 et fatigue ≤ 5 ; mauvaise si sommeil ≤ 5, énergie ≤ 5 ou fatigue ≥ 7.
- **Volume par muscle** : séries avec au moins une répétition notée ; le muscle est le
  début de la cible écrite dans l'appli (premier muscle = 1, second = 0,5).
- **Poids** : pente des 4 dernières semaines du bilan, comparée à `gainMin`/`gainMax`
  quand l'appli en a.
- **Notes** : une phrase qui nomme l'exo (ses deux premiers mots, un mot précis, une
  abréviation comme « rdl », « rehaussement » pour les haussements) est rattachée à l'exo.
  Si la partie de la phrase qui en parle dit un autre matériel ou un autre lieu (machine
  cassée, barre libre au lieu de la Smith, « pas à la Smith mais… »), ou une
  technique, une prise, un réglage revus : la comparaison ne vaut pas, cette fois-ci et la
  suivante, la tendance repart après, et sur un autre matériel pas de « prêt à monter ».
- **Signaux** (tour, cartes de l'espace coach) : la dernière fois de chaque exo encore au
  programme (pas d'un bloc terminé, pas retiré de sa séance) ; une comparaison qui ne vaut
  pas (nouvelle machine, note, nouveau bloc, autre séance) n'en donne aucun.
- **Yo-yo** (idée Hersovyac) : au moins 3 changements de sens sur les dernières fois.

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
