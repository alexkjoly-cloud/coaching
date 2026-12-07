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
  [/moyen fessier|abduct/, 'Moyen fessier'], [/adduct|interieur des cuisses/, 'Adducteurs'],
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
  const morceaux=t.split(/\s*·\s*/).map(x=>x.split(/\.\s/)[0]);
  const noms=[];
  morceaux.slice(0,2).forEach((m,i)=>{
    if(i===1 && (m.length>32 || /\d|rir|min\b/i.test(m))) return;
    m.split(/\s+et\s+|\s*,\s*|\s*\+\s*/).forEach(p=>{
      const s=sansAccent(p).replace(/\s+en position.*$/,'').trim(); if(!s || s.length>40) return;
      const trouve=MUSCLES.find(([re])=>re.test(s));
      if(trouve) noms.push(trouve[1]); else if(i===0 && !noms.length && s.length<=28 && !/\d/.test(s)) noms.push(p.trim().charAt(0).toUpperCase()+p.trim().slice(1));
    });
  });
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
// Les constantes en majuscules déclarées au premier niveau des scripts de la page.
function declarations(html){
  const out=[];
  for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)){
    const code=m[1], re=/^(?:const|let|var)\s+([A-Z][A-Z0-9_]*)\s*=\s*/gm; let d;
    while((d=re.exec(code))){
      const debut=d.index+d[0].length, fin=finExpression(code, debut);
      if(fin<0) continue;
      out.push({nom:d[1], expr:code.slice(debut, fin)});
      re.lastIndex=fin;
    }
  }
  return out;
}
// Les évalue dans l'ordre (une déclaration qui échoue est sautée, les autres continuent).
function valeurs(decls){
  const noms=[...new Set(decls.map(d=>d.nom))];
  const corps='"use strict";\n'+noms.map(n=>`var ${n};`).join('')+'\n'
    + decls.map(d=>`try{ ${d.nom} = (${d.expr}\n); }catch(e){}`).join('\n')
    + `\nreturn {${noms.map(n=>`${n}:${n}`).join(',')}};`;
  try{ return new Function(corps)(); }catch(e){ return null; }
}
function defDepuisObjet(e, defaut){
  if(!e || typeof e!=='object' || typeof e.nom!=='string') return null;
  const series = typeof e.series==='number' ? e.series : 0;
  let f = typeof e.pres==='string' ? R.fourchette(e.pres) : null;
  if(!f && Array.isArray(e.reps) && e.reps.length===2) f={series, bas:+e.reps[0], haut:+e.reps[1]};
  if(!f && !series) return null;
  const requis = +e.decide || +e.min || series || (f?f.series:0);
  const cible = [e.target, e.cible, e.muscles].find(x=>typeof x==='string') || '';
  const repos = reposSec(typeof e.repos==='string' ? e.repos : '') || reposSec(cible) || (defaut&&defaut.reposDefaut) || null;
  return {nom:decode(e.nom), f, requis, repos, muscles:musclesDe(typeof e.muscles==='string' ? e.muscles : cible),
          depuis: +e.depuis || null, des: +e.des || null, exception: typeof e.exception==='string' ? decode(e.exception) : null};
}
function programmeObjets(html, defaut){
  const v=valeurs(declarations(html)); if(!v) return null;
  const res={seances:{}, verrou: v.CLIENT_LOCKED===true, gain:null, calages:[1], blocs:[1], source:'objets'};
  if(v.PLAN && typeof v.PLAN.gainMin==='number' && typeof v.PLAN.gainMax==='number') res.gain={min:v.PLAN.gainMin, max:v.PLAN.gainMax};
  const onglets={}; let m; const reTab=/id="tab-([\w-]+)"[^>]*>\s*([^<]+?)\s*</g;
  while((m=reTab.exec(html))) onglets[m[1]]=decode(m[2]);
  const ajouter=(sid, s, exos)=>{
    const S=res.seances[sid]||(res.seances[sid]={label:onglets[sid]||decode(s.titre||s.onglet||s.nom||sid), exos:new Map(), ordre:[]});
    exos.forEach(e=>{
      const d=defDepuisObjet(e, defaut); if(!d) return;
      const k=norm(d.nom); if(!S.exos.has(k)) S.ordre.push(k); S.exos.set(k,d);
      // l'ancienne version d'un exo remplacé en cours de cycle (avant) garde sa propre fourchette
      if(e.avant && typeof e.avant==='object'){ const a=defDepuisObjet(Object.assign({}, e, e.avant, {depuis:null}), defaut); if(a){ const ka=norm(a.nom); if(!S.exos.has(ka)){ S.ordre.push(ka); S.exos.set(ka,a); } } }
    });
  };
  const vus=new Set();
  const parcourir=(o, cle, prof)=>{
    if(!o || typeof o!=='object' || vus.has(o) || prof>7) return;
    vus.add(o);
    if(typeof o.desDe==='number' && !res.calages.includes(o.desDe)) res.calages.push(o.desDe);
    if(Array.isArray(o.exos) && cle && !/^\d+$/.test(cle)){
      ajouter(cle, o, o.exos);
      // Variantes par club (appli d'Alexandre) : la séance « base_club » a ses remplaçants et ses ajouts.
      if(o.parClub && typeof o.parClub==='object') for(const [club, pc] of Object.entries(o.parClub)){
        if(!pc || typeof pc!=='object') continue;
        const retire=Array.isArray(pc.retire)?pc.retire:[], rem=pc.remplace||{}, mod=pc.modifie||{}, ins=pc.insere||{};
        const exos=o.exos.filter(e=>!retire.includes(e.exo)).flatMap(e=>[rem[e.exo] || Object.assign({}, e, mod[e.exo]||{})].concat(Array.isArray(ins[e.exo])?ins[e.exo]:[]));
        ajouter(`${cle}_${club}`, o, exos);
      }
    }
    for(const [k,x] of Object.entries(o)) if(x && typeof x==='object' && k!=='exos') parcourir(x, Array.isArray(o) ? cle : k, prof+1);
  };
  for(const [nom,val] of Object.entries(v)) if(val && typeof val==='object') parcourir(val, nom, 0);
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
function defExo(prog,sid,nom){
  if(!prog) return null;
  const k=norm(nom), s=prog.seances[sid];
  if(s && s.exos.has(k)) return s.exos.get(k);
  const autres=Object.values(prog.seances).map(x=>x.exos.get(k)).filter(x=>x && x.f);
  if(autres.length && autres.every(a=>a.f.bas===autres[0].f.bas && a.f.haut===autres[0].f.haut)) return autres[0];
  return null;
}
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
  c.seances.forEach(s=>s.exos.forEach(e=>e.series.sort((a,b)=>a.serie-b.serie)));
  // Un seul exercice, le même jour qu'une séance complète : sans doute le mauvais onglet ou la mauvaise semaine.
  c.seances.forEach(s=>{
    s.doute = s.exos.size<=1 && !!s.t0 && c.seances.some(o=>o!==s && o.exos.size>=2 && o.t0 && o.t0.toDateString()===s.t0.toDateString());
  });
  c.seances.sort((a,b)=>a.w-b.w || (a.t0||0)-(b.t0||0));
  c.semaines=[...new Set(c.seances.map(s=>s.w).concat(Object.keys(c.bilans).map(Number)))].filter(w=>!isNaN(w)).sort((a,b)=>a-b);
}

/* ============================== LE REPOS RÉEL ==============================
   Il ne se chronomètre pas : il se déduit de l'heure de saisie de deux séries qui se
   suivent (colonne MAJ, à la minute près). L'écart contient la série elle-même, donc
   le repos réel est plus court de 30 à 60 s. Même lecture que l'onglet de Franz :
   moins d'une minute = saisie groupée ; plus de 15 min = téléphone posé, on écarte.
   Court sous 70 % du repos prescrit, long au-dessus de 150 %. */
function reposExo(e, prescrit){
  const pts=e.series.filter(x=>x.t).sort((a,b)=>a.serie-b.serie);
  const mesures=[]; let groupe=0;
  for(let i=1;i<pts.length;i++){
    const d=(pts[i].t-pts[i-1].t)/1000;
    if(d<60){ groupe++; continue; }
    if(d<=900) mesures.push(d);
  }
  const med=mediane(mesures);
  let classe=null;
  if(med!==null && prescrit){ const r=med/prescrit; classe = r<0.7 ? 'court' : (r>1.5 ? 'long' : 'ok'); }
  else if(med===null && groupe) classe='groupe';
  return {mesures, med, prescrit:prescrit||null, groupe, classe};
}

/* ============================== NOTES ET EXERCICES ============================== */
const VIDES=new Set(['les','des','une','avec','par','sur','pour','dans','machine','smith','barre','haltere','halteres','poulie','assis','debout']);
// Les deux premiers mots qui désignent l'exo : « leg curl », « hip thrust », « developpe couche ».
function motsCles(nom){ return sansAccent(nom).replace(/\(.*?\)/g,' ').replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(w=>w.length>2 && !VIDES.has(w)).slice(0,2); }
const GENERIQUES=new Set(['developpe','tirage','rowing','extension','presse','elevations','rear','abduction']);
const CHANGEMENT=/machine|cass|a la place|remplac|chang|occup|pas dispo|indispo|autre salle|nouvelle salle|technique|reglage|cran/;

/* ============================== LA RÈGLE, EXO PAR EXO ============================== */
function evaluer(c, prog){
  c.prog=prog||null;
  const h=new Map();
  for(const s of c.seances){
    s.label=labelSeance(c.prog,s.sid,s.seance);
    for(const e of s.exos.values()){
      const k=s.sid+'|'+norm(e.nom);
      let L=h.get(k); if(!L){ L={k, sid:s.sid, seance:s.seance, nom:e.nom, occ:[]}; h.set(k,L); }
      const d=defExo(c.prog,s.sid,e.nom);
      e.def=d; e.v=R.verdict(e.series.map(x=>({kg:x.kg,reps:x.reps})), d&&d.f, d&&d.requis, {unifier:c.conf.unifier});
      e.exception=(d&&d.exception)||null;
      e.repos=reposExo(e, d ? d.repos : (c.conf.reposDefaut||null));
      e.tr=null; e.prec=null; e.precAilleurs=false;
      L.occ.push({w:s.w, t:s.t0, e, s});
    }
    // La séance réelle : le plus gros groupe de séries notées à moins de 30 min d'intervalle.
    // Une série notée des heures avant ou après (oubli, correction) ne l'allonge pas.
    const ts=[...s.exos.values()].flatMap(e=>e.series.map(x=>+x.t)).filter(Boolean).sort((a,b)=>a-b);
    let best=[], cur=[];
    ts.forEach((x,i)=>{ if(i && x-ts[i-1]>30*60e3){ if(cur.length>best.length) best=cur; cur=[]; } cur.push(x); });
    if(cur.length>best.length) best=cur;
    s.debut = best.length ? new Date(best[0]) : s.t0;
    s.fin = best.length ? new Date(best[best.length-1]) : s.t1;
    s.duree = best.length>1 ? (best[best.length-1]-best[0])/1000 : null;
    s.jour = s.debut || s.t0;   // le jour où la séance a vraiment eu lieu (une série notée un autre jour ne le déplace pas)
    s.aPart = ts.length-best.length;
    // Une série notée un autre jour que le reste de la séance (oubli rattrapé, mauvais onglet, correction) :
    // sa valeur est peut-être celle d'une autre séance.
    for(const e of s.exos.values()) e.autreJour = (s.debut && s.fin) ? e.series.filter(x=>x.t && (x.t < +s.debut-6*3600e3 || x.t > +s.fin+6*3600e3)).map(x=>({serie:x.serie, t:x.t})) : [];
    // Une note de la séance qui parle de l'exo (et d'un changement : machine, salle, remplacement).
    if(s.note){
      const n=' '+sansAccent(s.note.texte).replace(/[^a-z0-9]+/g,' ')+' ';
      for(const e of s.exos.values()){
        const mots=motsCles(e.nom);
        e.noteParle = mots.length>0 && (n.includes(' '+mots.join(' ')+' ') || (mots[0].length>=5 && !GENERIQUES.has(mots[0]) && n.includes(' '+mots[0]+' ')));
        e.noteChangement = e.noteParle && CHANGEMENT.test(n);
      }
    }
  }
  for(const L of h.values()){
    L.occ.sort((a,b)=>a.w-b.w || (a.t||0)-(b.t||0));
    for(let i=1;i<L.occ.length;i++){ L.occ[i].e.tr=R.transition(L.occ[i-1].e.v, L.occ[i].e.v); L.occ[i].e.prec=L.occ[i-1]; }
  }
  // Programme changé (nouvelle séance, nouveau bloc) : la première fois dans la nouvelle séance se
  // compare à la dernière fois du même exercice ailleurs, de préférence avec la même fourchette.
  const parNom=new Map();
  for(const L of h.values()){ const k=norm(L.nom); (parNom.get(k)||parNom.set(k,[]).get(k)).push(L); }
  for(const L of h.values()){
    const o=L.occ[0]; if(!o || o.e.prec) continue;
    const f=o.e.v.f, memeF=x=>f && x.e.v.f && x.e.v.f.bas===f.bas && x.e.v.f.haut===f.haut;
    let best=null;
    for(const A of parNom.get(norm(L.nom))) if(A!==L) for(const x of A.occ){
      const avant=(x.t && o.t) ? x.t<o.t : x.w<o.w;
      if(!avant) continue;
      if(!best || (memeF(x) && !memeF(best)) || (memeF(x)===memeF(best) && (x.t&&best.t ? x.t>best.t : x.w>best.w))) best=x;
    }
    if(best){
      o.e.prec=best; o.e.tr=R.transition(best.e.v, o.e.v); o.e.precAilleurs=true;
      if(o.e.tr && !memeF(best)) o.e.tr.regle=null;   // fourchettes différentes : la règle ne se juge pas
    }
  }
  for(const L of h.values()){
    // Un début de bloc entre deux fois (nouveau programme, technique revue) : la règle ne se juge pas.
    for(const o of L.occ){
      const p=o.e.prec; if(!p || !o.e.tr) continue;
      const dep=o.e.def && o.e.def.depuis;
      if(o.e.exception){ o.e.tr.regle=null; o.e.tr.exception=true; }   // exception décidée par Alexandre : la règle de charge ne se juge pas
      if(dep && p.w<dep && o.w>=dep){ o.e.tr.regle=null; o.e.tr.bloc=true; o.e.tr.changement=true; }   // nouvelle machine ou version (depuis)
      else if(p.w<debutBloc(c.prog,o.w)){ o.e.tr.regle=null; o.e.tr.bloc=true; }
      // La fois d'avant était la semaine de calage d'un programme (S1, ou la 1re semaine d'un bloc) : pas de faute de règle.
      else if(o.e.tr.regle==='tot' && calage(c.prog,p.w)){ o.e.tr.regle=null; o.e.tr.calage=true; }
    }
    const wDer=L.occ.length ? L.occ[L.occ.length-1].w : 1, depDer=L.occ.length && L.occ[L.occ.length-1].e.def ? L.occ[L.occ.length-1].e.def.depuis : null;
    const dB=Math.max(debutBloc(c.prog, wDer), depDer && depDer<=wDer ? depDer : 1);
    const dansBloc=L.occ.filter(o=>o.w>=dB);
    let n=0; for(let i=dansBloc.length-1;i>=1;i--){ const sens=dansBloc[i].e.tr && dansBloc[i].e.tr.sens; if(sens==='charge+'||sens==='reps+') break; n++; }
    L.stagne=n; L.der=L.occ[L.occ.length-1];
    // Yo-yo (Hersovyac : « quand les perfs font le yo-yo plusieurs semaines » → variante proche)
    const signes=dansBloc.slice(1).slice(-6).map(o=>o.e.tr ? ({'charge+':1,'reps+':1,'charge-':-1,'reps-':-1})[o.e.tr.sens]||0 : 0).filter(x=>x!==0);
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
  for(const L of c.histo.values()){
    const d=L.der; if(!d || !(maint-d.t<ACTIF_JOURS*J) || d.s.doute) continue;
    const r10=maint-d.t<10*J;
    if(d.e.exception) continue;   // exception d'Alexandre : pas un signal de règle
    if(d.e.v.etat==='monter') sig.monter.push(L);
    if(d.e.v.plusieursCharges && r10) sig.unifier.push(L);
    if(d.e.v.typo && r10) sig.typo.push(L);
    if(d.e.tr && r10 && !d.e.noteChangement){   // expliqué par une note de la séance : pas un signal
      if(d.e.tr.regle==='tot') sig.tot.push(L);
      if(d.e.tr.regle==='pasMonte') sig.pasMonte.push(L);
      if(d.e.tr.sens==='charge-' && !d.e.tr.changement) sig.baisses.push(L);
    }
    if(d.e.repos && d.e.repos.classe==='court' && r10) sig.reposCourt.push(L);
    if(L.stagne>=3) sig.stagnent.push(L);
    if(L.yoyo) sig.yoyo.push(L);
  }
  sig.douleurs.sort((a,b)=>b.t-a.t);
  return sig;
}
function semaineApp(c, maint){
  maint=maint||Date.now();
  const rec=c.seances.filter(s=>s.t0 && maint-s.t0<10*J && !s.doute);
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
    const dep=L.occ.length && L.occ[L.occ.length-1].e.def ? L.occ[L.occ.length-1].e.def.depuis : null;
    const o=L.occ.filter(x=>x.w>=w0 && x.w<=wFin && (!dep || dep>wFin || x.w>=dep) && !x.s.doute && x.e.v.etat!=='vide' && !x.e.exception);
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
        reposSec, musclesDe, motsCles, lireProgramme, defExo, labelSeance, rangExo, debutBloc,
        construire, evaluer, reposExo, signaux, semaineApp, complet, dernierBilan,
        volume, recup, tendance, branche, poids, extrait, DOULEUR, SCORES};
});
