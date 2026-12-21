# Le coaching d'Alexandre Joly · consignes pour Claude

Ce dépôt contient les applis de suivi des clients (publiées par GitHub Pages), l'espace
coach et l'outil de bilan. La mémoire du suivi est dans `SUIVI.md` : la lire avant toute
décision sur un client. La méthode est dans le skill `methode-alex` : le charger.

## Ce qui ne se discute pas

- **Le dépôt est public.** Aucun nom de famille, téléphone, email ou pseudo, et aucune
  donnée de santé (poids, mensurations, contenu des bilans et des notes) dans un fichier
  du dépôt ou un message de commit. Les rapports de bilan restent dans la conversation.
- **Ne jamais écrire dans l'appli d'un client pour tester** : la saisie part dans la Sheet
  à son nom. Dans un test au navigateur, bloquer toute requête qui n'est pas locale.
- **Ne jamais contacter un client.** Alexandre envoie tout.
- Julie n'est pas une cliente : aucun bilan à réclamer, aucune relance.
- La clé de l'espace coach ne s'écrit nulle part.
- Diurétiques : jamais. Eau et sel : on n'y touche pas par défaut.

## Faire un bilan

**Quand Alexandre écrit juste « bilan »** dans la conversation attitrée à un client :
faire tout le bilan de ce client, sans rien lui demander, en suivant le skill
`.claude/skills/bilan/SKILL.md` (données fraîches, tout passé en revue : séances,
charges, repos, notes, bilan, poids, diète, mensurations, volume ; puis les puces pour
Alexandre et le message au client prêt à copier). Le client, c'est celui que suit la
conversation.

Pour « fais le bilan de Franz », « quelqu'un a fait son bilan ? », « regarde ses séances » :

1. **Exporter la Sheet** avec le connecteur Google Drive : `download_file_content`, fileId
   `1KVVjEU4onfNoesgMpgqpj7ZghiggfGJ9j_MreO7CbDQ`, exportMimeType
   `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`. Jamais
   `read_file_content` : il tronque les onglets et fait croire qu'un client n'a rien noté.
2. **Lancer l'outil** sur le fichier téléchargé (le chemin est donné par le connecteur) :
   - `node outils/bilan.js <fichier.xlsx>` : le tour de tous les clients actifs ;
   - `node outils/bilan.js <fichier.xlsx> franz` : le bilan complet d'un client
     (`--semaine N` pour une autre semaine que celle qu'il choisit).
3. **Lire le rapport en entier**, puis la partie du client dans `SUIVI.md` (décisions
   déjà prises, consignes en cours, ce qui a été promis).
4. **Interpréter** avec `methode-alex`, qui décide, et `methode-hersovyac` en lecture
   secondaire (en cas de désaccord, `methode-alex` gagne ou on demande à Alexandre).
   La partie 1 du rapport dit déjà ce que la règle demande exo par exo ; la partie 8
   rappelle les règles d'interprétation. Le rapport signale ce qui fausse une lecture
   (une note qui parle de machine, une série non notée, un mauvais onglet, une faute de
   frappe, un nouveau bloc) : en tenir compte, et dire à Alexandre ce qui reste incertain.
5. **Rendre à Alexandre** quelques puces (ce qui monte, ce qui bloque et pourquoi, la
   décision proposée), puis le message au client dans un bloc prêt à copier : tutoiement,
   sa voix, phrases simples, pas de tiret cadratin, aucun marqueur d'IA, pas d'absolu.
   Alexandre a des migraines : pas de pavé.
6. **Proposer** la mise à jour de `SUIVI.md` et de l'appli quand une décision est prise.

L'espace coach (`coach.html`) affiche les mêmes chiffres : il utilise le même moteur
(`commun/analyse.js`) et la même règle (`commun/plus.js`).

## Les fichiers

- `suivi_<client>.html` : une appli par client. Le programme est dans `PROGRAMME`
  (ou `BLOCS`) : `pres:'3 × 8-12'`, `repos:'2 min'`, la cible (`target`) commence par le
  muscle. L'outil, l'espace coach et « Aujourd'hui » relisent ces objets tels quels : garder
  les champs à jour quand on modifie un programme, et écrire chaque décision dans le
  programme, pas seulement dans SUIVI.md :
  - un nouveau bloc (`desDe`) ou une technique revue (`PR_DEPUIS`) : les comparaisons
    repartent de là, et la 1re semaine d'un programme sert à caler les charges ;
  - un exo sur une nouvelle machine ou une nouvelle version : `depuis:N` sur l'exo (avec
    `avant:{…}` si le nom change) ;
  - le même exo, sur la même machine, qui change de séries ou de fourchette : `evolue:N` avec
    `avant:{series:2, pres:'2 × 10-15'}` (appli de Franz) : la comparaison continue, et la
    dernière fois se juge avec ses propres séries ;
  - `min:N` : le nombre de séries à faire (la dernière est facultative), et toutes celles
    qui sont notées comptent pour la règle (appli de Philippe) ;
  - `decide:N` : seules les N premières séries décident de la montée, la suivante est en
    plus (appli d'Alexandre, comme son badge « Monte la charge ») ;
  - **une exception décidée par Alexandre** sur un exo : `exception:"…"`, écrite pour le
    client (« Aujourd'hui » l'affiche à la place de la règle ; l'outil de bilan ne la compte
    plus comme une faute et la rappelle en tête du rapport).
- `commun/plus.js` : la règle de progression, et dans les applis « Aujourd'hui » et la Courbe.
- `commun/analyse.js` : le moteur commun. `outils/bilan.js` : l'outil de bilan.
- `outils/README.md` : le détail de ce qui est calculé et comment.

## Pousser

Plusieurs conversations travaillent en même temps (une par client, une pour l'appli
d'Alexandre) : `git fetch` avant de toucher à une appli, fusionner `origin/main` avant
de pousser, jamais de push forcé. **GitHub Pages publie `main`** : un changement d'appli
n'est visible par le client qu'une fois sur `main`.
