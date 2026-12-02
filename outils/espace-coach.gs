/**
 * ESPACE COACH : lecture de la Sheet « SUIVI FINAL ! » pour coach.html
 * © 2026 Alexandre Joly. Tous droits réservés.
 *
 * À coller dans un NOUVEAU fichier du projet Apps Script qui reçoit déjà les
 * séances des applis (Fichier > + > Script, nom : EspaceCoach). Ce fichier
 * n'ajoute qu'une lecture : il ne touche pas au doPost des applis.
 *
 * La clé : coach.html la fabrique et te donne ce fichier déjà rempli
 * (Réglages > Connecter la Sheet). Elle ne doit jamais être écrite dans le
 * dépôt GitHub, qui est public : sans elle, cette lecture ne renvoie rien.
 *
 * Mise en ligne, sans changer l'adresse des applis :
 * Déployer > Gérer les déploiements > crayon > Version : Nouvelle version > Déployer.
 */
var CLE_COACH = 'COLLE_LA_CLE_ICI';
var ID_SHEET = '1KVVjEU4onfNoesgMpgqpj7ZghiggfGJ9j_MreO7CbDQ';
var ONGLETS_IGNORES = ['Feuille 1', 'Formules'];

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!CLE_COACH || CLE_COACH.length < 16 || CLE_COACH === 'COLLE_LA_CLE_ICI' || p.cle !== CLE_COACH) {
    return sortieCoach_({ ok: false, erreur: 'cle' });
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(ID_SHEET);
  var onglets = {};
  ss.getSheets().forEach(function (sh) {
    var nom = sh.getName();
    if (ONGLETS_IGNORES.indexOf(nom) >= 0) return;
    if (p.client && p.client !== nom) return;
    var n = sh.getLastRow(), m = Math.min(sh.getLastColumn(), 12);
    if (n < 1 || m < 1) { onglets[nom] = []; return; }
    onglets[nom] = sh.getRange(1, 1, n, m).getValues()
      .filter(function (r) { return r.some(function (c) { return c !== '' && c !== null; }); })
      .map(function (r) { return r.map(function (c) { return c instanceof Date ? c.toISOString() : c; }); });
  });
  return sortieCoach_({ ok: true, genere: new Date().toISOString(), fuseau: ss.getSpreadsheetTimeZone(), onglets: onglets });
}

function sortieCoach_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
