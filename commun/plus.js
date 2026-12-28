/*
  © 2026 Alexandre Joly. Tous droits réservés.
  Ce code est une œuvre protégée par le droit d'auteur (Code de la propriété
  intellectuelle, art. L112-2 et L122-6). Toute reproduction, adaptation ou
  réutilisation, totale ou partielle, sans l'autorisation écrite de l'auteur
  est interdite et constitue une contrefaçon (art. L335-3).

  MODULE COMMUN DES APPLIS DE SUIVI · chargé par une ligne en bas de chaque appli,
  par l'espace coach (coach.html) et par l'outil de bilan (outils/bilan.js, sous Node).

  - SuiviPlus.Regle : la double progression stricte de la méthode, écrite une seule
    fois. L'espace coach et les applis lisent les séries avec le même calcul.
  - Sous chaque exercice, « Aujourd'hui » : ce que la règle demande, calculé sur la
    dernière fois où l'exercice a été fait (pas seulement la semaine d'avant).
  - Le bouton « Courbe » : l'historique de l'exercice, semaine par semaine.

  Le module ne fait que LIRE le stockage de l'appli et afficher. Il n'écrit rien,
  n'envoie rien à la Sheet, et ne change ni les clés ni le format des données.
  Si une appli ne ressemble pas à ce qu'il connaît, il ne fait rien.
*/
(function(){
'use strict';

/* =====================================================================
   LA RÈGLE (methode-alex, progression.md)
   La charge ne monte QUE quand la borne haute de la fourchette est atteinte
   sur TOUTES les séries, avec une seule charge pour toutes les séries.
   Jamais sur le RIR, le ressenti ou le numéro de semaine.
   Série sous le bas de la fourchette : pas de règle écrite, on garde la charge.
   ===================================================================== */
function nombre(x){
  if(x===null || x===undefined) return null;
  const s = String(x).trim().replace(',', '.');
  if(!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return parseFloat(s);
}
/* Charge normalisée pour comparer deux séries : « 120 », « 120,0 », « 120 kg » donnent « 120 ».
   Une charge écrite en texte (« 2×22,5 ») est gardée telle quelle, en minuscules. */
function charge(raw){
  if(raw===null || raw===undefined) return '';
  const s = String(raw).trim().toLowerCase().replace(/\s*kgs?$/,'').replace(/\s+/g,' ');
  const n = nombre(s);
  return n===null ? s : String(n);
}
/* « 3 × 8-12 », « 3 × 6–10 », « 2 × 10-12 (par jambe) » → {series, bas, haut} */
function fourchette(pres){
  const m = /(\d+)\s*[×xX*]\s*(\d+)\s*(?:-|–|—|à)\s*(\d+)/.exec(String(pres||''));
  if(!m) return null;
  const f = {series:+m[1], bas:+m[2], haut:+m[3]};
  return (f.bas>0 && f.haut>=f.bas) ? f : null;
}
function fr(x){ return String(Math.round(x*100)/100).replace('.', ','); }
/* Une charge à l'écran : « 17,5 » plutôt que « 17.5 », le texte libre tel quel. */
function kgAff(raw){ const n=nombre(raw); return n!==null ? fr(n) : esc(String(raw===null||raw===undefined?'':raw).trim()||'?'); }
/* « 100 kg · 9 · 9 · 6 » quand la charge est la même partout, sinon série par série. */
function seriesAff(series){
  const ch=[...new Set(series.map(s=>charge(s.kg)).filter(Boolean))];
  const reps=s=>esc(s.reps!==null&&s.reps!==undefined&&String(s.reps).trim()!=='' ? String(s.reps).trim() : '?');
  if(ch.length===1) return `${kgAff(ch[0])}${nombre(ch[0])!==null?' kg':''} · ${series.map(reps).join(' · ')}`;
  return series.map(s=>`${kgAff(s.kg)} × ${reps(s)}`).join(' · ');
}

/* series : [{kg, reps}] dans l'ordre des séries (valeurs brutes, texte ou nombre).
   f : la fourchette (ou null). requis : séries à faire (sinon celles de la fourchette).
   Une charge laissée vide après une série chargée est lue comme la même charge :
   beaucoup ne retapent pas le poids à chaque série. */
function verdict(series, f, requis, opts){
  opts = opts || {};
  let derniere = '', nonNotees = 0;
  const faites = [];
  (series||[]).forEach((s,n)=>{
    const reps = nombre(s && s.reps);
    if((reps===null || reps<=0) && s && String(s.kg===null||s.kg===undefined?'':s.kg).trim()!=='') nonNotees++;
    let kg = charge(s && s.kg);
    if(kg==='' && derniere!=='') kg = derniere;
    if(kg!=='') derniere = kg;
    if(reps!==null && reps>0) faites.push({kg, reps, n});   // n : le rang de la série (1re, 2e…)
  });
  const out = {etat:'vide', charge:null, chargeNum:null, conseil:null, faites, toutesEnHaut:false, sousBas:false,
               plusieursCharges:false, typo:false, nonNotees, f:f||null, requis:0, decide:0};
  if(!faites.length) return out;
  // Un chiffre oublié ou doublé (« 6 » au lieu de « 65 ») n'est pas une autre charge : on le lit
  // comme la charge des autres séries, et on le signale. Il faut que cette charge revienne au moins deux fois.
  const freq = {}; faites.forEach(s=>{ if(s.kg!=='') freq[s.kg]=(freq[s.kg]||0)+1; });
  const principale = Object.keys(freq).sort((a,b)=>freq[b]-freq[a])[0];
  const P = nombre(principale);
  if(P!==null && P>0 && freq[principale]>=2){
    faites.forEach(s=>{
      const n = nombre(s.kg);
      if(n===null || n<=0 || n===P) return;
      const a = String(n).replace('.',''), b = String(P).replace('.','');
      if((b.startsWith(a) && n<P/2) || (a.startsWith(b) && n>P*2)){ s.kg = principale; out.typo = true; }
    });
  }
  const charges = [...new Set(faites.map(s=>s.kg).filter(k=>k!==''))];
  out.plusieursCharges = charges.length>1;
  out.requis = requis || (f && f.series) || faites.length;
  // decide (appli d'Alexandre) : seules les N premières séries décident de la montée, la suivante est
  // facultative (même lecture que son badge « Monte la charge »). Sans decide, toutes les séries notées comptent.
  out.decide = +opts.decide || 0;
  const juge = out.decide ? faites.slice(0, out.decide) : faites;
  const besoin = out.decide ? Math.min(out.decide, Math.max(2, Math.min(out.requis, out.decide))) : out.requis;
  const chargesJuge = [...new Set(juge.map(s=>s.kg).filter(k=>k!==''))];
  if(f){
    out.toutesEnHaut = chargesJuge.length<=1 && juge.length>=besoin && juge.every(s=>s.reps>=f.haut);
    out.sousBas = juge.some(s=>s.reps<f.bas);
  }
  // Charge de référence (celle qui sert aux comparaisons) : la seule ; sinon la plus lourde avec
  // laquelle le bas de la fourchette est atteint ; sinon la plus légère. La charge CONSEILLÉE pour la
  // prochaine fois est la même, sauf opts.unifier='legere' (Philippe, 07/12, par prudence) : la plus légère.
  let ref = '';
  if(charges.length===1) ref = charges[0];
  else if(charges.length>1){
    const nums = charges.map(nombre);
    if(nums.every(v=>v!==null)){
      const ok = faites.filter(s=>!f || s.reps>=f.bas).map(s=>nombre(s.kg)).filter(v=>v!==null);
      ref = String(ok.length ? Math.max(...ok) : Math.min(...nums));
      if(opts.unifier==='legere') out.conseil = ok.length ? Math.min(...ok) : Math.min(...nums);
    } else {
      const compte = {}; faites.forEach(s=>{ if(s.kg!=='') compte[s.kg]=(compte[s.kg]||0)+1; });
      ref = Object.keys(compte).sort((a,b)=>compte[b]-compte[a])[0];
    }
  }
  out.charge = ref;
  out.chargeNum = nombre(ref);
  if(out.conseil===null) out.conseil = out.chargeNum;
  out.etat = out.toutesEnHaut ? 'monter' : ((out.decide ? chargesJuge.length>1 : out.plusieursCharges) ? 'unifier' : 'garder');
  return out;
}

/* Ce qui a bougé entre deux fois du même exercice, et si la règle a été suivie.
   sens : 'charge+', 'charge-', 'reps+', 'reps-', '=' ; regle : null, 'tot' (monté sans
   avoir le haut partout), 'pasMonte' (le haut partout, et la charge n'a pas bougé). */
function transition(avant, apres){
  if(!avant || !apres || avant.etat==='vide' || apres.etat==='vide') return null;
  const a = avant.chargeNum, b = apres.chargeNum;
  const r = {sens:'=', regle:null};
  if(a!==null && b!==null && b>a){
    r.sens='charge+';
    if(avant.etat!=='monter'){ r.regle='tot'; if(avant.nonNotees) r.incertain=true; }   // une série non notée la fois d'avant : peut-être faite
    return r;
  }
  if(a!==null && b!==null && b<a){ r.sens='charge-'; return r; }
  if(a===null || b===null){ if(avant.charge!==apres.charge && avant.charge && apres.charge){ r.sens='autre'; return r; } }
  // Reps comparées série par série, sur les séries faites les deux fois : 3 séries contre 2 (séance plus
  // courte, série facultative) n'est pas une baisse, et une série non notée ne décale pas les autres.
  const rangs = new Set(apres.faites.map(s=>s.n));
  let communes = avant.faites.filter(s=>s.n!==undefined && rangs.has(s.n)).map(s=>s.n);
  let sa, sb;
  if(communes.length){
    const c = new Set(communes);
    sa = avant.faites.filter(s=>c.has(s.n)).reduce((x,s)=>x+s.reps,0); sb = apres.faites.filter(s=>c.has(s.n)).reduce((x,s)=>x+s.reps,0);
  } else {
    const n = Math.min(avant.faites.length, apres.faites.length);
    sa = avant.faites.slice(0,n).reduce((x,s)=>x+s.reps,0); sb = apres.faites.slice(0,n).reduce((x,s)=>x+s.reps,0);
  }
  r.sens = sb>sa ? 'reps+' : (sb<sa ? 'reps-' : '=');
  if(avant.etat==='monter' && !apres.plusieursCharges) r.regle='pasMonte';
  return r;
}

/* Comment trouver sa charge la 1re fois. Une appli peut la remplacer avec CALAGE_RESERVE
   (Alexis : 1re série à 1-2 reps de l'échec, 2e à l'échec). Par défaut : 2 reps en réserve. */
function phraseCalage(){ return typeof CALAGE_RESERVE==='string' ? CALAGE_RESERVE : 'en gardant 2 répétitions en réserve'; }

/* La phrase « Aujourd'hui », à partir du verdict de la dernière fois. */
function consigne(v, f){
  if(!v || v.etat==='vide'){
    return f ? `Première fois : trouve une charge qui te fait faire entre ${f.bas} et ${f.haut} répétitions, ${phraseCalage()}.`
             : `Première fois : trouve ta charge ${phraseCalage()}.`;
  }
  const kg = v.chargeNum!==null ? `<b>${fr(v.chargeNum)} kg</b>` : (v.charge ? `<b>${esc(v.charge)}</b>` : 'la même charge');
  if(v.chargeNum===0 && v.etat!=='monter'){
    if(v.sousBas && f) return `Au poids du corps : essaie de revenir dans ta fourchette, ${f.bas} à ${f.haut} répétitions, sur chaque série.`;
    return `Au poids du corps : essaie de faire une répétition de plus sur au moins une série.`;
  }
  if(v.etat==='monter'){
    const ou = v.decide ? `sur tes ${v.decide} premières séries` : 'à chaque série';
    return v.chargeNum===0
      ? `Tu as fait ${f.haut} ${ou} : <b>ajoute un peu de lest</b>, sur toutes tes séries.`
      : `Tu as fait ${f.haut} ${ou} : <b>monte la charge</b> du plus petit cran possible, sur toutes tes séries.`;
  }
  if(v.etat==='unifier'){
    const c = v.conseil!==null && v.conseil!==undefined ? `<b>${fr(v.conseil)} kg</b>` : kg;
    return `Tes charges changeaient d'une série à l'autre. Aujourd'hui, garde ${c} sur toutes tes séries.`;
  }
  if(v.sousBas && f) return `Garde ${kg} et essaie de revenir dans ta fourchette, ${f.bas} à ${f.haut} répétitions, sur chaque série.`;
  return `Garde ${kg} et essaie de faire une répétition de plus sur au moins une série.`;
}

function esc(s){
  return String(s===null||s===undefined?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

const Regle = {nombre, charge, fourchette, verdict, transition, consigne, fr, esc, kgAff, seriesAff};
if(typeof window!=='undefined') window.SuiviPlus = {Regle};
if(typeof module==='object' && module.exports) module.exports = {Regle};
if(typeof document==='undefined') return;   // sous Node (outil de bilan) : la règle seulement

/* =====================================================================
   DANS LES APPLIS CLIENTS (modèle « classique » : PROGRAMME, getKey, currentWeek)
   ===================================================================== */
/* Les applis déclarent leurs variables au niveau global (const, let, function) : on les
   lit directement, chaque fois derrière un typeof pour ne rien casser si elles manquent. */
function appliClassique(){
  return typeof PROGRAMME==='object' && !!PROGRAMME && typeof getKey==='function' &&
         typeof SESSIONS!=='undefined' && Array.isArray(SESSIONS) && typeof currentWeek==='number' &&
         typeof updateRef==='function' && !!document.querySelector('[id^="ref-"]');
}

function demarrerAppli(){
  if(!appliClassique()) return;
  const NB = typeof NB_SEMAINES==='number' ? NB_SEMAINES : 12;
  const PREMIERE = typeof PREMIERE_SEMAINE==='number' ? PREMIERE_SEMAINE : 1;
  const semaine = () => currentWeek;
  const vu = (sid,ei,w) => { try{ return typeof exoVu==='function' ? exoVu(sid,ei,w) : PROGRAMME[sid].exos[ei]; }catch(e){ return PROGRAMME[sid].exos[ei]; } };
  const lire = k => { try{ return localStorage.getItem(k); }catch(e){ return null; } };

  function seriesDe(sid,ei,w){
    const exo = vu(sid,ei,w), out = [];
    const n = Math.max(exo.series||0, PROGRAMME[sid].exos[ei].series||0, 1);
    for(let s=1;s<=n;s++){
      const kg = lire(getKey(sid,ei,s,'kg',w)), reps = lire(getKey(sid,ei,s,'reps',w));
      if((kg!==null && kg!=='') || (reps!==null && reps!=='')) out.push({kg, reps});
    }
    return out;
  }
  // Même exercice que celui affiché cette semaine (un exercice remplacé en cours de cycle
  // ne se compare pas à l'ancien), et déjà commencé (des).
  function memeExo(sid,ei,w,ref){
    const e = PROGRAMME[sid].exos[ei], cw = semaine();
    if(e.des && w<e.des) return false;
    // depuis : l'exo a changé (machine, variante) cette semaine-là, avec ou sans « avant » :
    // les semaines d'avant ne se comparent pas à celles d'après, même sous le même nom.
    if(e.depuis && ((cw>=e.depuis && w<e.depuis) || (cw<e.depuis && w>=e.depuis))) return false;
    return vu(sid,ei,w).nom === ref;
  }
  function derniereFois(sid,ei){
    const cw = semaine(), nom = vu(sid,ei,cw).nom;
    for(let w=cw-1; w>=PREMIERE; w--){
      if(!memeExo(sid,ei,w,nom)) continue;
      const series = seriesDe(sid,ei,w);
      if(series.some(s=>Regle.nombre(s.reps)!==null)) return {w, series};
    }
    return null;
  }

  /* ---------- Styles (couleurs de l'appli) ---------- */
  const st = document.createElement('style');
  st.textContent = `
  /* Lisible d'un coup d'œil entre deux séries : 13,5 px, étiquettes à 12 px, gris assez clair sur le noir.
     Les couleurs de texte secondaire sont fixées ici : le --muted de certaines applis est trop pâle pour du texte utile. */
  .plus-guide{margin:0 14px 10px;padding:9px 12px;border-left:3px solid rgba(240,237,232,0.28);background:rgba(240,237,232,0.04);border-radius:0 4px 4px 0;font-size:13.5px;line-height:1.45;color:var(--white,#f0ede8)}
  .plus-guide .pg-k{display:block;font-size:12px;font-weight:500;letter-spacing:0.1em;text-transform:uppercase;color:rgba(240,237,232,0.66);margin-bottom:2px}
  .plus-guide .pg-l + .pg-l{margin-top:7px}
  .plus-guide b{font-weight:700;color:var(--white,#f0ede8)}
  .plus-guide.up{border-left-color:var(--green,#3eb87a);background:rgba(62,184,122,0.07)}
  .plus-guide.up .pg-obj .pg-k{color:var(--green,#3eb87a)}
  .plus-guide.warn{border-left-color:var(--gold,#c9a84c);background:rgba(201,168,76,0.06)}
  .plus-guide.warn .pg-obj .pg-k{color:var(--gold,#c9a84c)}
  .plus-chip{position:relative;display:inline-flex;align-items:center;justify-content:center;min-height:32px;margin-top:6px;margin-left:4px;font-family:'DM Sans',sans-serif;font-size:12px;font-weight:500;letter-spacing:0.06em;text-transform:uppercase;padding:5px 10px;border-radius:4px;background:rgba(240,237,232,0.07);color:var(--white,#f0ede8);border:1px solid rgba(240,237,232,0.18);cursor:pointer;touch-action:manipulation}
  .plus-chip::after{content:'';position:absolute;inset:-6px -3px}   /* zone de toucher portée à 44 px sans grossir le bouton */
  .plus-chip:active{transform:scale(0.94)}
  .plus-chip:focus-visible,.plus-fermer:focus-visible,.plus-bas:focus-visible{outline:2px solid var(--red,#e63232);outline-offset:2px}
  .plus-voile{position:fixed;inset:0;z-index:500;background:rgba(0,0,0,0.7);display:flex;align-items:flex-end;justify-content:center;animation:plus-fondu .18s ease-out}
  .plus-feuille{width:100%;max-width:560px;max-height:86vh;max-height:86dvh;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:var(--dark,#111);border-top:1px solid rgba(240,237,232,0.14);border-radius:12px 12px 0 0;padding:0 16px calc(16px + env(safe-area-inset-bottom));color:var(--white,#f0ede8);font-family:'DM Sans',sans-serif;animation:plus-monte .22s cubic-bezier(0.22,1,0.36,1)}
  .plus-tete{position:sticky;top:0;z-index:1;background:var(--dark,#111);display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:8px 0 10px;margin-bottom:4px;touch-action:none}
  .plus-tete::before{content:'';position:absolute;left:50%;top:6px;width:38px;height:4px;margin-left:-19px;border-radius:2px;background:rgba(240,237,232,0.22)}
  .plus-tete > div{padding-top:12px;min-width:0}
  .plus-sur{font-size:12px;font-weight:500;letter-spacing:0.12em;text-transform:uppercase;color:var(--red,#e63232)}
  .plus-titre{font-family:'Bebas Neue',sans-serif;font-size:24px;letter-spacing:0.04em;line-height:1.1;overflow-wrap:anywhere}
  .plus-fermer{background:rgba(240,237,232,0.06);border:1px solid rgba(240,237,232,0.18);color:var(--white,#f0ede8);border-radius:50%;width:44px;height:44px;margin-top:8px;font-size:24px;line-height:1;cursor:pointer;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;touch-action:manipulation}
  .plus-graph{width:100%;height:auto;display:block;margin:4px 0 12px}
  .plus-ligne{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;padding:10px 0;border-top:1px solid rgba(240,237,232,0.09);font-size:14px}
  .plus-ligne .pl-w{font-family:'Bebas Neue',sans-serif;font-size:17px;letter-spacing:0.05em;color:rgba(240,237,232,0.62);width:32px;flex:0 0 auto}
  .plus-ligne .pl-s{flex:1;min-width:0;font-variant-numeric:tabular-nums}
  .plus-ligne .pl-t{font-size:12px;font-weight:500;letter-spacing:0.04em;white-space:nowrap}
  .plus-ligne .pl-s .pl-t{margin-left:4px}
  .pl-up{color:var(--green,#3eb87a)} .pl-down{color:#f05a5a} .pl-eq{color:rgba(240,237,232,0.62)} .pl-warn{color:var(--gold,#c9a84c)}
  .plus-vide{font-size:14px;color:rgba(240,237,232,0.66);padding:12px 0}
  .plus-bas{display:block;width:100%;min-height:48px;margin-top:14px;border-radius:6px;border:1px solid rgba(240,237,232,0.18);background:rgba(240,237,232,0.06);color:var(--white,#f0ede8);font-family:'DM Sans',sans-serif;font-size:15px;font-weight:500;cursor:pointer;touch-action:manipulation}
  @keyframes plus-fondu{from{opacity:0}}
  @keyframes plus-monte{from{transform:translateY(40px);opacity:0.4}}
  @media (prefers-reduced-motion: reduce){ .plus-voile,.plus-feuille{animation:none} .plus-chip:active{transform:none} }
  `;
  document.head.appendChild(st);

  /* ---------- « Aujourd'hui » sous chaque exercice ---------- */
  function majGuide(sid,ei){
    const ref = document.getElementById(`ref-${sid}-e${ei}`);
    if(!ref) return;
    let el = document.getElementById(`plus-${sid}-e${ei}`);
    if(!el){ el = document.createElement('div'); el.id = `plus-${sid}-e${ei}`; el.className = 'plus-guide'; ref.insertAdjacentElement('afterend', el); }
    const cw = semaine(), exo = vu(sid,ei,cw);
    const e0 = PROGRAMME[sid].exos[ei];
    const bc = document.getElementById(`courbe-${sid}-e${ei}`);
    if(bc) bc.setAttribute('aria-label', `Courbe : ${exo.nom}`);   // le nom suit la semaine affichée
    if(e0.des && cw<e0.des){ el.style.display='none'; return; }
    el.style.display = '';
    const f = Regle.fourchette(exo.pres);
    const d = derniereFois(sid,ei);
    let html = '', cls = '';
    if(typeof exo.exception==='string' && exo.exception){
      // Une exception décidée par Alexandre pour cet exo passe avant la règle de charge.
      if(d && (!ref.textContent.trim() || d.w!==cw-1)) html += `<div class="pg-l"><span class="pg-k">La dernière fois · semaine ${d.w}</span>${seriesAff(d.series)}</div>`;
      html += `<div class="pg-l pg-obj"><span class="pg-k">Ta consigne sur cet exo</span>${esc(exo.exception)}</div>`;
      el.className = 'plus-guide'; el.innerHTML = html; return;
    }
    if(!d){
      if(e0.depuis && cw>=e0.depuis) html = `<div class="pg-l pg-obj"><span class="pg-k">Nouvelle machine ou nouvelle version</span>Tu repars de zéro sur celle-ci : trouve une charge qui te fait faire ${f?`entre ${f.bas} et ${f.haut} répétitions`:'ta fourchette'}, ${typeof CALAGE_RESERVE==='string' ? phraseCalage() : 'en gardant 1 à 2 répétitions en réserve'}.</div>`;
      else if(cw<=PREMIERE) html = `<div class="pg-l pg-obj"><span class="pg-k">Première semaine</span>Tu cales tes charges : ${f?`entre ${f.bas} et ${f.haut} répétitions, `:''}${phraseCalage()}.</div>`;
      else html = `<div class="pg-l pg-obj"><span class="pg-k">Aujourd'hui</span>${Regle.consigne(null,f)}</div>`;
    } else {
      // La dernière fois se juge avec ses propres séries (un exo qui passe de 2 à 3 séries, evolue) :
      // 15 · 15 sur 2 séries prévues, c'est le haut partout.
      const exD = vu(sid,ei,d.w);
      const v = Regle.verdict(d.series, Regle.fourchette(exD.pres) || f, exD.series, {decide:exD.decide});   // decide : la 3e série est facultative
      // La ligne de l'appli montre déjà la semaine d'avant ; on ne répète que si elle est vide.
      if(!ref.textContent.trim() || d.w!==cw-1){
        html += `<div class="pg-l"><span class="pg-k">La dernière fois · semaine ${d.w}</span>${seriesAff(d.series)}</div>`;
      }
      html += `<div class="pg-l pg-obj"><span class="pg-k">Aujourd'hui</span>${Regle.consigne(v,f)}</div>`;
      cls = v.etat==='monter' ? 'up' : ((v.etat==='unifier' || v.sousBas) ? 'warn' : '');
    }
    el.className = 'plus-guide' + (cls ? ' '+cls : '');
    el.innerHTML = html;
  }
  function majTous(){ SESSIONS.forEach(sid=>PROGRAMME[sid].exos.forEach((_,ei)=>{ try{ majGuide(sid,ei); }catch(e){} })); }

  const origRef = window.updateRef;
  if(typeof origRef==='function'){
    window.updateRef = function(sid,ei){
      const r = origRef.apply(this, arguments);
      try{ majGuide(sid,ei); }catch(e){}
      return r;
    };
  }

  /* ---------- « Courbe » : l'historique d'un exercice ---------- */
  function historique(sid,ei){
    const cw = semaine(), nom = vu(sid,ei,cw).nom, out = [];
    for(let w=PREMIERE; w<=NB; w++){
      if(!memeExo(sid,ei,w,nom)) continue;
      const series = seriesDe(sid,ei,w);
      if(!series.some(s=>Regle.nombre(s.reps)!==null)) continue;
      const exo = vu(sid,ei,w);
      out.push({w, series, v:Regle.verdict(series, Regle.fourchette(exo.pres), exo.series, {decide:exo.decide})});
    }
    for(let i=1;i<out.length;i++) out[i].t = Regle.transition(out[i-1].v, out[i].v);
    return out;
  }
  function graphe(h){
    const pts = h.filter(x=>x.v.chargeNum!==null);
    if(pts.length<2) return '';
    const W=320, H=160, g0=38, d0=12, h0=18, b0=28;
    const ks = pts.map(p=>p.v.chargeNum);
    let lo = Math.min(...ks), hi = Math.max(...ks);
    const emp = Math.max(hi-lo, Math.max(2.5, hi*0.08));
    const mid = (hi+lo)/2; lo = mid-emp/2; hi = mid+emp/2;
    const x = i => g0 + (pts.length===1 ? (W-g0-d0)/2 : i*(W-g0-d0)/(pts.length-1));
    const y = k => h0 + (hi-k)*(H-h0-b0)/(hi-lo);
    let s = `<svg class="plus-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Charge par semaine">`;
    [hi, (hi+lo)/2, lo].forEach(k=>{ s += `<line x1="${g0}" x2="${W-d0}" y1="${y(k)}" y2="${y(k)}" stroke="currentColor" stroke-opacity="0.08"/><text x="${g0-6}" y="${y(k)+3}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.7">${fr(Math.round(k*2)/2)}</text>`; });
    s += `<polyline fill="none" stroke="var(--red,#e63232)" stroke-width="2" stroke-linejoin="round" points="${pts.map((p,i)=>`${x(i)},${y(p.v.chargeNum)}`).join(' ')}"/>`;
    pts.forEach((p,i)=>{
      const top = p.v.etat==='monter';
      s += `<circle cx="${x(i)}" cy="${y(p.v.chargeNum)}" r="${top?4.5:3.5}" fill="${top?'var(--green,#3eb87a)':'var(--red,#e63232)'}" stroke="var(--dark,#111)" stroke-width="1.5"/>`;
      s += `<text x="${x(i)}" y="${H-8}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.7">S${p.w}</text>`;
    });
    return s + `</svg>`;
  }
  function libelle(t){
    if(!t) return '';
    if(t.regle==='tot') return `<span class="pl-t pl-warn">monté trop tôt</span>`;
    if(t.regle==='pasMonte') return `<span class="pl-t pl-warn">pouvait monter</span>`;
    return ({'charge+':'<span class="pl-t pl-up">charge ↑</span>','reps+':'<span class="pl-t pl-up">reps ↑</span>',
             'charge-':'<span class="pl-t pl-down">charge ↓</span>','reps-':'<span class="pl-t pl-down">reps ↓</span>',
             '=':'<span class="pl-t pl-eq">=</span>'})[t.sens] || '';
  }
  function ouvrirCourbe(sid,ei){
    const cw = semaine(), exo = vu(sid,ei,cw), h = historique(sid,ei);
    const f = Regle.fourchette(exo.pres);
    const voile = document.createElement('div');
    voile.className = 'plus-voile';
    let lignes = h.slice().reverse().map(x=>{
      const txt = seriesAff(x.series);
      const top = x.v.etat==='monter' ? ' <span class="pl-t pl-up">haut partout</span>' : '';
      return `<div class="plus-ligne"><span class="pl-w">S${x.w}</span><span class="pl-s">${txt}${top}</span>${libelle(x.t)}</div>`;
    }).join('');
    if(!h.length) lignes = `<div class="plus-vide">Pas encore de série notée sur cet exercice.</div>`;
    voile.innerHTML = `<div class="plus-feuille" role="dialog" aria-modal="true" aria-label="Courbe : ${esc(exo.nom)}">
      <div class="plus-tete"><div><div class="plus-sur">Courbe${f?` · ${f.bas} à ${f.haut} reps`:''}</div><div class="plus-titre">${esc(exo.nom)}</div></div>
      <button class="plus-fermer" type="button" aria-label="Fermer la courbe">×</button></div>
      ${graphe(h)}${lignes}
      <button class="plus-bas" type="button">Fermer</button></div>`;
    // Fermer : la croix, le bouton du bas (à portée du pouce), un toucher sur le fond, Échap,
    // ou glisser la feuille vers le bas depuis son en-tête. Le fond ne défile pas pendant ce temps.
    // Le focus revient au bouton Courbe, pas au champ en cours (sur iPhone, rendre le focus à un champ rouvre le clavier).
    const retour = document.getElementById(`courbe-${sid}-e${ei}`) || document.activeElement, corps = document.body.style.overflow;
    const fermer = ()=>{
      if(!voile.isConnected) return;
      voile.remove(); document.removeEventListener('keydown', echap);
      document.body.style.overflow = corps;
      try{ if(retour && retour.focus) retour.focus({preventScroll:true}); }catch(e){}
    };
    const echap = e=>{ if(e.key==='Escape') fermer(); };
    voile.addEventListener('click', e=>{ if(e.target===voile) fermer(); });
    voile.querySelector('.plus-fermer').addEventListener('click', fermer);
    voile.querySelector('.plus-bas').addEventListener('click', fermer);
    document.addEventListener('keydown', echap);
    const feuille = voile.querySelector('.plus-feuille'), tete = voile.querySelector('.plus-tete');
    let y0 = null, dy = 0;
    tete.addEventListener('touchstart', e=>{ if(e.target.closest('.plus-fermer')) return; y0 = e.touches[0].clientY; dy = 0; feuille.style.transition = 'none'; }, {passive:true});
    tete.addEventListener('touchmove', e=>{ if(y0===null) return; dy = Math.max(0, e.touches[0].clientY - y0); feuille.style.transform = dy ? `translateY(${dy}px)` : ''; }, {passive:true});
    tete.addEventListener('touchend', ()=>{ if(y0===null) return; y0 = null; if(dy>90) fermer(); else { feuille.style.transition = 'transform .15s'; feuille.style.transform = ''; } });
    document.body.style.overflow = 'hidden';
    document.body.appendChild(voile);
    try{ voile.querySelector('.plus-fermer').focus({preventScroll:true}); }catch(e){}
  }
  function boutonsCourbe(){
    SESSIONS.forEach(sid=>PROGRAMME[sid].exos.forEach((_,ei)=>{
      // L'élément de la prescription n'a pas d'id dans les applis les plus anciennes : on le cherche dans la carte de l'exo.
      const ref = document.getElementById(`ref-${sid}-e${ei}`), carte = ref && ref.closest('.exo-card');
      const pres = document.getElementById(`pres-${sid}-e${ei}`) || (carte && carte.querySelector('.exo-prescription'));
      if(!pres || !pres.parentElement || document.getElementById(`courbe-${sid}-e${ei}`)) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'plus-chip'; b.id = `courbe-${sid}-e${ei}`; b.textContent = 'Courbe';
      b.setAttribute('aria-haspopup', 'dialog');
      b.addEventListener('click', ()=>ouvrirCourbe(sid,ei));
      pres.parentElement.appendChild(b);
    }));
  }

  boutonsCourbe();
  majTous();
  window.SuiviPlus.appli = {majTous, ouvrirCourbe, historique};
}

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', ()=>setTimeout(demarrerAppli,0));
else setTimeout(demarrerAppli,0);
})();
