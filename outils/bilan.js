#!/usr/bin/env node
/*
  © 2026 Alexandre Joly. Tous droits réservés.

  OUTIL DE BILAN · pour les conversations Claude. Il lit l'export .xlsx de la Sheet
  « SUIVI FINAL ! », relit le programme dans le code de l'appli du client, et sort un
  rapport complet et déjà interprété avec la méthode d'Alexandre : la règle exo par exo,
  les repos réels, la récupération, le poids, le volume par muscle, le point des 4-6
  semaines, les notes en entier. Même moteur que l'espace coach (commun/analyse.js).

    node outils/bilan.js <export.xlsx>                  tous les clients actifs, en bref
    node outils/bilan.js <export.xlsx> franz            le bilan de Franz (semaine choisie seule)
    node outils/bilan.js <export.xlsx> franz --semaine 6
    options : --date AAAA-MM-JJ (faire comme si on était ce jour-là)

  L'export : connecteur Google Drive, download_file_content sur l'id de la Sheet avec
  exportMimeType application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.
  Rien n'est écrit nulle part : le rapport sort à l'écran.
*/
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const A = require('../commun/analyse.js');
const {Regle: R} = require('../commun/plus.js');
const {J, jour, hm, jj, duree} = A;
const fr = R.fr;

/* ============================== LE FICHIER .XLSX ============================== */
function lireXlsx(buf){
  let e=buf.length-22; while(e>=0 && buf.readUInt32LE(e)!==0x06054b50) e--;
  if(e<0) throw new Error("Ce fichier n'est pas un export .xlsx.");
  const n=buf.readUInt16LE(e+10); let p=buf.readUInt32LE(e+16); const zip={};
  for(let i=0;i<n && buf.readUInt32LE(p)===0x02014b50;i++){
    const meth=buf.readUInt16LE(p+10), taille=buf.readUInt32LE(p+20), ln=buf.readUInt16LE(p+28), lx=buf.readUInt16LE(p+30), lc=buf.readUInt16LE(p+32), loc=buf.readUInt32LE(p+42);
    zip[buf.toString('utf8',p+46,p+46+ln)]={meth,taille,loc}; p+=46+ln+lx+lc;
  }
  const fichier=nom=>{ const f=zip[nom]; if(!f) return null; const d=f.loc+30+buf.readUInt16LE(f.loc+26)+buf.readUInt16LE(f.loc+28); const brut=buf.subarray(d,d+f.taille); return (f.meth===0?brut:zlib.inflateRawSync(brut)).toString('utf8'); };
  const ent=s=>s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi,(m,x)=>({lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"})[x.toLowerCase()] ?? (/^#x/i.test(x)?String.fromCodePoint(parseInt(x.slice(2),16)):String.fromCodePoint(+x.slice(1))));
  const attrs=s=>{ const o={}; for(const m of s.matchAll(/([\w:]+)="([^"]*)"/g)) o[m[1]]=ent(m[2]); return o; };
  const textes=s=>[...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x=>ent(x[1])).join('');
  const ss=[]; const tss=fichier('xl/sharedStrings.xml');
  if(tss) for(const m of tss.matchAll(/<si>([\s\S]*?)<\/si>/g)) ss.push(textes(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g,'')));
  const cible={}; for(const m of (fichier('xl/_rels/workbook.xml.rels')||'').matchAll(/<Relationship\s([^>]*)\/?>/g)){ const a=attrs(m[1]); cible[a.Id]=a.Target; }
  const col=ref=>{ let k=0; for(const ch of ref.replace(/\d+/g,'')) k=k*26+ch.charCodeAt(0)-64; return k-1; };
  const onglets={};
  for(const m of (fichier('xl/workbook.xml')||'').matchAll(/<sheet\s([^>]*)\/?>/g)){
    const a=attrs(m[1]), t=cible[a['r:id']]; if(!t) continue;
    const doc=fichier(t.startsWith('/')?t.slice(1):'xl/'+t.replace(/^\.\//,'')); if(!doc) continue;
    const lignes=[];
    for(const r of doc.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
      const l=[];
      for(const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const ca=attrs(c[1]), inner=c[2]||'', v=/<v>([\s\S]*?)<\/v>/.exec(inner);
        let val='';
        if(ca.t==='s' && v) val=ss[+v[1]]||'';
        else if(ca.t==='inlineStr') val=textes(inner);
        else if(v) val=ent(v[1]);
        l[col(ca.r)]=val;
      }
      for(let i=0;i<l.length;i++) if(l[i]===undefined) l[i]='';
      if(l.some(x=>x!=='')) lignes.push(l);
    }
    onglets[a.name]=lignes;
  }
  return onglets;
}

/* ============================== MISE EN FORME ============================== */
const kg=raw=>{ const n=R.nombre(raw); return n===null ? (String(raw||'').trim()||'?') : fr(n); };
const nbAff=x=>{ const n=R.nombre(x); return n===null ? String(x||'').trim() : fr(n); };
function series(se, avecRir){
  const ch=[...new Set(se.map(s=>R.charge(s.kg)).filter(Boolean))];
  const reps=se.map(s=>nbAff(s.reps)||'non noté');
  let t = ch.length===1 ? `${kg(ch[0])}${R.nombre(ch[0])!==null?' kg':''} · ${reps.join(' · ')}` : se.map((s,i)=>`${kg(s.kg)} × ${reps[i]}`).join(' · ');
  const rir=se.map(s=>nbAff(s.rir)).filter(Boolean);
  if(avecRir && rir.length) t+=` (RIR ${rir.join(' · ')})`;
  return t;
}
const fourch=e=>{
  const f=e.v.f; if(!f) return 'fourchette inconnue';
  const n=f.series||(e.def&&e.def.requis)||0, req=e.def&&e.def.requis;
  return `${n?n+' × ':''}${f.bas}-${f.haut}${req&&n&&req<n?` (${req} obligatoire${req>1?'s':''})`:''}`;
};
const SENS={'charge+':'charge en hausse','charge-':'charge en baisse','reps+':'reps en hausse','reps-':'reps en baisse','=':'identique','autre':'charge différente'};
// « monté de 10 kg sur 2 séries sur 3 » quand la charge a monté sur une partie des séries seulement
function montee(e){
  const p=e.prec && e.prec.e.v, v=e.v; if(!p || p.chargeNum===null || !v.plusieursCharges) return '';
  const plus=v.faites.map(s=>R.nombre(s.kg)).filter(k=>k!==null && k>p.chargeNum);
  return plus.length ? ` (monté de ${fr(Math.max(...plus)-p.chargeNum)} kg sur ${plus.length} série${plus.length>1?'s':''} sur ${v.faites.length})` : '';
}
// « série 2 notée après coup (mer. 12/03) », « séries 1, 2 notées avant la séance (lun. 10/03) »
function autreJourTexte(l){
  const out=[];
  for(const avant of [true,false]){
    const x=l.filter(y=>!!y.avant===avant); if(!x.length) continue;
    const pl=x.length>1, jours=[...new Set(x.map(y=>jour(y.t)))].join(', ');
    out.push(`série${pl?'s':''} ${x.map(y=>y.serie).join(', ')} notée${pl?'s':''} ${avant?'avant la séance':'après coup'} (${jours})`);
  }
  return out.join(', ');
}
function lectureRegle(e){
  const v=e.v, f=v.f, out=[];
  if(v.etat==='vide') return 'aucune répétition notée';
  if(e.doute) out.push('**saisie douteuse : ni comparée, ni prise comme référence**');
  if(e.exception) out.push('**exception décidée par Alexandre** : la règle de charge ne se juge pas sur cet exo (texte et repos en partie 1)');
  else if(!f) out.push('fourchette inconnue : règle non appliquée');
  else if(v.etat==='monter') out.push(`haut de la fourchette sur ${v.decide?`les ${v.decide} séries qui comptent`:'toutes les séries'} : monter au prochain passage${v.chargeNum===0?' (ajouter du lest)':''}${e.noteMateriel?' (fait sur un autre matériel cette fois-ci : à confirmer)':''}`);
  else if(v.etat==='unifier') out.push(`plusieurs charges : une seule au prochain passage, ${v.conseil!==null?fr(v.conseil)+' kg':v.charge}${v.conseil!==null&&v.chargeNum!==null&&v.conseil!==v.chargeNum?' (la plus légère : le choix d\'Alexandre pour ce client)':''}`);
  else {
    const manque=v.faites.length<v.requis ? `, ${v.faites.length} série${v.faites.length>1?'s':''} sur ${v.requis}` : '';
    out.push(`garder ${v.chargeNum!==null?fr(v.chargeNum)+' kg':'la charge'}${v.sousBas?`, une série sous ${f.bas}`:''}${manque}`);
  }
  if(v.typo) out.push('une charge ressemble à une faute de frappe, lue comme les autres');
  const tr=e.tr;
  if(tr){
    if(tr.regle==='tot') out.push(`**monté sans avoir le haut partout la fois d'avant**${montee(e)}${tr.incertain?' (une série non notée la fois d\'avant : peut-être faite, à vérifier)':''}`);
    if(tr.regle==='pasMonte') out.push('**pouvait monter : le haut partout la fois d\'avant, charge inchangée**');
    if(tr.changement==='depuis') out.push('**nouvelle machine ou nouvelle version depuis la fois d\'avant (depuis dans l\'appli) : la comparaison ne vaut pas, les références repartent de là**');
    else if(tr.changement==='noteAvant') out.push('**la fois d\'avant, sa note parlait d\'un changement sur cet exo (autre matériel, technique, réglage) : la comparaison ne vaut pas**');
    else if(tr.changement==='noteAilleurs') out.push(`**une note d'une autre séance dit que la machine de cet exo a changé (${tr.durable&&tr.durable.t?jour(tr.durable.t):''}) : la comparaison ne vaut pas, les références repartent de là**`);
    else if(tr.bloc) out.push('nouveau bloc depuis la fois d\'avant : comparaison indicative');
    if(tr.ailleurs) out.push('fois d\'avant prise dans une autre séance : indicatif, la règle se juge dans la même séance (comme le guide de l\'appli)');
    if(tr.calage) out.push('la fois d\'avant était la semaine de calage du programme : la montée n\'est pas une faute de règle');
    if(SENS[tr.sens] && tr.regle!=='tot' && !tr.changement) out.push(e.exception && tr.sens==='charge-' ? 'charge plus légère, ce que permet l\'exception' : SENS[tr.sens]+(tr.sens==='charge+'?montee(e):''));
  } else if(!e.prec && !e.doute) out.push('première fois');
  if(e.autreJour && e.autreJour.length){
    const av=e.autreJour.filter(x=>x.avant), ap=e.autreJour.filter(x=>!x.avant);
    if(av.length) out.push(`**${autreJourTexte(av)} : sans doute la valeur d'une autre séance (mauvais onglet)**`);
    if(ap.length) out.push(`**${autreJourTexte(ap)} : rattrapage de mémoire, valeur à confirmer**`);
  }
  if(e.noteMateriel) out.push('**sa note dit que cet exo a été fait sur un autre matériel ou ailleurs cette fois-ci : la comparaison ne vaut pas**');
  else if(e.noteChangement) out.push('**sa note parle d\'un changement sur cet exo (technique, prise, réglage) : comparaison à prendre avec prudence**');
  else if(e.noteParle) out.push('sa note de la séance en parle');
  return out.join(' · ');
}
function lectureRepos(r){
  if(!r) return '';
  if(r.classe==='groupe') return r.tardif ? 'séries notées d\'un coup ou en retard : non mesurable' : 'séries notées d\'un coup : non mesurable';
  if(r.med===null) return r.prescrit ? `non mesuré (prévu ${duree(r.prescrit)})` : 'non mesuré';
  return `≈ ${duree(r.med)}${r.prescrit?` (prévu ${duree(r.prescrit)})`:''}${r.classe==='court'?' **écourté**':r.classe==='long'?' long':''}`;
}
const cellule=t=>String(t).replace(/\|/g,'/').replace(/\n+/g,' ');
const cite=t=>String(t).trim().split(/\n/).map((l,i)=>(i?'> ':'> ')+l).join('\n');

/* ============================== CHOIX DE LA SEMAINE ============================== */
function choisirSemaine(c, maint, force){
  const wApp=A.semaineApp(c, maint);
  if(force) return {W:force, wApp, pourquoi:'demandée'};
  const bc=A.dernierBilan(c,true);
  if(bc && bc.t1 && maint-bc.t1<8*J && wApp!==null && bc.w>=wApp-1) return {W:bc.w, wApp, pourquoi:`dernier bilan complet, rempli ${jour(bc.t1)}`};
  const lundi=A.debutSemaine(new Date(maint));
  const enCours=c.seances.some(s=>s.w===wApp && s.jour && s.jour>=lundi);
  let W=enCours ? wApp-1 : wApp;
  if(!c.seances.some(s=>s.w===W)) W=wApp;
  return {W, wApp, pourquoi: W===wApp ? 'dernière semaine notée' : 'dernière semaine terminée'};
}

/* ============================== LE RAPPORT D'UN CLIENT ============================== */
function rapport(c, maint, force, meta){
  const L=[]; const p=(...x)=>L.push(...x);
  const {W, wApp, pourquoi}=choisirSemaine(c, maint, force);
  const prog=c.prog, sig=A.signaux(c, maint);
  const ses=c.seances.filter(s=>s.w===W).sort((a,b)=>(a.jour||0)-(b.jour||0));
  const vraies=ses.filter(s=>!s.doute);
  const b=c.bilans[W], rc=A.recup(c,W), po=A.poids(c,W);
  const t=A.tendance(c,W,4), br=A.branche(t,rc), po2=null;
  const exosTous=vraies.flatMap(s=>[...s.exos.values()].map(e=>({s,e})));
  const exosW=exosTous.filter(x=>!x.e.exception);   // une exception d'Alexandre ne compte dans aucun groupe de la règle
  const vaut=x=>x.e.tr && !x.e.tr.changement && !x.e.tr.bloc && !x.e.tr.ailleurs;   // une comparaison qui vaut

  p(`# Bilan de ${c.nom} · semaine ${W}`, '');
  p(`- Export lu : ${meta.fichier}${meta.date?` · données jusqu'au ${jour(meta.date)} ${hm(meta.date)}`:''}`);
  p(`- Dernière saisie du client : ${c.derniere?`${jour(c.derniere)} ${hm(c.derniere)}`:'aucune'} · semaine en cours dans son appli : S${wApp}`);
  p(`- Semaine choisie : S${W} (${pourquoi}). Une autre : \`--semaine N\`.`);
  if(prog && prog.verrou) p(`- ⚠️ Son appli est verrouillée (accès terminé).`);
  if(!prog) p(`- ⚠️ Programme de l'appli introuvable : fourchettes et repos inconnus, la règle n'est pas appliquée.`);
  p(`- Ce rapport ne fait que lire : les chiffres viennent de la Sheet, les lectures sont calculées avec la règle d'Alexandre (commun/plus.js). Ce qui manque est écrit « non noté ».`, '');

  /* ---------- 1. L'essentiel ---------- */
  p('## 1. L\'essentiel', '');
  const prevues=c.conf.seancesSemaine;
  p(`- **Séances S${W}** : ${vraies.length}${prevues?` sur ${prevues} prévues`:''}${c.conf.rotation?' (séances à la suite, sans jour fixe)':''} · ${vraies.map(s=>`${s.label} ${s.jour?jour(s.jour):''}`).join(', ')||'aucune'}`);
  const dout=ses.filter(s=>s.doute);
  if(dout.length) p(`- ⚠️ Saisie douteuse : ${dout.map(s=>`${s.label} (${s.exos.size} exo, ${s.jour?jour(s.jour):''}, le même jour qu'une autre séance : mauvais onglet ou mauvaise semaine ? Ni comparée, ni prise comme référence)`).join(' ; ')}`);
  const nomE=x=>`${x.s.label} · ${x.e.nom}`;
  const grp=(titre, liste, detail)=>{ if(liste.length) p(`- **${titre}** (${liste.length}) : ${liste.map(x=>nomE(x)+(detail?` ${detail(x)}`:'')).join(' ; ')}`); };
  grp('Montés sans avoir le haut partout la fois d\'avant', exosW.filter(x=>x.e.tr&&x.e.tr.regle==='tot'), x=>`(${series(x.e.prec.e.series)} → ${series(x.e.series)})`);
  grp('Pouvaient monter et sont restés', exosW.filter(x=>x.e.tr&&x.e.tr.regle==='pasMonte'), x=>`(${series(x.e.series)})`);
  grp('Plusieurs charges dans la même séance', exosW.filter(x=>x.e.v.etat==='unifier'), x=>`(${series(x.e.series)}${x.e.v.conseil!==null?` → une seule : ${fr(x.e.v.conseil)} kg`:''})`);
  grp('Charge en baisse', exosW.filter(x=>vaut(x)&&x.e.tr.sens==='charge-'), x=>`(${series(x.e.prec.e.series)} → ${series(x.e.series)})`);
  grp('Nouvelle machine ou nouvelle version, d\'après l\'appli (références repartent de là, pas une baisse)', exosW.filter(x=>x.e.tr&&x.e.tr.changement==='depuis'), x=>`(${series(x.e.series)})`);
  grp('Changement dit dans une note, cette fois-ci ou la fois d\'avant (autre matériel, technique, réglage : la comparaison ne vaut pas)', exosW.filter(x=>!(x.e.tr&&x.e.tr.changement==='depuis') && (x.e.noteChangement || (x.e.tr&&(x.e.tr.changement==='noteAvant'||x.e.tr.changement==='noteAilleurs')))), x=>`(${series(x.e.series)}${x.e.noteMateriel?', autre matériel':''})`);
  grp('Prêts à monter au prochain passage', exosW.filter(x=>x.e.v.etat==='monter' && !x.e.noteMateriel), x=>`(${series(x.e.series)})`);
  // Exceptions : le texte une fois par exo, puis chaque séance avec son repos (souvent la piste de progression choisie).
  const exc=exosTous.filter(x=>x.e.exception);
  if(exc.length){
    p(`- **Exceptions décidées par Alexandre** (ne pas « corriger » la charge) :`);
    const parExo=new Map(); exc.forEach(x=>{ const k=A.norm(x.e.nom); (parExo.get(k)||parExo.set(k,[]).get(k)).push(x); });
    for(const xs of parExo.values()){
      p(`  - ${xs[0].e.nom} : « ${xs[0].e.exception} »`);
      for(const x of xs){
        const r=x.e.repos, rp=x.e.prec && x.e.prec.e.repos;
        p(`    - ${x.s.label} : ${series(x.e.series)}${x.e.prec?` (la fois d'avant, S${x.e.prec.w} : ${series(x.e.prec.e.series)})`:''} · repos ${lectureRepos(r)||'non mesuré'}${rp&&rp.med!==null?` (la fois d'avant : ≈ ${duree(rp.med)})`:''}${x.e.noteParle?' · sa note en parle (partie 3)':''}`);
      }
    }
  }
  const autres=exosTous.filter(x=>x.e.autreJour && x.e.autreJour.length);
  if(autres.length) p(`- ⚠️ Séries notées un autre jour que leur séance : ${autres.map(x=>`${nomE(x)} (${autreJourTexte(x.e.autreJour)})`).join(' ; ')}. Notée avant : sans doute une autre séance (mauvais onglet). Notée après coup : rattrapage de mémoire, à confirmer.`);
  const stag=[...c.histo.values()].filter(H=>H.stagne>=3 && H.der && H.der.w<=W && H.der.w>=W-1 && !H.der.e.exception);
  if(stag.length) p(`- **Stagnent depuis 3 séances ou plus** (${stag.length}) : ${stag.map(H=>`${A.labelSeance(prog,H.sid,H.seance)} · ${H.nom} (${H.stagne} séances, ${series(H.der.e.series)})`).join(' ; ')}`);
  const yoyo=[...c.histo.values()].filter(H=>H.yoyo && H.der && H.der.w>=W-1);
  if(yoyo.length) p(`- **Perfs en yo-yo** (${yoyo.length}) : ${yoyo.map(H=>`${A.labelSeance(prog,H.sid,H.seance)} · ${H.nom}`).join(' ; ')}`);
  const court=exosTous.filter(x=>x.e.repos&&x.e.repos.classe==='court'), long=exosTous.filter(x=>x.e.repos&&x.e.repos.classe==='long'), groupe=exosTous.filter(x=>x.e.repos&&x.e.repos.classe==='groupe');
  const mesures=exosTous.filter(x=>x.e.repos&&x.e.repos.med!==null&&x.e.repos.prescrit), ok=mesures.filter(x=>x.e.repos.classe==='ok');
  const ratioLong=long.length ? A.mediane(long.map(x=>x.e.repos.med/x.e.repos.prescrit)) : null;
  p(`- **Repos réels** (${mesures.length} exos mesurés sur ${exosTous.length}) : ${court.length?`**écourtés sur ${court.map(x=>`${x.e.nom} (≈ ${duree(x.e.repos.med)} pour ${duree(x.e.repos.prescrit)})`).join(', ')}**`:'aucun écourté'} · dans le prévu sur ${ok.length} · au-dessus sur ${long.length}${ratioLong?` (en médiane ${fr(Math.round(ratioLong*10)/10)} fois le prévu : la séance s'allonge, la progression n'en souffre pas)`:''}${groupe.length?` · non mesurables sur ${groupe.length} (séries notées d'un coup ou en retard)`:''}. Détail exo par exo en partie 3.`);
  const courtEtChute=court.filter(x=>{ const r=x.e.v.faites.map(s=>s.reps); return r.length>=2 && r[0]-r[r.length-1]>=3; });
  if(courtEtChute.length) p(`  - Repos écourté ET reps qui chutent d'au moins 3 de la 1re à la dernière série : ${courtEtChute.map(x=>`${x.e.nom} (${series(x.e.series)})`).join(' ; ')}. Le repos est une cause probable avant la charge.`);
  if(rc && rc.lecture) p(`- **Récupération (bilan S${W})** : sommeil ${rc.sommeil??'non noté'} · énergie ${rc.energie??'non noté'} · fatigue ${rc.fatigue??'non noté'} · nutrition ${rc.nutrition??'non noté'} → **${rc.lecture}** (repère de l'outil : bonne si sommeil ≥ 7, énergie ≥ 7, fatigue ≤ 5 ; mauvaise si sommeil ≤ 5, énergie ≤ 5 ou fatigue ≥ 7)`);
  else if(c.conf.bilan) p(`- **Récupération** : pas de bilan rempli pour S${W}.`);
  if(po){
    const lignePoids=po.pts.slice(-6).map(x=>`S${x.w} ${fr(x.v)}`).join(' · ');
    const apres=c.bilans[W+1]&&c.bilans[W+1].champs.poids&&c.bilans[W+1].champs.poids.val!==null ? ` (S${W+1} en cours : ${fr(c.bilans[W+1].champs.poids.val)})` : '';
    const g=prog&&prog.gain;
    let cible='';
    if(g && po.kgParSem!==null) cible=` · cible de son appli : +${fr(g.min)} à +${fr(g.max)} kg/sem → **${po.kgParSem<g.min?'en dessous':po.kgParSem>g.max?'au-dessus':'dans la cible'}**`;
    p(`- **Poids de la semaine** : ${lignePoids}${apres}${po.parSem!==null?` → ${po.parSem>=0?'+':''}${fr(Math.round(po.parSem*100)/100)} % par semaine depuis S${po.base.w} (${po.kgParSem>=0?'+':''}${fr(Math.round(po.kgParSem*100)/100)} kg/sem)`:''}${cible}`);
  }
  const taille=c.mens.filter(m=>/taille/i.test(m.zone)).sort((a,b)=>a.w-b.w);
  if(taille.length) p(`- **Tour de taille** : ${taille.slice(-5).map(m=>`S${m.w} ${fr(m.v)} cm`).join(' · ')}`);
  // Les autres mensurations (onglet Corps) : les 3 dernières prises de chaque zone, et l'écart depuis la première.
  const zones=new Map(); c.mens.filter(m=>!/taille/i.test(m.zone) && m.w<=W+1).forEach(m=>{ const k=m.zone; (zones.get(k)||zones.set(k,new Map()).get(k)).set(m.w, m.v); });
  if(zones.size) p(`- **Mensurations** : ${[...zones].map(([z,ws])=>{ const l=[...ws].sort((a,b)=>a[0]-b[0]); const d=l.length>1?l[l.length-1][1]-l[0][1]:null;
    return `${z} ${l.slice(-3).map(([w,v])=>`S${w} ${fr(v)}`).join(' · ')}${d!==null&&l.length>3?` (${d>=0?'+':''}${fr(Math.round(d*10)/10)} cm depuis S${l[0][0]})`:''}`; }).join(' ; ')} (cm)`);
  if(t.n || t.debutBloc>1){
    const bloc=t.debutBloc>1 ? `bloc en cours depuis S${t.debutBloc} (nouveau programme ou technique revue, noté dans l'appli), ${t.semainesBloc} semaine${t.semainesBloc>1?'s':''}` : `programme en cours depuis S1, ${t.semainesBloc} semaine${t.semainesBloc>1?'s':''}`;
    const sansBilan=!c.conf.bilan && !Object.keys(c.bilans).length;
    const branche = sansBilan && t.lecture==='stagne' ? 'Ça stagne : pas de bilan dans son appli, la récupération se lit dans ses notes avant de toucher au volume.' : br;
    p(`- **Le point des 4-6 semaines** : ${bloc}. Sur S${t.fenetre[0]} → S${t.fenetre[1]}, ${t.n} exos faits au moins deux fois : ${t.monte.length} en hausse, ${t.stagne.length} stables, ${t.baisse.length} en baisse.${t.semainesBloc<4?` Trop tôt pour l'arbre de décision : il se lit en S${t.debutBloc+3} à S${t.debutBloc+5}.`:(branche?` Arbre de décision : ${branche}`:'')}`);
  }
  if(sig.douleurs.length) p(`- ⚠️ **À vérifier (mots de douleur ou de gêne, 14 derniers jours)** : ${sig.douleurs.map(d=>`« ${d.x} » (${d.ou})`).join(' ; ')}`);
  const sansReps=exosW.filter(x=>x.e.series.some(s=>!String(s.reps||'').trim()));
  if(sansReps.length) p(`- Séries sans répétitions notées : ${sansReps.map(x=>nomE(x)).join(' ; ')} (la règle ne peut pas les compter)`);
  p('');

  /* ---------- 2. Le bilan du client ---------- */
  p(`## 2. Son bilan de la semaine ${W}`, '');
  if(!b) p(c.conf.bilan ? `Pas de bilan rempli pour S${W}.` : `Pas de bilan dans son appli${c.conf.bilan===false?' (normal pour ce client)':''}.`);
  else {
    p(`Rempli ${b.t0?`${jour(b.t0)} ${hm(b.t0)}`:''}${b.t1&&b.t0&&b.t1-b.t0>3600e3?` → ${jour(b.t1)} ${hm(b.t1)}`:''}${A.complet(b)?'':' (partiel : pas de note sur 10 ni de ressenti)'}.`, '');
    const nums=Object.entries(b.champs).filter(([k,x])=>x.val!==null && !x.texte);
    if(nums.length) p(nums.map(([k,x])=>`- ${x.label||k} : ${fr(x.val)}`).join('\n'));
    for(const [k,x] of Object.entries(b.champs)) if(x.texte) p('', `**${x.label||k}**`, cite(x.texte));
  }
  p('');

  /* ---------- 3. Les séances, exo par exo ---------- */
  p(`## 3. Les séances de la semaine ${W}, exo par exo`, '');
  if(!ses.length) p('Aucune séance notée.', '');
  for(const s of ses){
    const d0=s.debut||s.t0, d1=s.fin||s.t1;
    p(`### ${s.label}${s.doute?' (saisie douteuse)':''} · ${d0?`${jour(d0)} ${hm(d0)}`:''}${d1&&d1-d0>60000?` → ${hm(d1)}`:''}${s.duree>=600?` (${Math.round(s.duree/60)} min entre la 1re et la dernière série notée)`:''}${s.aPart?` · ${s.aPart} série${s.aPart>1?'s':''} notée${s.aPart>1?'s':''} à un autre moment`:''}`, '');
    p('| Exo | Prévu | Fait (charge · reps, RIR) | La fois d\'avant | Lecture de la règle | Repos réel |', '|---|---|---|---|---|---|');
    const exos=[...s.exos.values()].sort((a,b)=>A.rangExo(prog,s.sid,a.nom)-A.rangExo(prog,s.sid,b.nom)||(a.t0||0)-(b.t0||0));
    for(const e of exos){
      const av=e.prec ? `S${e.prec.w}${e.precAilleurs?` (${e.prec.s.label})`:''} : ${series(e.prec.e.series)}` : '';
      p(`| ${cellule(e.nom)} | ${fourch(e)} | ${cellule(series(e.series,true))} | ${cellule(av)} | ${cellule(lectureRegle(e))} | ${lectureRepos(e.repos)} |`);
    }
    p('');
    if(s.note) p(`Sa note (${s.note.t?`${jour(s.note.t)} ${hm(s.note.t)}`:'non datée'}) :`, cite(s.note.texte), '');
  }
  for(const n of c.notesSeules.filter(n=>n.w===W)) p(`Note sans séance notée · ${A.labelSeance(prog,n.sid,n.seance)} (${n.t?jour(n.t):''}) :`, cite(n.texte), '');

  /* ---------- 4. Exo par exo sur le bloc ---------- */
  const dB=A.debutBloc(prog,W), w0=Math.max(dB, W-5);
  p(`## 4. Chaque exo depuis S${w0}${dB>1&&w0===dB?' (début du bloc)':''}`, '');
  const histo=[...c.histo.values()].filter(H=>H.occ.some(o=>o.w>=w0 && o.w<=W+1)).sort((a,b)=>(a.sid>b.sid?1:a.sid<b.sid?-1:0)||A.rangExo(prog,a.sid,a.nom)-A.rangExo(prog,b.sid,b.nom));
  let sidCourant=null;
  for(const H of histo){
    if(H.sid!==sidCourant){ sidCourant=H.sid; p(`**${A.labelSeance(prog,H.sid,H.seance)}**`); }
    const occ=H.occ.filter(o=>o.w>=w0 && o.w<=W+1 && !o.s.doute);
    if(!occ.length) continue;
    const d=occ[occ.length-1].e, f=d.v.f;
    const etat = d.exception ? '' : d.v.etat==='monter' ? `prêt à monter${d.noteMateriel?' (fait sur un autre matériel : à confirmer)':''}` : (d.v.etat==='unifier' ? 'plusieurs charges' : (H.stagne>=3 ? `stagne depuis ${H.stagne} séances` : ''));
    // Une nouvelle machine (depuis) ou un changement dit dans une note coupe la suite : ce qui est avant ne se compare pas.
    const morceau=o=>{
      const t=o.e.tr, marque = t&&t.changement==='depuis' ? '**nouvelle machine ou version →** ' : '';
      const note = o.e.noteMateriel ? ' (note : autre matériel)' : (o.e.noteChangement ? ' (note : changement)' : '');
      return `${marque}S${o.w} ${series(o.e.series)}${note}${o.e.exception?' (exception)':''}`;
    };
    p(`- ${H.nom}${f?` (${f.bas}-${f.haut})`:''} : ${occ.map(morceau).join(' → ')}${etat?` · **${etat}**`:''}${H.yoyo?' · yo-yo':''}`);
  }
  p('');

  /* ---------- 5. Volume par muscle ---------- */
  const vol=A.volume(c,W);
  if(vol.length){
    const prec=[W-1,W-2,W-3].map(w=>new Map(A.volume(c,w)));
    p(`## 5. Séries faites par muscle, semaine ${W}`, '');
    p('| Muscle | S'+W+' | Moyenne des 3 semaines d\'avant |', '|---|---|---|');
    for(const [m,n] of vol){ const autres=prec.map(x=>x.get(m)||0); const moy=autres.reduce((a,b)=>a+b,0)/3; p(`| ${m} | ${fr(n)} | ${fr(Math.round(moy*10)/10)} |`); }
    p('', 'Compté : séries avec au moins une répétition notée ; premier muscle de la cible écrite par Alexandre = 1, second muscle cité = 0,5 ; montées en charge non comptées. Repère de la méthode : 10 à 20 séries par muscle et par semaine, plancher 12 pour un muscle prioritaire.', '');
  }

  /* ---------- 6. Les notes ---------- */
  const notes=c.notes.filter(n=>n.t && maint-n.t<14*J && n.t<=maint).sort((a,b)=>a.t-b.t);
  p('## 6. Toutes ses notes des 14 derniers jours (texte intégral)', '');
  if(!notes.length) p('Aucune note.');
  for(const n of notes) p(`- ${jour(n.t)} ${hm(n.t)} · ${A.labelSeance(prog,n.sid,n.seance)} · semaine ${n.w} :`, cite(n.texte).replace(/^/gm,'  '));
  p('');

  /* ---------- 7. La semaine en cours ---------- */
  if(wApp>W){
    const sc=c.seances.filter(s=>s.w===wApp && !s.doute).sort((a,b)=>(a.jour||0)-(b.jour||0));
    p(`## 7. Semaine ${wApp}, en cours`, '');
    for(const s of sc){
      p(`- **${s.label}** ${s.jour?jour(s.jour):''} : ${[...s.exos.values()].map(e=>`${e.nom} ${series(e.series)}${e.v.etat==='monter'?' (haut partout)':''}${e.tr&&e.tr.regle==='tot'?' (monté trop tôt)':''}${e.tr&&e.tr.regle==='pasMonte'?' (pouvait monter)':''}${e.noteChangement?' (sa note parle d\'un changement)':''}`).join(' ; ')}`);
    }
    if(c.bilans[wApp]) p(`- Bilan S${wApp} commencé : ${Object.values(c.bilans[wApp].champs).filter(x=>x.val!==null).map(x=>`${x.label} ${fr(x.val)}`).join(' · ')}`);
    p('');
  }

  /* ---------- 8. Comment lire ---------- */
  p('## 8. Comment interpréter (à appliquer sans qu\'Alexandre ait à le redire)', '');
  p('**La méthode d\'Alexandre (skill `methode-alex`) décide. En cas de désaccord avec Hersovyac, elle gagne, ou on pose la question à Alexandre.**', '');
  p('- La charge ne monte que quand le haut de la fourchette est atteint sur toutes les séries, avec une seule charge. Jamais sur le RIR, le ressenti ou le numéro de semaine. La semaine 1 d\'un programme sert à caler les charges.');
  p('- Une série sous le bas de la fourchette : pas de règle écrite, on garde la charge ; c\'est à Alexandre de trancher.');
  p('- Une charge qui baisse alors qu\'une note parle de machine, de salle ou de technique : ce n\'est pas une régression. L\'outil repère ces notes (« la comparaison ne vaut pas ») mais peut en manquer une : lire les notes en entier avant de conclure, et distinguer la semaine de l\'appli (colonne Semaine), la date réelle (MAJ) et une date écrite dans la note.');
  p('- La règle se juge dans la même séance, comme le guide de l\'appli : une comparaison avec une autre séance est indicative. Chez un client qui change de club, chaque club a ses machines et ses charges : jamais de comparaison d\'un club à l\'autre.');
  p('- Une saisie douteuse (un seul exo, le même jour qu\'une autre séance) n\'est ni comparée ni prise comme référence. Une série notée avant sa séance vient sans doute d\'une autre séance ; notée après coup, c\'est un rattrapage de mémoire.');
  p('- Le point se fait à 4-6 semaines d\'un même bloc : ça monte → on ne touche à rien ; ça stagne et la récupération est bonne → +1 série sur un muscle prioritaire ; ça stagne et la récupération est mauvaise → on baisse le volume avant de monter l\'intensité.');
  p('- Volume : 10 à 20 séries par muscle et par semaine, plancher 12 pour un muscle prioritaire. Prise de masse : 0,25 à 0,5 % du poids par semaine, lue au mois chez un avancé. En surplus, on ne sous-estime jamais la dépense ; en déficit, on ne la surestime jamais.');
  p('- Repos : celui de l\'appli est la référence. Un repos écourté sur un gros mouvement fait perdre des répétitions à charge égale : c\'est la première chose à corriger quand les reps chutent d\'une série à l\'autre.');
  p('', '**Hersovyac (skill `methode-hersovyac`), en lecture secondaire :** la progression se lit sur des semaines, jamais un record à chaque séance ; un jour sans, on baisse la charge sans en faire un sujet ; des perfs en yo-yo plusieurs semaines ou un tendon qui proteste → une variante proche de l\'exo (gardé 4 à 6 semaines minimum) ; un plateau → des séries ajoutées temporairement ou un petit paramètre changé (angle, prise, réglage).', '');
  p('**Limites de l\'outil :** les repos sont l\'écart entre deux séries notées, à la minute près, série comprise (le repos réel est 30 à 60 s plus court) ; une série tapée à la même minute qu\'une autre ou que la note est écartée (notée en retard) ; un changement de machine ne se voit que par depuis dans l\'appli ou dans les notes ; le volume ne compte pas l\'indirect au-delà du second muscle cité ; le repère de récupération est celui de l\'outil, pas une règle de la méthode.');
  return L.join('\n');
}

/* ============================== LE TOUR DES CLIENTS ============================== */
function tour(M, maint, meta){
  const L=[]; const p=(...x)=>L.push(...x);
  const actifs=Object.values(M).filter(c=>c.derniere && maint-c.derniere<A.ACTIF_JOURS*J && !c.conf.archive).sort((a,b)=>(a.conf.moi?1:0)-(b.conf.moi?1:0)||b.derniere-a.derniere);
  p(`# Le tour des clients · ${jour(new Date(maint))}`, '', `Export : ${meta.fichier}. Détail d'un client : \`node outils/bilan.js <export> <id>\`.`, '');
  const lundi=A.debutSemaine(new Date(maint));
  for(const c of actifs){
    const sig=A.signaux(c, maint), wApp=A.semaineApp(c, maint);
    const cetteSem=c.seances.filter(s=>s.jour && s.jour>=lundi && !s.doute);
    const semAvant=c.seances.filter(s=>s.jour && s.jour>=lundi-7*J && s.jour<lundi && !s.doute);
    const bc=A.dernierBilan(c,true), be=A.dernierBilan(c,false);
    p(`## ${c.nom} (\`${c.id}\`) · semaine ${wApp} de son appli`);
    p(`- Dernière saisie ${jour(c.derniere)} ${hm(c.derniere)} · ${cetteSem.length} séance${cetteSem.length>1?'s':''} cette semaine (${cetteSem.map(s=>`${s.label} ${JOURS[s.jour.getDay()]}`).join(', ')||'aucune'}) · semaine d'avant : ${semAvant.length}${c.conf.seancesSemaine?` sur ${c.conf.seancesSemaine}`:''} (${semAvant.map(s=>`${s.label} ${JOURS[s.jour.getDay()]}`).join(', ')||'aucune'})`);
    if(c.conf.bilan || bc) p(`- Bilan : ${bc?`dernier complet S${bc.w}, rempli ${jour(bc.t1)} ${hm(bc.t1)}`:'aucun complet'}${be&&(!bc||be.w>bc.w)?` · S${be.w} commencé`:''}`);
    const n=(x,t)=>x.length?`${x.length} ${t}`:null;
    const s=[n(sig.tot,'monté(s) trop tôt'),n(sig.pasMonte,'pouvai(en)t monter'),n(sig.unifier,'à plusieurs charges'),n(sig.baisses,'en baisse'),n(sig.stagnent,'stagne(nt)'),n(sig.reposCourt,'repos écourté(s)'),n(sig.monter,'prêt(s) à monter')].filter(Boolean);
    if(s.length) p(`- Règle et repos : ${s.join(' · ')}`);
    for(const d of sig.douleurs) p(`- ⚠️ À vérifier : « ${d.x} » (${d.ou})`);
    p('');
  }
  const autres=Object.values(M).filter(c=>c.n>0 && !actifs.includes(c)).sort((a,b)=>(b.derniere||0)-(a.derniere||0));
  if(autres.length) p(`Sans activité depuis ${A.ACTIF_JOURS} jours : ${autres.map(c=>`${c.nom} (${c.derniere?jj(c.derniere):'rien'})`).join(', ')}.`);
  return L.join('\n');
}
const JOURS=A.JOURS;

/* ============================== LANCEMENT ============================== */
function main(){
  const args=process.argv.slice(2), opt={}, pos=[];
  for(let i=0;i<args.length;i++){
    if(args[i]==='--semaine') opt.semaine=parseInt(args[++i],10);
    else if(args[i]==='--date') opt.date=args[++i];
    else if(args[i]==='--tous') opt.tous=true;
    else if(args[i]==='-h'||args[i]==='--aide') opt.aide=true;
    else pos.push(args[i]);
  }
  if(opt.aide || !pos[0]){ console.log(fs.readFileSync(__filename,'utf8').split('*/')[0].replace(/^#!.*\n\/\*/,'').trim()); process.exit(pos[0]?0:1); }
  const onglets=lireXlsx(fs.readFileSync(pos[0]));
  const progs={};
  for(const nom of Object.keys(onglets)){
    const id=nom.trim().toLowerCase(), f=A.fichierAppli(id);
    if(!f) continue;
    const chemin=path.join(__dirname,'..',f);
    if(fs.existsSync(chemin)) progs[id]=A.lireProgramme(fs.readFileSync(chemin,'utf8'), A.CLIENTS[id]);
  }
  const M=A.construire(onglets, progs);
  const maint=opt.date ? new Date(opt.date+'T23:59:00').getTime() : Date.now();
  const derniere=Math.max(...Object.values(M).map(c=>c.derniere?+c.derniere:0));
  const meta={fichier:path.basename(pos[0]), date:derniere?new Date(derniere):null};
  const id=pos[1] && pos[1].toLowerCase();
  if(!id || opt.tous){ console.log(tour(M, maint, meta)); return; }
  const c=M[id] || Object.values(M).find(x=>A.norm(x.nom)===A.norm(id));
  if(!c){ console.error(`Client inconnu : ${id}. Onglets : ${Object.keys(M).join(', ')}`); process.exit(1); }
  console.log(rapport(c, maint, opt.semaine, meta));
}
main();
