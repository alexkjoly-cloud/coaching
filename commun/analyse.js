/*
  © 2026 Alexandre Joly. Tous droits réservés.
  Ce code est une œuvre protégée par le droit d'auteur (Code de la propriété
  intellectuelle, art. L112-2 et L122-6). Toute reproduction, adaptation ou
  réutilisation, totale ou partielle, sans l'autorisation écrite de l'auteur
  est interdite et constitue une contrefaçon (art. L335-3).

  MOTEUR D'ANALYSE · une seule lecture des données de suivi, pour l'espace coach
  (coach.html, dans le navigateur) et pour l'outil de bilan des conversations Claude
  (outils/bilan.js, sous Node). Les deux voient donc exactement les mêmes chiffres.

  Entrée : les onglets de la Sheet « SUIVI FINAL ! » (tableaux de lignes) et le code
  des applis (fourchettes, repos prescrits, muscles). La règle de progression vient
  de commun/plus.js. Ce fichier ne contient aucune donnée de client.
*/
(function(racine, fabrique){
  const enNode = typeof module==='object' && module.exports;
  const R = enNode ? require('./plus.js').Regle : racine.SuiviPlus.Regle;
  const api = fabrique(R);
  if(enNode) module.exports = api; else racine.SuiviAnalyse = api;
})(typeof self!=='undefined' ? self : this, function(R){
'use strict';
const J = 864e5;

/* ============================== LES CLIENTS ==============================
   Un onglet de la Sheet par appli. bilan:true = un bilan hebdo est attendu.
   reposDefaut (secondes) : quand l'appli donne un seul repos pour tout.
   rotation:true = séances faites à la suite, sans jour fixe dans la semaine. */
const CLIENTS = {
  franz:          {nom:'Franz',    appli:'suivi_franz.html',  bilan:true, seancesSemaine:5},
  // unifier:'legere' : quand ses charges diffèrent d'une série à l'autre, la référence est la plus légère (07/12).
  // 10/12 : 3 full body A, B, C à la suite ; dès la S3 (23/12) A et B en roulement, 2 par semaine au minimum, 3 quand il peut.
  alexis:         {nom:'Alexis',   appli:'suivi_alexis.html', bilan:true, rotation:true, seancesSemaine:2},
  // 18/12 : séances en salle avec Alexandre, deux full body A et B à la suite. Pas de bilan, pas de diète (16 ans).
  zayneb:         {nom:'Zayneb',   appli:'suivi_zayneb.html', bilan:false, rotation:true, seancesSemaine:3},
  philippe:       {nom:'Philippe', appli:'suivi_philippe.html', bilan:false, reposDefaut:120, rotation:true, unifier:'legere'},
  julie:          {nom:'Julie',    appli:'suivi_julie.html',  bilan:false, seancesSemaine:3},
  jean:           {nom:'Jean',     appli:'suivi_jean.html',   bilan:true},
  alexia:         {nom:'Alexia',   appli:'suivi_alexia.html', bilan:true},
  leo:            {nom:'Léo',      appli:'suivi_leo.html'},
  max:            {nom:'Max',      appli:'suivi_max_8semaines.html'},
  theo:           {nom:'Théo',     appli:'suivi_theo.html'},
  romain:         {nom:'Romain',   appli:'suivi_romain.html'},
  'archive max':  {nom:'Max · cycle 1', appli:null, archive:true},
  alexandre_test: {nom:'Toi',      appli:'suivi_alexandre_fbeod.html', moi:true},
};
const IGNORES = new Set(['feuille 1','formules']);
const ACTIF_JOURS = 21;
function fichierAppli(id){ const c=CLIENTS[id]; return c ? c.appli : `suivi_${id}.html`; }
function nomClient(id){ return (CLIENTS[id] && CLIENTS[id].nom) || (id.charAt(0).toUpperCase()+id.slice(1)); }

/* ============================== OUTILS ============================== */
const JOURS = ['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'];
const deux = n => String(n).padStart(2,'0');
const jj = d => `${deux(d.getDate())}/${deux(d.getMonth()+1)}`;
const hm = d => `${deux(d.getHours())}:${deux(d.getMinutes())}`;
const jour = d => `${JOURS[d.getDay()]} ${jj(d)}`;
function debutSemaine(d){ const x=new Date(d); x.setHours(0,0,0,0); x.setDate(x.getDate()-((x.getDay()+6)%7)); return x; }
// MAJ de la Sheet : numéro de série Excel (heure de Paris) ou date ISO (lecture en direct).
function versDate(v){
  if(v===null || v===undefined || v==='') return null;
  if(typeof v==='number' || /^\d+(\.\d+)?$/.test(String(v).trim())){
    const x=parseFloat(v); if(!(x>20000 && x<80000)) return null;
    const j=Math.floor(x), s=Math.round((x-j)*86400);
    return new Date(1899,11,30+j,0,0,s);
  }
  const d=new Date(v); return isNaN(d) ? null : d;
}
const txt = v => (v===null||v===undefined) ? '' : String(v).trim();
const nb = v => R.nombre(v);
function decode(s){
  return String(s||'').replace(/&rsquo;|&#8217;|&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/&laquo;/g,'«').replace(/&raquo;/g,'»')
    .replace(/&eacute;/g,'é').replace(/&egrave;/g,'è').replace(/&agrave;/g,'à').replace(/&amp;/g,'&').replace(/&#(\d+);/g,(m,n)=>String.fromCharCode(+n));
}
function norm(s){ return decode(s).replace(/’/g,"'").normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim(); }
function sansAccent(s){ return norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g,''); }
function mediane(a){ if(!a.length) return null; const b=[...a].sort((x,y)=>x-y), m=Math.floor(b.length/2); return b.length%2 ? b[m] : (b[m-1]+b[m])/2; }
function duree(s){ if(s===null||s===undefined) return ''; s=Math.round(s); const m=Math.floor(s/60), r=s%60; return m ? `${m} min${r?' '+deux(r):''}` : `${r} s`; }

/* ============================== LES PROGRAMMES ==============================
   La Sheet ne contient ni fourchette, ni repos prescrit, ni muscle : on les relit dans
   le code de chaque appli. Une appli modifiée est donc suivie toute seule. */
function unq(s){ return String(s).replace(/\\(['"\\])/g,'$1').replace(/\\n/g,' '); }
// « 4,5 min », « Repos 2 min », « 90 s », « 2 min 30 », « 4 à 5 min » → secondes
function reposSec(t){
  const m=/(\d+(?:[.,]\d+)?)\s*(?:(?:à|-|–)\s*(\d+(?:[.,]\d+)?)\s*)?(min|s)\b(?:\s*(\d{1,2})\b(?!\s*(?:kg|reps?|s\b|min)))?/.exec(decode(t));
  if(!m) return null;
  let v=parseFloat(m[1].replace(',','.'));
  if(m[2]) v=(v+parseFloat(m[2].replace(',','.')))/2;
  let s = m[3]==='min' ? v*60 : v;
  if(m[3]==='min' && m[4]) s+=parseInt(m[4],10);
  return s>=15 && s<=900 ? Math.round(s) : null;
}
/* Le muscle visé, lu dans la cible écrite par Alexandre (« Grand dorsal · RIR 1-2 · … »).
   Le premier muscle nommé compte 1, un second compte 0,5 (le compte indirect de la méthode). */
const MUSCLES = [
  [/moyen fessier|abduct/, 'Moyen fessier'], [/adduct|interieur des? cuisses?/, 'Adducteurs'],
  [/fessier|fessiers|glute/, 'Fessiers'], [/ischio|arriere des cuisses/, 'Ischios'],
  [/quadri|\bquad|avant des cuisses|droit femoral/, 'Quadriceps'], [/mollet|soleaire/, 'Mollets'],
  [/arriere d'epaule|arriere des epaules|deltoide posterieur|deltoide arriere|arriere d’epaule/, "Arrière d'épaule"],
  [/deltoide lateral|deltoide moyen|lateral|epaules? \(|^epaules?$/, 'Épaules (latéral)'], [/deltoide anterieur|avant d'epaule/, "Avant d'épaule"],
  [/lombaire|bas du dos/, 'Lombaires'], [/trapez/, 'Trapèzes'], [/haut du dos|milieu du dos|rhombo/, 'Haut du dos'], [/dorsal|grand rond|^dos\b|\bdos$/, 'Dos (grand dorsal)'],
  [/pec/, 'Pectoraux'], [/biceps|brachial/, 'Biceps'], [/triceps/, 'Triceps'],
  [/abdo|grand droit|oblique/, 'Abdos'], [/avant-bras|avant bras/, 'Avant-bras'],
  [/cuisses/, 'Quadriceps'],
];
function musclesDe(cible){
  const t=decode(cible); if(!t) return [];
  const segs=t.split(/\s*·\s*/), p0=segs[0].split(/\.\s+/);
  // premier : le morceau qui nomme le muscle principal. Un nom inconnu n'est retenu que si le morceau
  // est court et propre (pas de chiffre, pas de « : ») : sinon c'est une phrase, pas un muscle.
  const lire=(m, premier)=>{
    const noms=[], propre=premier && m.length<=40 && !/[:\d]/.test(m);
    m.split(/\s+et\s+|\s*,\s*|\s*\+\s*/).forEach(p=>{
      const s=sansAccent(p).replace(/\s+en position.*$/,'').trim(); if(!s || s.length>40) return;
      const trouve=MUSCLES.find(([re])=>re.test(s));
      if(trouve) noms.push(trouve[1]); else if(propre && !noms.length && s.length<=28) noms.push(p.trim().charAt(0).toUpperCase()+p.trim().slice(1));
    });
    return noms;
  };
  let noms=lire(p0[0], true);
  // Une précision ajoutée devant le muscle (« Fourchette 6-12 depuis le 06/12 : … Dos · largeur ») :
  // le muscle est alors la dernière phrase du premier morceau.
  if(!noms.length && p0.length>1) noms=lire(p0[p0.length-1], true);
  if(segs.length>1){ const m=segs[1].split(/\.\s/)[0]; if(!(m.length>32 || /\d|rir|min\b/i.test(m))) noms=noms.concat(lire(m, false)); }
  const vus=[...new Set(noms)];
  return vus.map((n,i)=>({nom:n, poids:i===0?1:0.5}));
}
/* ---------- Lecture par les objets de l'appli ----------
   Les applis déclarent leur programme en constantes (PROGRAMME, BLOCS, PROG_ABC…). On relit ces
   déclarations telles quelles (code du dépôt, donc de confiance) et on parcourt les objets : toute
   valeur qui a un tableau « exos » est une séance, quelle que soit la forme de l'appli (programme
   simple, blocs de Philippe, blocs et variantes par club d'Alexandre). */
// Fin de l'expression qui commence en i : le « ; » (ou la fin de ligne) au niveau 0, chaînes et commentaires sautés.
function finExpression(c, i, arret){
  let prof=0;
  for(let j=i;j<c.length;j++){
    const ch=c[j];
    if(ch==='"' || ch==="'"){ for(j++; j<c.length && c[j]!==ch; j++){ if(c[j]==='\\') j++; else if(c[j]==='\n') return -1; } if(j>=c.length) return -1; continue; }
    if(ch==='`'){
      for(j++; j<c.length && c[j]!=='`'; j++){
        if(c[j]==='\\'){ j++; continue; }
        if(c[j]==='$' && c[j+1]==='{'){ const f=finExpression(c, j+2, '}'); if(f<0) return -1; j=f; }
      }
      if(j>=c.length) return -1; continue;
    }
    if(ch==='/' && c[j+1]==='/'){ const k=c.indexOf('\n',j); if(k<0) return arret ? -1 : c.length; j=k-1; continue; }
    if(ch==='/' && c[j+1]==='*'){ const k=c.indexOf('*/',j+2); if(k<0) return -1; j=k+1; continue; }
    if(arret && prof===0 && ch===arret) return j;
    if(ch==='(' || ch==='[' || ch==='{') prof++;
    else if(ch===')' || ch===']' || ch==='}'){ prof--; if(prof<0) return arret ? -1 : j; }
    else if(!arret && prof===0 && ch===';') return j;
    else if(!arret && prof===0 && ch==='\n'){
      const suite=c.slice(j+1, j+80);
      if(/^\s*(?:const|let|var|function|class|if|for|while|document|window|\/\*|\/\/)\b/.test(suite) || /^\s*$/.test(suite)) return j;
    }
  }
  return arret ? -1 : c.length;
}
// Le code sans ses chaînes ni ses commentaires (ce qui reste, ce sont les noms qu'il utilise).
function sansTextes(c){
  let out='';
  for(let j=0;j<c.length;j++){
    const ch=c[j];
    if(ch==='"' || ch==="'"){ for(j++; j<c.length && c[j]!==ch; j++){ if(c[j]==='\\') j++; } out+=' '; continue; }
    if(ch==='`'){
      for(j++; j<c.length && c[j]!=='`'; j++){
        if(c[j]==='\\'){ j++; continue; }
        if(c[j]==='$' && c[j+1]==='{'){ const f=finExpression(c, j+2, '}'); if(f<0) return out; out+=' '+sansTextes(c.slice(j+2,f))+' '; j=f; }
      }
      out+=' '; continue;
    }
    if(ch==='/' && c[j+1]==='/'){ const k=c.indexOf('\n',j); j = k<0 ? c.length : k-1; continue; }
    if(ch==='/' && c[j+1]==='*'){ const k=c.indexOf('*/',j+2); j = k<0 ? c.length : k+1; continue; }
    out+=ch;
  }
  return out;
}
/* Ce moteur tourne aussi dans l'espace coach, sur le même site que les applis (même stockage du
   navigateur) : on ne relit que du code qui ne touche ni à la page, ni au stockage, ni au réseau,
   ni aux minuteries. Une déclaration ou une instruction qui en parle est laissée de côté. */
const RISQUE=/(^|[^.\w$])(?:document|window|self|globalThis|parent|top|opener|frames|localStorage|sessionStorage|indexedDB|caches|cookieStore|fetch|XMLHttpRequest|WebSocket|EventSource|Worker|SharedWorker|navigator|location|history|setTimeout|setInterval|setImmediate|requestAnimationFrame|requestIdleCallback|queueMicrotask|alert|confirm|prompt|eval|Function|importScripts|postMessage|Image|Audio|require|process|module|exports|import)(?![\w$])(?!\s*:)/;
// Et aucun appel à une fonction de l'appli (dans l'espace coach, un nom pareil pourrait être une fonction de la page) :
// seuls les mots du langage et les objets de base de JavaScript peuvent être appelés directement.
const APPELS_SURS=new Set(['if','for','while','switch','catch','function','return','typeof','await','new','JSON','Object','Array','Math','Number','String','Boolean','Set','Map','parseInt','parseFloat','isNaN','isFinite','Symbol','RegExp','Error','Date']);
const sansRisque=code=>{
  const c=sansTextes(code);
  if(RISQUE.test(c)) return false;
  for(const m of c.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) if(!APPELS_SURS.has(m[2])) return false;
  return true;
};
/* Les constantes en majuscules déclarées au premier niveau des scripts de la page, et les instructions
   de premier niveau qui les complètent, dans l'ordre du code : une fonction appelée tout de suite qui
   ajoute un bloc (« (()=>{ … BLOCS.push(b); })(); »), une boucle qui crée les variantes par club. */
function declarations(html){
  const out=[];
  for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)){
    const code=m[1], re=/^(?:(?:const|let|var)\s+([A-Z][A-Z0-9_]*)\s*=\s*|(?=\(\s*(?:\(\s*\)\s*=>|function\b)|for\s*\())/gm; let d;
    while((d=re.exec(code))){
      const debut=d.index+d[0].length, fin=finExpression(code, debut);
      if(fin<=debut){ re.lastIndex=Math.max(re.lastIndex, d.index+1); continue; }
      const expr=code.slice(debut, fin);
      if(d[1]) out.push({nom:d[1], expr, sur:sansRisque(expr)});
      else if(/\b[A-Z][A-Z0-9_]{2,}\b/.test(sansTextes(expr))) out.push({instr:expr, sur:sansRisque(expr)});
      re.lastIndex=fin;
    }
  }
  return out;
}
// Les évalue dans l'ordre (une déclaration ou une instruction qui échoue est sautée, les autres continuent).
function valeurs(decls){
  const sures=decls.filter(d=>d.sur);
  const noms=[...new Set(sures.filter(d=>d.nom).map(d=>d.nom))];
  const corps='"use strict";\n'+noms.map(n=>`var ${n};`).join('')+'\n'
    + sures.map(d=>d.nom ? `try{ ${d.nom} = (${d.expr}\n); }catch(e){}` : `try{ ${d.instr}\n; }catch(e){}`).join('\n')
    + `\nreturn {${noms.map(n=>`${n}:${n}`).join(',')}};`;
  try{ return new Function(corps)(); }catch(e){ return null; }
}
/* min:N (appli de Philippe) : séries à faire, et toutes celles notées comptent.
   decide:N (appli d'Alexandre) : seules les N premières décident de la montée, la suivante est facultative. */
function defDepuisObjet(e, defaut){
  if(!e || typeof e!=='object' || typeof e.nom!=='string') return null;
  const series = typeof e.series==='number' ? e.series : 0;
  let f = typeof e.pres==='string' ? R.fourchette(e.pres) : null;
  if(!f && Array.isArray(e.reps) && e.reps.length===2) f={series, bas:+e.reps[0], haut:+e.reps[1]};
  if(!f && !series) return null;
  const requis = +e.min || series || (f?f.series:0);
  const cible = [e.target, e.cible, e.muscles].find(x=>typeof x==='string') || '';
  const repos = reposSec(typeof e.repos==='string' ? e.repos : '') || reposSec(cible) || (defaut&&defaut.reposDefaut) || null;
  return {nom:decode(e.nom), f, requis, decide: +e.decide || null, repos, muscles:musclesDe(typeof e.muscles==='string' ? e.muscles : cible),
          depuis: +e.depuis || null, des: +e.des || null, exception: typeof e.exception==='string' ? decode(e.exception) : null};
}
function programmeObjets(html, defaut){
  const v=valeurs(declarations(html)); if(!v) return null;
  const res={seances:{}, verrou: v.CLIENT_LOCKED===true, gain:null, calages:[1], blocs:[1], source:'objets'};
  if(v.PLAN && typeof v.PLAN.gainMin==='number' && typeof v.PLAN.gainMax==='number') res.gain={min:v.PLAN.gainMin, max:v.PLAN.gainMax};
  const onglets={}; let m; const reTab=/id="tab-([\w-]+)"[^>]*>\s*([^<]+?)\s*</g;
  while((m=reTab.exec(html))) onglets[m[1]]=decode(m[2]);
  const clubs=Array.isArray(v.CLUBS) ? v.CLUBS.filter(x=>Array.isArray(x) && typeof x[0]==='string') : [];
  const nomClub=Object.fromEntries(clubs.map(x=>[x[0], decode(x[1]||x[0])]));
  // des : la semaine où commence le bloc qui contient la séance (0 hors blocs). Un exo peut changer
  // d'un bloc à l'autre (fourchette, séries) : chaque semaine se lit avec la version de son bloc.
  const ajouter=(sid, s, exos, des)=>{
    const club=typeof s.club==='string' ? s.club : null, base=typeof s.base==='string' ? s.base : null;
    let S=res.seances[sid];
    if(!S){
      let label=onglets[sid]||decode(s.titre||s.onglet||s.nom||sid);
      // une séance rattachée à un club en porte le nom : « 1 · Torse A · Jean Macé », sa variante « 1 · Torse A · Bron »
      if(club && nomClub[club] && !label.includes(nomClub[club])) label+=` · ${nomClub[club]}`;
      S=res.seances[sid]={label, exos:new Map(), ordre:[], versions:new Map(), ordres:new Map(), club, base:base||sid};
    }
    const ordre=[];
    // dv : la semaine où commence cette version (par défaut celle du bloc)
    const poser=(k,d,dv)=>{
      if(dv===undefined){ ordre.push(k); dv=des; } else if(!ordre.includes(k)) ordre.push(k);
      const vs=S.versions.get(k)||S.versions.set(k,[]).get(k);
      const i=vs.findIndex(x=>x.des===dv); if(i>=0) vs[i].def=d; else { vs.push({des:dv, def:d}); vs.sort((a,b)=>a.des-b.des); }
      S.exos.set(k, vs[vs.length-1].def);   // par défaut : la version la plus récente
    };
    exos.forEach(e=>{
      const d=defDepuisObjet(e, defaut); if(!d) return;
      // evolue:N (appli de Franz) : le même exo, sur la même machine, change de séries ou de fourchette en
      // semaine N. Avant N, il se lit avec les champs de avant ; la comparaison continue (pas comme depuis).
      const ev=+e.evolue;
      if(ev>0 && !e.depuis && e.avant && typeof e.avant==='object'){
        const a=defDepuisObjet(Object.assign({}, e, e.avant, {nom:e.nom}), defaut);
        if(a){ poser(norm(d.nom), a, des); poser(norm(d.nom), d, Math.max(des, ev)); return; }
      }
      poser(norm(d.nom), d);
      // l'ancienne version d'un exo remplacé en cours de cycle (avant) garde sa propre fourchette
      if(e.avant && typeof e.avant==='object'){ const a=defDepuisObjet(Object.assign({}, e, e.avant, {depuis:null}), defaut); if(a && !ordre.includes(norm(a.nom))) poser(norm(a.nom), a); }
    });
    S.ordres.set(des, ordre);
  };
  const vus=new Set();
  const parcourir=(o, cle, prof, des, parent)=>{
    if(!o || typeof o!=='object' || vus.has(o) || prof>7) return;
    vus.add(o);
    if(typeof o.desDe==='number') des=o.desDe;
    if(Array.isArray(o)){
      // Une liste de blocs : chaque début de bloc sert à caler les charges, sauf un bloc qui garde le nom
      // du précédent (copie technique, par exemple pour passer deux exos à 3 séries) : c'est le même programme.
      const bl=o.filter(x=>x && typeof x==='object' && typeof x.desDe==='number').sort((a,b)=>a.desDe-b.desDe);
      bl.forEach((b,i)=>{ const p=bl[i-1]; if(!(p && typeof b.nom==='string' && b.nom===p.nom) && !res.calages.includes(b.desDe)) res.calages.push(b.desDe); });
    } else if(typeof o.desDe==='number' && !Array.isArray(parent) && !res.calages.includes(o.desDe)) res.calages.push(o.desDe);
    if(Array.isArray(o.exos) && cle && !/^\d+$/.test(cle)){
      ajouter(cle, o, o.exos, des||0);
      // Variantes par club (appli d'Alexandre) : l'appli les crée elle-même (boucle relue plus haut).
      // Si elles manquent, on les refait ici de la même façon : une par club autre que le club habituel.
      const autres=o.base ? [] : (o.club && clubs.length ? clubs.map(x=>x[0]).filter(c=>c!==o.club) : Object.keys(o.parClub||{}));   // une variante n'a pas de variantes
      for(const club of autres){
        if(parent && !Array.isArray(parent) && parent[`${cle}_${club}`]) continue;
        const pc=(o.parClub && o.parClub[club]) || {};
        const retire=Array.isArray(pc.retire)?pc.retire:[], rem=pc.remplace||{}, mod=pc.modifie||{}, ins=pc.insere||{};
        const exos=o.exos.filter(e=>!retire.includes(e.exo)).flatMap(e=>[rem[e.exo] || Object.assign({}, e, mod[e.exo]||{})].concat(Array.isArray(ins[e.exo])?ins[e.exo]:[]));
        ajouter(`${cle}_${club}`, Object.assign({}, o, pc, {club, base:cle}), exos, des||0);
      }
    }
    for(const [k,x] of Object.entries(o)) if(x && typeof x==='object' && k!=='exos') parcourir(x, Array.isArray(o) ? cle : k, prof+1, des, o);
  };
  // Les listes de blocs d'abord : une séance rangée dans un bloc prend la semaine de ce bloc.
  const aBlocs=val=>Array.isArray(val) && val.some(x=>x && typeof x==='object' && typeof x.desDe==='number');
  const entrees=Object.entries(v).filter(([,val])=>val && typeof val==='object').sort((a,b)=>(aBlocs(b[1])?1:0)-(aBlocs(a[1])?1:0));
  for(const [nom,val] of entrees) parcourir(val, nom, 0, 0, null);
  for(const S of Object.values(res.seances)){
    // l'ordre des exos : celui du bloc le plus récent, puis ceux des blocs d'avant
    const ds=[...S.ordres.keys()].sort((a,b)=>b-a);
    S.ordre=[...new Set(ds.flatMap(d=>S.ordres.get(d)))];
    S.actuels=new Set(S.ordres.get(ds[0]));   // les exos de la version la plus récente de la séance
    delete S.ordres;
  }
  if(typeof v.PREMIERE_SEMAINE==='number' && !res.calages.includes(v.PREMIERE_SEMAINE)) res.calages.push(v.PREMIERE_SEMAINE);
  res.calages.sort((a,b)=>a-b);
  res.blocs=[...new Set(res.calages.concat(typeof v.PR_DEPUIS==='number' ? [v.PR_DEPUIS] : []))].sort((a,b)=>a-b);
  return Object.keys(res.seances).length ? res : null;
}
function lireProgramme(html, defaut){
  // D'abord les objets de l'appli ; si l'appli ne s'y prête pas, la lecture par motifs (ancienne méthode).
  let p=null; try{ p=programmeObjets(html, defaut); }catch(e){ p=null; }
  return p || lireProgrammeMotifs(html, defaut);
}
function lireProgrammeMotifs(html, defaut){
  defaut=defaut||{};
  const res={seances:{}, verrou:/const\s+CLIENT_LOCKED\s*=\s*true/.test(html), source:'motifs'};
  // Débuts de bloc : un nouveau programme (BLOCS, desDe:N) ou une technique revue (PR_DEPUIS = N).
  // Avant ce début, les charges ne se comparent plus à celles d'après.
  const g=/\bgainMin\s*:\s*([\d.]+)[\s\S]{0,200}?\bgainMax\s*:\s*([\d.]+)/.exec(html);
  res.gain = g ? {min:+g[1], max:+g[2]} : null;
  // Début de programme (desDe:N, PREMIERE_SEMAINE = N) : sa première semaine sert à caler les charges.
  // Technique revue (PR_DEPUIS = N) : on ne compare plus à avant, mais la règle se juge dès la semaine d'après.
  const nums=re=>[...html.matchAll(re)].map(m=>+m[1]);
  res.calages=[...new Set([1].concat(nums(/\bdesDe\s*:\s*(\d+)/g), nums(/\bPREMIERE_SEMAINE\s*=\s*(\d+)/g)))].sort((a,b)=>a-b);
  res.blocs=[...new Set(res.calages.concat(nums(/\bPR_DEPUIS\s*=\s*(\d+)/g)))].sort((a,b)=>a-b);
  const onglets={}; let m;
  const reTab=/id="tab-([\w-]+)"[^>]*>\s*([^<]+?)\s*</g;
  while((m=reTab.exec(html))) onglets[m[1]]=decode(m[2]);
  // Une séance : une clé suivie d'un objet qui contient « exos:[ » avant tout autre objet.
  // (On cherche « exos: [ » et pas le mot seul : un commentaire peut parler « des exos ».)
  const reSes=/(?:['"]([\w-]+)['"]|\b([A-Za-z][\w-]*))\s*:\s*\{/g, reEx=/\bexos\s*:\s*\[/g, debuts=[];
  while((m=reSes.exec(html))){
    const a=m.index+m[0].length;
    reEx.lastIndex=a; const mx=reEx.exec(html);
    if(!mx) break;
    const entre=html.slice(a,mx.index);
    if(entre.length>2500 || entre.includes('{')) continue;
    debuts.push({sid:m[1]||m[2], pos:m.index, ex:mx.index, tete:entre});
  }
  const reStr=k=>new RegExp('\\b'+k+'\\s*:\\s*([\'"])((?:\\\\.|(?!\\1)[^\\\\])*)\\1');
  debuts.forEach((d,i)=>{
    const corps=html.slice(d.ex, i+1<debuts.length ? debuts[i+1].pos : html.length);
    const lab=reStr('titre').exec(d.tete)||reStr('onglet').exec(d.tete)||reStr('nom').exec(d.tete);
    const s=res.seances[d.sid]||(res.seances[d.sid]={label:onglets[d.sid]||(lab?decode(unq(lab[2])):d.sid), exos:new Map(), ordre:[]});
    const reNom=/\bnom\s*:\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g, noms=[]; let n;
    while((n=reNom.exec(corps))) noms.push({nom:unq(n[2]), pos:n.index, fin:n.index+n[0].length});
    noms.forEach((x,j)=>{
      // Le bloc d'un exercice : de son nom jusqu'au nom suivant (les champs avant « nom » compris pour les applis qui les y mettent).
      const bloc=corps.slice(x.fin, j+1<noms.length ? noms[j+1].pos : corps.length);
      const champ=k=>{ const r=reStr(k).exec(bloc); return r ? unq(r[2]) : null; };
      const pres=champ('pres'), reps=/\breps\s*:\s*\[\s*(\d+)\s*,\s*(\d+)\s*\]/.exec(bloc);
      const series=/\bseries\s*:\s*(\d+)/.exec(bloc), min=/\bmin\s*:\s*(\d+)/.exec(bloc);
      let f=pres ? R.fourchette(pres) : null;
      if(!f && reps) f={series:series?+series[1]:0, bas:+reps[1], haut:+reps[2]};
      if(!f && !series) return;
      const requis=min ? +min[1] : (series ? +series[1] : (f?f.series:0));
      const cible=champ('target')||champ('cible')||champ('muscles')||'';
      const repos=reposSec(champ('repos')||'') || reposSec(cible) || defaut.reposDefaut || null;
      const k=norm(x.nom);
      if(!s.exos.has(k)) s.ordre.push(k);
      s.exos.set(k,{nom:decode(x.nom), f, requis, repos, muscles:musclesDe(champ('muscles')||cible)});
    });
  });
  return res;
}
// La définition d'un exo dans une séance, telle qu'elle était la semaine w (version de son bloc).
function versionExo(S,k,w){
  const vs=S.versions && S.versions.get(k);
  if(!vs || !vs.length || !w) return S.exos.get(k);
  let d=vs[0].def; for(const x of vs) if(x.des<=w) d=x.def;
  return d;
}
function defExo(prog,sid,nom,w){
  if(!prog) return null;
  const k=norm(nom), s=prog.seances[sid];
  if(s && s.exos.has(k)) return versionExo(s,k,w);
  const autres=Object.values(prog.seances).filter(x=>x.exos.has(k)).map(x=>versionExo(x,k,w)).filter(x=>x && x.f);
  if(autres.length && autres.every(a=>a.f.bas===autres[0].f.bas && a.f.haut===autres[0].f.haut)) return autres[0];
  return null;
}
function clubSeance(prog,sid){ return (prog && prog.seances[sid] && prog.seances[sid].club) || null; }
function calage(prog,w){ return ((prog&&prog.calages)||[1]).includes(w); }
function debutBloc(prog,w){ let d=1; ((prog&&prog.blocs)||[]).forEach(b=>{ if(b<=w && b>d) d=b; }); return d; }
function labelSeance(prog,sid,defaut){ return (prog && prog.seances[sid] && prog.seances[sid].label) || defaut || sid; }
function rangExo(prog,sid,nom){ if(!prog||!prog.seances[sid]) return 999; const i=prog.seances[sid].ordre.indexOf(norm(nom)); return i<0?999:i; }

/* ============================== LE MODÈLE ============================== */
function colonnes(h){
  const def={sem:0,sea:1,exo:2,ser:3,kg:4,reps:5,rir:6,fait:7,note:8,maj:9,cle:10};
  if(!h) return def;
  const n=h.map(x=>norm(x));
  const f=(re,d)=>{ const i=n.findIndex(x=>re.test(x)); return i>=0?i:d; };
  return {sem:f(/^semaine/,0),sea:f(/^s[ée]ance/,1),exo:f(/^exercice/,2),ser:f(/^s[ée]rie/,3),kg:f(/^kg/,4),reps:f(/^reps?$/,5),
          rir:f(/^(rir|rpe)/,6),fait:f(/^fait/,7),note:f(/remarque|^note/,8),maj:f(/^maj/,9),cle:f(/^cl[ée]/,10)};
}
/* onglets : {nomOnglet: [lignes]} · progs : {id: programme lu} (facultatif, peut arriver après) */
function construire(onglets, progs){
  const clients={};
  for(const [nomOnglet,lignes] of Object.entries(onglets||{})){
    const id=nomOnglet.trim().toLowerCase();
    if(IGNORES.has(id) || !Array.isArray(lignes)) continue;
    const c=clients[id]={id, nom:nomClient(id), conf:CLIENTS[id]||{}, perf:[], notes:[], bilans:{}, mens:[], corps:[], derniere:null, n:0, prog:null};
    const tete=lignes[0] && norm(lignes[0][0])==='semaine' ? lignes[0] : null;
    const ix=colonnes(tete);
    for(const r of (tete?lignes.slice(1):lignes)){
      const cle=txt(r[ix.cle]); if(!cle) continue;
      const t=versDate(r[ix.maj]); const p=cle.split('|'); const type=p[0];
      if(t && (!c.derniere || t>c.derniere)) c.derniere=t;
      c.n++;
      if(type==='perf' && p.length>=5){
        const kg=txt(r[ix.kg]), reps=txt(r[ix.reps]);
        if(kg==='' && reps==='') continue;          // ligne fantôme : série effacée
        if(p[2]==='corps'){                          // tour de taille noté comme une perf (appli d'Alexandre)
          const v=nb(kg); if(v!==null) c.mens.push({zone:txt(r[ix.exo]).replace(/\s*\(cm\)\s*/i,'').replace(/^tour de /i,'').replace(/^./,x=>x.toUpperCase()), w:parseInt(p[1],10), v, t});
          continue;
        }
        c.perf.push({w:parseInt(p[1],10), sid:p[2], seance:txt(r[ix.sea]), exo:p.slice(3,-1).join('|'), serie:parseInt(p[p.length-1],10),
                     kg, reps, rir:txt(r[ix.rir]), fait:txt(r[ix.fait]), t});
      } else if(type==='note'){
        const texte=txt(r[ix.note]); if(!texte) continue;
        c.notes.push({w:parseInt(p[2],10), sid:p[1], seance:txt(r[ix.sea]), texte, t});
      } else if(type==='bilan'){
        const w=parseInt(p[1],10), champ=(p[2]||'').replace(/^\d+-/,''), val=txt(r[ix.kg]), texte=txt(r[ix.note]);
        if(val==='' && texte==='') continue;
        const b=c.bilans[w]||(c.bilans[w]={w, champs:{}, t0:null, t1:null});
        b.champs[champ]={label:txt(r[ix.exo]), val:nb(val), brut:val, texte};
        if(t){ if(!b.t0||t<b.t0) b.t0=t; if(!b.t1||t>b.t1) b.t1=t; }
      } else if(type==='mens'){
        const v=nb(r[ix.kg]); if(v===null) continue;
        c.mens.push({zone:txt(r[ix.exo]), w:parseInt(String(p[2]||'').replace(/\D/g,''),10), v, t});
      } else if(type==='corp' || type==='poids'){
        const v=nb(r[ix.kg]); if(v===null) continue;
        c.corps.push({w:parseInt(p[1],10), v, t});
      }
    }
    seances(c);
    evaluer(c, progs ? progs[id] : null);
  }
  return clients;
}
function seances(c){
  const m=new Map();
  for(const p of c.perf){
    const k=p.w+'|'+p.sid;
    let s=m.get(k); if(!s){ s={k, w:p.w, sid:p.sid, seance:p.seance, t0:null, t1:null, exos:new Map(), note:null}; m.set(k,s); }
    if(p.t){ if(!s.t0||p.t<s.t0) s.t0=p.t; if(!s.t1||p.t>s.t1) s.t1=p.t; }
    let e=s.exos.get(p.exo); if(!e){ e={nom:p.exo, series:[], t0:null}; s.exos.set(p.exo,e); }
    if(p.t && (!e.t0||p.t<e.t0)) e.t0=p.t;
    e.series.push(p);
  }
  c.notesSeules=[];
  for(const n of c.notes){ const s=m.get(n.w+'|'+n.sid); if(s) s.note=n; else c.notesSeules.push(n); }
  c.seances=[...m.values()];
  c.seances.forEach(s=>{ s.exos.forEach(e=>e.series.sort((a,b)=>a.serie-b.serie)); horaires(s); });
  // Un seul exercice, le même jour qu'une séance complète : sans doute le mauvais onglet ou la mauvaise semaine.
  c.seances.forEach(s=>{
    s.doute = s.exos.size<=1 && !!s.jour && c.seances.some(o=>o!==s && o.exos.size>=2 && o.jour && o.jour.toDateString()===s.jour.toDateString());
  });
  c.seances.sort((a,b)=>a.w-b.w || (a.jour||0)-(b.jour||0));
  c.semaines=[...new Set(c.seances.map(s=>s.w).concat(Object.keys(c.bilans).map(Number)))].filter(w=>!isNaN(w)).sort((a,b)=>a-b);
}
/* Le moment réel de la séance. Les séries se notent en général pendant la séance : on garde le groupe
   de saisies sans trou de plus de 75 min (une longue pause au milieu ne coupe pas la séance). Un paquet
   tapé d'un coup (tout en moins de 2 min, le lendemain par exemple) ne l'emporte pas sur des séries
   notées en direct. Une série notée un autre jour (oubli rattrapé, mauvais onglet) ne déplace pas la
   séance : elle est signalée (autreJour), avec avant:true si elle a été notée avant la séance. */
const COUPURE=75*60e3;
function horaires(s){
  const ts=[...s.exos.values()].flatMap(e=>e.series.map(x=>+x.t)).filter(Boolean).sort((a,b)=>a-b);
  const groupes=[]; let cur=[];
  ts.forEach((x,i)=>{ if(i && x-ts[i-1]>COUPURE){ groupes.push(cur); cur=[]; } cur.push(x); });
  if(cur.length) groupes.push(cur);
  const direct=g=>g.length>=2 && g[g.length-1]-g[0]>2*60e3;
  let best=[];
  for(const g of groupes) if(!best.length || (direct(g) && !direct(best)) || (direct(g)===direct(best) && g.length>best.length)) best=g;
  s.debut = best.length ? new Date(best[0]) : null;
  s.fin = best.length ? new Date(best[best.length-1]) : null;
  s.duree = best.length>1 ? (best[best.length-1]-best[0])/1000 : null;
  s.jour = s.debut;   // le jour où la séance a vraiment eu lieu
  s.aPart = ts.length-best.length;
  const jourDe=t=>new Date(t).toDateString();
  for(const e of s.exos.values()){
    e.autreJour = !best.length ? [] : e.series.filter(x=>x.t && (+x.t<best[0] || +x.t>best[best.length-1]) && jourDe(x.t)!==jourDe(best[0]) && jourDe(x.t)!==jourDe(best[best.length-1]))
      .map(x=>({serie:x.serie, t:x.t, avant:+x.t<best[0]}));
  }
}

/* ============================== LE REPOS RÉEL ==============================
   Il ne se chronomètre pas : il se déduit de l'heure de saisie de deux séries qui se
   suivent (colonne MAJ, à la minute près). L'écart contient la série elle-même, donc
   le repos réel est plus court de 30 à 60 s. Même lecture que l'onglet de Franz :
   moins d'une minute = saisie groupée ; plus de 15 min = téléphone posé, on écarte.
   Une série tapée à la même minute qu'une autre série de la séance, ou que la note, a été
   notée en retard : l'écart qui y mène ne mesure pas un repos, on l'écarte aussi (tardif).
   Court sous 70 % du repos prescrit, long au-dessus de 150 %. */
const minute=t=>Math.floor(+t/60e3);
function reposExo(e, prescrit, ctx){
  const pts=e.series.filter(x=>x.t).sort((a,b)=>a.serie-b.serie);
  const mesures=[]; let groupe=0, tardif=0;
  for(let i=1;i<pts.length;i++){
    const d=(pts[i].t-pts[i-1].t)/1000;
    if(d<60){ groupe++; continue; }
    if(ctx){ const k=minute(pts[i].t); if((ctx.parMinute.get(k)||0)>1 || k===ctx.noteMin){ tardif++; continue; } }
    if(d<=900) mesures.push(d);
  }
  const med=mediane(mesures);
  let classe=null;
  if(med!==null && prescrit){ const r=med/prescrit; classe = r<0.7 ? 'court' : (r>1.5 ? 'long' : 'ok'); }
  else if(med===null && (groupe || tardif)) classe='groupe';
  return {mesures, med, prescrit:prescrit||null, groupe, tardif, classe};
}

/* ============================== NOTES ET EXERCICES ==============================
   Une note de séance parle d'un exo quand une de ses phrases le nomme : ses deux premiers mots à
   moins de 3 mots d'écart (« leg curl », « rowing à un bras »), son premier mot s'il est assez précis,
   même dans un mot plus long (« rehaussement » pour les haussements), un mot que seul cet exo porte
   dans la séance (« triceps »), le nom entre parenthèses (« pec fly ») ou une abréviation courante
   (« rdl »). Deux exos nommés au même endroit (« leg curl ») : celui dont le nom colle le mieux.
   Le changement (autre matériel, technique ou réglage revus) se cherche dans la partie de la phrase
   qui parle de cet exo, pas dans toute la note. */
const VIDES=new Set(['les','des','une','avec','par','sur','pour','dans','machine','smith','barre','haltere','halteres','poulie','assis','debout']);
// Les deux premiers mots qui désignent l'exo : « leg curl », « hip thrust », « developpe couche ».
function motsCles(nom){ return sansAccent(nom).replace(/\(.*?\)/g,' ').replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(w=>w.length>2 && !VIDES.has(w)).slice(0,2); }
const GENERIQUES=new Set(['developpe','tirage','rowing','extension','presse','elevations','elevation','rear','abduction','curl','face']);
const LIENS=new Set(['les','des','une','avec','par','sur','pour','dans','aux']);
// mots qui ouvrent le nom de plusieurs exos (« leg extension » et « extension triceps ») : jamais seuls
const NON_DISTINCTIFS=new Set(['extension','developpe','rear','face','curl','leg']);
const ALIAS=[
  [/souleve de terre roumain|jambes tendues/, /\b(?:rdl|sldl|sdt roumain|roumain)\b/g],
  [/pec fly|ecarte/, /\b(?:pec ?fly|pecfly|ecarte|pec deck|butterfly)\b/g],
  [/haussement/, /haussement|shrug/g],
  [/rear delt|oiseau/, /\b(?:rear ?delt|reardelt|oiseau)\b/g],
  [/developpe militaire/, /\b(?:ohp|militaire)\b/g],
  [/presse a cuisses|leg press/, /\b(?:leg ?press|presse a cuisses?)\b/g],
  [/curl marteau/, /\bmarteau\b/g],
  [/pullover/, /\bpull ?over\b/g],
  [/face ?pull/, /\bface ?pull\b/g],
  [/\bdy row\b/, /\bdy ?row\b/g],
];
// Autre matériel ou autre lieu cette fois-ci (machine prise, barre libre au lieu de la Smith, autre club) :
// la comparaison ne vaut pas, et « prêt à monter » non plus (la prochaine fois sera peut-être sur le matériel habituel).
const MATERIEL=/autre machine|nouvelle machine|de machine|machine (?:prise|occupee|cassee|en panne|pas dispo|indispo|differente)|sur la machine|fai\w* a la machine|(?:pouvais|pouvait|peux) pas le faire|fai\w* (?:[a-z]+ ){0,2}(?:avec (?:des|les) |aux )h?alteres|cass|en panne|reparation|a la place|au lieu|remplac|occup|pas dispo|indispo|autre salle|nouvelle salle|autre club|change de (?:salle|club|machine)|barre libre|pas fait a la|pas a la (?:smith|barre|machine|poulie)|fait a la (?:barre|poulie|smith)|^ ?pas (?:de |d )?[a-z ]{2,40} mais /;
// Un changement de matériel qui dure (« changement de machine », « à partir de cette semaine ») vaut pour le
// même exo dans les autres séances du même club.
const DURABLE=/changement de machine|nouvelle machine|a partir de|desormais|dorenavant|maintenant|je passe (?:de|a|sur)/;
// Technique, prise ou réglage revus : la comparaison est à prendre avec prudence.
const REVISION=/chang|technique|altern|avec la machine|reglage (?:plus|moins)|nouveau reglage|autre reglage|reglage different|autre cran|nouveau cran|cran different|autre prise|nouvelle prise|prise differente|autre position|nouvelle position/;
const racine=w=>w.length>4 ? w.replace(/(?:es|s|x)$/,'') : w;
// même mot, au pluriel près, ou allongé à la fin (« developper », « assisse ») ou par « re » devant (« rehaussement »)
const colle=(w,kw)=>{ const r=racine(kw); return w===kw || racine(w)===r || (r.length>=5 && w.length>r.length && (w.startsWith(r) || (w.startsWith('re') && w.slice(2).startsWith(r)))); };
// Les rangs où un mot (ou deux mots collés : « kick back ») correspond au mot-clé.
function rangs(mots, kw){ const out=[]; for(let i=0;i<mots.length;i++) if(colle(mots[i],kw) || (i+1<mots.length && colle(mots[i]+mots[i+1],kw))) out.push(i); return out; }
// Tous les endroits (rangs de mots) où la phrase nomme l'exo.
function citeExo(nom, mots, distinctifs){
  const n=sansAccent(nom), kws=motsCles(nom), out=new Set();
  const proches=(a,b,d)=>{ const rb=rangs(mots,b); for(const p of rangs(mots,a)) for(const q of rb) if(p!==q && Math.abs(p-q)<=d) out.add(Math.min(p,q)); };
  const paire=ks=>{ proches(ks[0],ks[1],3); mots.forEach((w,i)=>{ if(w===ks.join('')) out.add(i); }); };
  if(kws.length>=2) paire(kws);
  // un mot-clé et un autre mot du nom tout près (« curl … assis » pour le leg curl assis)
  const autres=n.replace(/\(.*?\)/g,' ').replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(w=>w.length>3 && !LIENS.has(w) && !kws.includes(w));
  for(const k of kws) for(const w of autres) proches(k,w,4);
  if(kws.length && kws[0].length>=5 && !GENERIQUES.has(kws[0])) rangs(mots,kws[0]).forEach(i=>out.add(i));
  for(const k of kws) if(distinctifs && distinctifs.has(k)) rangs(mots,k).forEach(i=>out.add(i));
  const par=/\(([^)]*)\)/.exec(n);
  if(par){ const pk=motsCles(par[1]); if(pk.length>=2) paire(pk); }
  const ph=mots.join(' ');
  for(const [reNom, reTexte] of ALIAS) if(reNom.test(n)) for(const m of ph.matchAll(reTexte)) out.add(ph.slice(0,m.index).split(' ').length-1);
  return [...out].sort((a,b)=>a-b);
}
// Combien de mots du nom se trouvent à cet endroit (pour départager « leg curl assis » et « leg curl allongé »).
function score(nom, mots, i){
  const ns=sansAccent(nom).replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(w=>w.length>2);
  const zone=mots.slice(Math.max(0,i-1), i+5);
  return ns.filter(w=>zone.some(z=>colle(z,w))).length;
}
function lierNote(s){
  const exos=[...s.exos.values()];
  for(const e of exos){ e.noteParle=false; e.noteChangement=false; e.noteMateriel=false; e.noteDurable=false; }
  if(!s.note) return;
  // un mot-clé précis que seul cet exo porte dans la séance
  const compte=new Map(); exos.forEach(e=>new Set(motsCles(e.nom)).forEach(k=>compte.set(k,(compte.get(k)||0)+1)));
  const distinctifs=new Set([...compte].filter(([k,n])=>n===1 && k.length>=5 && !NON_DISTINCTIFS.has(k)).map(([k])=>k));
  // les phrases d'abord (sansAccent aplatit les retours à la ligne), les décimales gardées entières
  const phrases=String(s.note.texte).replace(/(\d)[.,](\d)/g,'$1$2').split(/[.!?;\n\r]+|\s\/\s/)
    .map(p=>sansAccent(p).replace(/[^a-z0-9]+/g,' ').trim()).filter(Boolean);
  for(const ph of phrases){
    const mots=ph.split(' ');
    let cites=[];
    for(const e of exos) for(const i of citeExo(e.nom, mots, distinctifs)) cites.push({e, i, sc:score(e.nom, mots, i)});
    // au même endroit, on garde l'exo dont le nom colle le mieux
    cites=cites.filter(x=>!cites.some(y=>y!==x && Math.abs(y.i-x.i)<=1 && y.sc>x.sc));
    for(const x of cites){
      x.e.noteParle=true;
      // la partie de la phrase qui parle de cet exo : de l'exo nommé avant lui jusqu'à l'exo nommé après
      const avant=cites.filter(y=>y.i<x.i && y.e!==x.e).map(y=>y.i), apres=cites.filter(y=>y.i>x.i && y.e!==x.e).map(y=>y.i);
      const de=avant.length ? Math.max(...avant)+1 : 0, a=apres.length ? Math.min(...apres) : mots.length;
      const part=(' '+mots.slice(de, a).join(' ')+' ').replace(/ordre[a-z ]{0,30}chang\w*|chang\w*[a-z ]{0,15}ordre/g,' ');
      if(MATERIEL.test(part) || (de===0 && MATERIEL.test(' '+ph+' ') && /^ ?pas /.test(' '+ph))){ x.e.noteChangement=true; x.e.noteMateriel=true; if(DURABLE.test(part)) x.e.noteDurable=true; }
      else if(REVISION.test(part)) x.e.noteChangement=true;
    }
  }
}

/* ============================== LA RÈGLE, EXO PAR EXO ============================== */
function evaluer(c, prog){
  c.prog=prog||null;
  const h=new Map();
  for(const s of c.seances){
    s.label=labelSeance(c.prog,s.sid,s.seance);
    s.club=clubSeance(c.prog,s.sid);
    const parMinute=new Map();
    for(const e of s.exos.values()) for(const x of e.series) if(x.t){ const k=minute(x.t); parMinute.set(k,(parMinute.get(k)||0)+1); }
    const ctx={parMinute, noteMin: s.note && s.note.t ? minute(s.note.t) : null};
    for(const e of s.exos.values()){
      const k=s.sid+'|'+norm(e.nom);
      let L=h.get(k); if(!L){ L={k, sid:s.sid, seance:s.seance, nom:e.nom, occ:[]}; h.set(k,L); }
      const d=defExo(c.prog,s.sid,e.nom,s.w);
      e.def=d;
      e.v=R.verdict(e.series.map(x=>({kg:x.kg,reps:x.reps})), d&&d.f, d&&d.requis, {unifier:c.conf.unifier, decide:d&&d.decide});
      e.exception=(d&&d.exception)||null;
      e.repos=reposExo(e, d ? d.repos : (c.conf.reposDefaut||null), ctx);
      e.tr=null; e.prec=null; e.precAilleurs=false; e.doute=!!s.doute;
      L.occ.push({w:s.w, t:s.jour, e, s});
    }
    lierNote(s);
  }
  // La fois d'avant, dans la même séance. Une saisie douteuse ou sans répétition n'est ni comparée ni prise comme référence.
  const compte=o=>!o.s.doute && o.e.v.etat!=='vide';
  for(const L of h.values()){
    L.occ.sort((a,b)=>a.w-b.w || (a.t||0)-(b.t||0));
    let p=null;
    for(const o of L.occ){ if(!compte(o)) continue; if(p){ o.e.tr=R.transition(p.e.v, o.e.v); o.e.prec=p; } p=o; }
  }
  // Première fois dans une séance (nouvelle séance, nouveau bloc) : comparée à la dernière fois du même exercice
  // dans une autre séance du même club, de préférence avec la même fourchette. Comparaison indicative : la règle
  // se juge dans la même séance, comme le guide des applis (« Aujourd'hui » ne lit que la séance affichée).
  const parNom=new Map();
  for(const L of h.values()){ const k=norm(L.nom); (parNom.get(k)||parNom.set(k,[]).get(k)).push(L); }
  for(const L of h.values()){
    const o=L.occ.find(compte); if(!o || o.e.prec) continue;
    const f=o.e.v.f, memeF=x=>f && x.e.v.f && x.e.v.f.bas===f.bas && x.e.v.f.haut===f.haut;
    let best=null;
    for(const A of parNom.get(norm(L.nom))) if(A!==L) for(const x of A.occ){
      if(!compte(x) || x.s.club!==o.s.club) continue;   // jamais un autre club : autres machines, charges notées à part
      const avant=(x.t && o.t) ? x.t<o.t : x.w<o.w;
      if(!avant) continue;
      if(!best || (memeF(x) && !memeF(best)) || (memeF(x)===memeF(best) && (x.t&&best.t ? x.t>best.t : x.w>best.w))) best=x;
    }
    if(best){
      o.e.prec=best; o.e.tr=R.transition(best.e.v, o.e.v); o.e.precAilleurs=true;
      if(o.e.tr){ o.e.tr.regle=null; o.e.tr.ailleurs=true; }
    }
  }
  // Changement de matériel durable dit dans une note : vaut pour le même exo dans les autres séances du même club.
  c.changementsDurables=[];
  for(const L of h.values()) for(const o of L.occ) if(o.e.noteDurable && o.t) c.changementsDurables.push({k:norm(L.nom), club:o.s.club, t:o.t, w:o.w, sid:L.sid});
  const durableEntre=(L,p,o)=>c.changementsDurables.find(d=>d.k===norm(L.nom) && d.club===o.s.club && d.sid!==L.sid && p.t && o.t && p.t<d.t && d.t<=o.t);
  for(const L of h.values()){
    for(const o of L.occ){
      const p=o.e.prec, tr=o.e.tr; if(!p || !tr) continue;
      const dep=o.e.def && o.e.def.depuis;
      if(o.e.exception){ tr.regle=null; tr.exception=true; }   // exception décidée par Alexandre : la règle de charge ne se juge pas
      // Nouvelle machine ou version (depuis dans l'appli), ou changement dit dans la note de cette fois-ci
      // ou de la fois d'avant (machine prise, autre matériel, réglage) : la comparaison ne vaut pas.
      if(dep && p.w<dep && o.w>=dep){ tr.regle=null; tr.bloc=true; tr.changement='depuis'; }
      else if(o.e.noteChangement || p.e.noteChangement){ tr.regle=null; tr.changement = o.e.noteChangement ? 'note' : 'noteAvant'; }
      else if(durableEntre(L,p,o)){ tr.regle=null; tr.changement='noteAilleurs'; tr.durable=durableEntre(L,p,o); }
      // Un début de bloc entre deux fois (nouveau programme, technique revue) : la règle ne se juge pas.
      else if(p.w<debutBloc(c.prog,o.w)){ tr.regle=null; tr.bloc=true; }
      // La fois d'avant était la semaine de calage d'un programme (S1, ou la 1re semaine d'un bloc) : pas de faute de règle.
      else if(tr.regle==='tot' && calage(c.prog,p.w)){ tr.regle=null; tr.calage=true; }
    }
    const valides=L.occ.filter(compte);
    L.der = valides.length ? valides[valides.length-1] : L.occ[L.occ.length-1];
    const wDer=L.der ? L.der.w : 1, depDer=L.der && L.der.e.def ? L.der.e.def.depuis : null;
    const dB=Math.max(debutBloc(c.prog, wDer), depDer && depDer<=wDer ? depDer : 1);
    const dansBloc=valides.filter(o=>o.w>=dB);
    // Stagne : les dernières fois sans charge ni reps en plus ; une comparaison qui ne vaut pas arrête le compte.
    let n=0; for(let i=dansBloc.length-1;i>=1;i--){ const t=dansBloc[i].e.tr; if(!t || t.changement || t.ailleurs || t.sens==='charge+' || t.sens==='reps+') break; n++; }
    L.stagne=n;
    // Yo-yo (Hersovyac : « quand les perfs font le yo-yo plusieurs semaines » → variante proche)
    const signes=dansBloc.slice(1).slice(-6).map(o=>{ const t=o.e.tr; return t && !t.changement && !t.ailleurs ? ({'charge+':1,'reps+':1,'charge-':-1,'reps-':-1})[t.sens]||0 : 0; }).filter(x=>x!==0);
    let alt=0; for(let i=1;i<signes.length;i++) if(signes[i]!==signes[i-1]) alt++;
    L.yoyo = signes.length>=4 && alt>=3;
  }
  c.histo=h;
}

/* ============================== CE QUI MÉRITE UN ŒIL ============================== */
const DOULEUR=/douleur|douloureu|\bmal\b|bless|tendin|tendon|\bgêne\b|\bgene\b|pincement|claqu|déchir|dechir|entorse|lumbago|sciatique|engourdi|fourmill|\bkiné|\bkine\b|médecin|medecin|inflamm|craque/i;
function extrait(texte){
  // « pas mal », « du mal à », « un peu de mal à » : une difficulté, pas une douleur.
  const t=texte.replace(/\b(pas|du|de)\s+mal\b/gi,m=>m.replace(/mal$/i,'m_l'));
  const i=t.search(DOULEUR); if(i<0) return null;
  const a=Math.max(0, texte.lastIndexOf('.', i-1)+1, i-90), b=texte.indexOf('.', i);
  return ((a>0?'…':'')+texte.slice(a, b<0?Math.min(texte.length,i+120):Math.min(b+1,i+140)).trim()+(b<0&&texte.length>i+120?'…':'')).replace(/\s*\n+\s*/g,' / ');
}
function signaux(c, maint){
  maint=maint||Date.now();
  const recent=t=>t && maint-t<14*J;
  const sig={douleurs:[], monter:[], tot:[], pasMonte:[], unifier:[], stagnent:[], baisses:[], reposCourt:[], yoyo:[], typo:[]};
  for(const n of c.notes) if(recent(n.t)){ const x=extrait(n.texte); if(x) sig.douleurs.push({t:n.t, x, ou:`note ${labelSeance(c.prog,n.sid,n.seance)} S${n.w}`}); }
  for(const b of Object.values(c.bilans)) if(recent(b.t1)) for(const ch of Object.values(b.champs)) if(ch.texte){ const x=extrait(ch.texte); if(x) sig.douleurs.push({t:b.t1, x, ou:`bilan S${b.w}`}); }
  // Un exo d'un bloc terminé, ou retiré de sa séance depuis, n'est plus un signal. Un même exo dans deux
  // séances garde un signal par séance : chaque séance a sa propre progression dans l'appli.
  const wCour=semaineApp(c, maint);
  for(const L of c.histo.values()){
    const d=L.der; if(!d || d.s.doute || !d.t || !(maint-d.t<ACTIF_JOURS*J) || !exoActuel(c, L, wCour)) continue;
    const r10=maint-d.t<10*J;
    if(d.e.exception) continue;   // exception d'Alexandre : pas un signal de règle
    if(d.e.v.etat==='monter' && !d.e.noteMateriel) sig.monter.push(L);   // pas sur un autre matériel que d'habitude
    if(d.e.v.etat==='unifier' && r10) sig.unifier.push(L);
    if(d.e.v.typo && r10) sig.typo.push(L);
    const tr=d.e.tr;
    if(tr && r10 && !tr.changement && !tr.bloc && !tr.ailleurs){   // une comparaison qui ne vaut pas n'est pas un signal
      if(tr.regle==='tot') sig.tot.push(L);
      if(tr.regle==='pasMonte') sig.pasMonte.push(L);
      if(tr.sens==='charge-') sig.baisses.push(L);
    }
    if(d.e.repos && d.e.repos.classe==='court' && r10) sig.reposCourt.push(L);
    if(L.stagne>=3) sig.stagnent.push(L);
    if(L.yoyo) sig.yoyo.push(L);
  }
  sig.douleurs.sort((a,b)=>b.t-a.t);
  return sig;
}
// L'exo fait encore partie du programme en cours : pas d'un bloc terminé, pas retiré de sa séance depuis.
function exoActuel(c, L, wCour){
  const d=L.der; if(!d) return false;
  if(wCour && d.w<debutBloc(c.prog, wCour)) return false;
  const S=c.prog && c.prog.seances[L.sid];
  return !(S && S.actuels && !S.actuels.has(norm(L.nom)));
}
function semaineApp(c, maint){
  maint=maint||Date.now();
  const rec=c.seances.filter(s=>s.jour && maint-s.jour<10*J && !s.doute);
  const l=(rec.length?rec:c.seances).map(s=>s.w);
  return l.length ? Math.max(...l) : (c.semaines.length ? c.semaines[c.semaines.length-1] : null);
}
// Un bilan « complet » a au moins une note sur 10 ou un ressenti : le poids seul se note en cours de semaine.
const SCORES=['sommeil','energie','fatigue','nutrition'];
function complet(b){ return !!b && (SCORES.some(k=>b.champs[k] && b.champs[k].val!==null) || !!(b.champs.ressenti && b.champs.ressenti.texte)); }
function dernierBilan(c, seulementComplet){ const ws=Object.keys(c.bilans).map(Number).sort((a,b)=>b-a).filter(w=>!seulementComplet || complet(c.bilans[w])); return ws.length ? c.bilans[ws[0]] : null; }

/* ============================== VOLUME PAR MUSCLE ==============================
   Séries faites (au moins une répétition notée), séances douteuses écartées.
   Premier muscle de la cible = 1, second = 0,5. Les montées en charge ne sont pas notées. */
function volume(c, w){
  const out=new Map();
  for(const s of c.seances){
    if(s.w!==w || s.doute) continue;
    for(const e of s.exos.values()){
      const n=e.v.faites.length; if(!n) continue;
      const ms=(e.def && e.def.muscles && e.def.muscles.length) ? e.def.muscles : [{nom:'Non classé', poids:1}];
      ms.forEach(m=>out.set(m.nom,(out.get(m.nom)||0)+n*m.poids));
    }
  }
  return [...out.entries()].sort((a,b)=>b[1]-a[1]);
}

/* ============================== RÉCUPÉRATION ==============================
   Repère de l'outil (pas une règle de la méthode) : bonne si sommeil ≥ 7, énergie ≥ 7
   et fatigue ≤ 5 ; mauvaise si sommeil ≤ 5, énergie ≤ 5 ou fatigue ≥ 7. */
function recup(c, w){
  const b=c.bilans[w]; if(!b) return null;
  const v=k=>b.champs[k] && b.champs[k].val!==null ? b.champs[k].val : null;
  const r={sommeil:v('sommeil'), energie:v('energie'), fatigue:v('fatigue'), nutrition:v('nutrition'), lecture:null};
  if(r.sommeil===null && r.energie===null && r.fatigue===null) return r;
  const mauvaise=(r.sommeil!==null&&r.sommeil<=5)||(r.energie!==null&&r.energie<=5)||(r.fatigue!==null&&r.fatigue>=7);
  const bonne=(r.sommeil===null||r.sommeil>=7)&&(r.energie===null||r.energie>=7)&&(r.fatigue===null||r.fatigue<=5);
  r.lecture = mauvaise ? 'mauvaise' : (bonne ? 'bonne' : 'moyenne');
  return r;
}

/* ============================== LA TENDANCE DU BLOC ==============================
   L'arbre de décision de la méthode (4 à 6 semaines puis on fait le point) :
   ça monte → on ne touche à rien · ça stagne et la récup est bonne → +1 série sur un
   muscle prioritaire · ça stagne et la récup est mauvaise → on baisse le volume avant
   de monter l'intensité. Ici : chaque exo fait au moins deux fois dans la fenêtre,
   première fois contre dernière fois. */
function tendance(c, wFin, nbSem){
  nbSem=nbSem||4;
  const dB=debutBloc(c.prog,wFin), w0=Math.max(wFin-nbSem+1, dB);
  const res={fenetre:[w0,wFin], debutBloc:dB, semainesBloc:wFin-dB+1, monte:[], stagne:[], baisse:[], n:0, lecture:null};
  for(const L of c.histo.values()){
    const valides=L.occ.filter(x=>x.w<=wFin && !x.s.doute && x.e.v.etat!=='vide');
    if(valides.length<2) continue;
    const der=valides[valides.length-1], dep=der.e.def ? der.e.def.depuis : null;
    // Un changement dit dans une note (autre machine, autre matériel) coupe la fenêtre : on ne compare que ce qui vient après.
    // Un changement de machine durable dit dans une autre séance aussi : on repart de ce jour-là.
    let coupe=-1; valides.forEach((x,i)=>{ if(x.e.noteChangement) coupe=i; });
    const club=der.s.club, dur=(c.changementsDurables||[]).filter(d=>d.k===norm(L.nom) && d.club===club && d.sid!==L.sid && d.w<=wFin).map(d=>+d.t);
    const depuisT=dur.length ? Math.max(...dur) : null;
    const o=valides.filter((x,i)=>i>coupe && (!depuisT || (x.t && +x.t>=depuisT)) && x.w>=w0 && (!dep || dep>wFin || x.w>=dep) && !x.e.exception);
    if(o.length<2) continue;
    const a=o[0].e.v, b=o[o.length-1].e.v;
    let sens;
    if(a.chargeNum!==null && b.chargeNum!==null && b.chargeNum!==a.chargeNum) sens = b.chargeNum>a.chargeNum ? 'monte' : 'baisse';
    else {
      const moy=v=>v.faites.reduce((x,s)=>x+s.reps,0)/v.faites.length;
      const ma=moy(a), mb=moy(b);
      sens = mb>ma+0.2 ? 'monte' : (mb<ma-0.2 ? 'baisse' : 'stagne');
    }
    res[sens].push({L, de:o[0], a:o[o.length-1]});
    res.n++;
  }
  if(res.n){
    const pm=res.monte.length/res.n;
    res.lecture = pm>=0.6 ? 'monte' : ((res.stagne.length+res.baisse.length)/res.n>=0.5 ? 'stagne' : 'mitige');
  }
  return res;
}
function branche(t, r){
  if(!t || !t.lecture) return null;
  if(t.lecture==='monte') return 'Ça monte : on ne touche à rien.';
  if(t.lecture==='mitige') return 'Une partie monte, une partie non : regarder exo par exo avant de toucher au programme.';
  if(!r || !r.lecture) return 'Ça stagne : regarder la récupération (pas de bilan cette semaine) avant de toucher au volume.';
  if(r.lecture==='bonne') return 'Ça stagne et la récupération est bonne : +1 série sur un muscle prioritaire, une semaine à la fois.';
  if(r.lecture==='mauvaise') return "Ça stagne et la récupération est mauvaise : baisser le volume avant de monter l'intensité.";
  return 'Ça stagne et la récupération est moyenne : à trancher par Alexandre (récup à surveiller avant d\'ajouter du volume).';
}

/* ============================== LE POIDS ============================== */
function poids(c, wMax){
  const ws=Object.keys(c.bilans).map(Number).sort((a,b)=>a-b).filter(w=>!wMax || w<=wMax);
  let pts=ws.filter(w=>c.bilans[w].champs.poids && c.bilans[w].champs.poids.val!==null).map(w=>({w, v:c.bilans[w].champs.poids.val}));
  if(!pts.length){ const vus=new Set(); c.corps.slice().sort((a,b)=>a.w-b.w).forEach(p=>{ if(!vus.has(p.w) && (!wMax || p.w<=wMax)){ vus.add(p.w); pts.push({w:p.w, v:p.v}); } }); }
  if(!pts.length) return null;
  const der=pts[pts.length-1], base=pts.find(p=>p.w>=der.w-4)||pts[0], dw=der.w-base.w;
  const parSem = dw>0 ? ((der.v-base.v)/base.v*100)/dw : null;
  return {pts, der, base, parSem, kgParSem: dw>0 ? (der.v-base.v)/dw : null};
}

return {CLIENTS, IGNORES, ACTIF_JOURS, J, fichierAppli, nomClient,
        JOURS, deux, jj, hm, jour, debutSemaine, versDate, txt, norm, decode, mediane, duree,
        reposSec, musclesDe, motsCles, citeExo, declarations, lireProgramme, defExo, clubSeance, labelSeance, rangExo, debutBloc, calage,
        construire, evaluer, reposExo, signaux, exoActuel, semaineApp, complet, dernierBilan,
        volume, recup, tendance, branche, poids, extrait, DOULEUR, SCORES};
});
