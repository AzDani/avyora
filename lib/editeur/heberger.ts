import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { dict } from "@/lib/i18n/dictionaries";
import { betaActive } from "@/lib/beta";
import { FEATURES } from "@/lib/features";

/**
 * L'éditeur de plan servi par le site sur `/plan` (chantier C4).
 *
 * La source reste `maquettes/plan-editor.html`, la même que l'artefact et que la batterie : rien n'y est
 * réécrit. Au BUILD (la route est `force-static`), ce module la lit et lui applique des remplacements
 * EXACTS et COMPTÉS : si un motif n'apparaît pas exactement le nombre de fois attendu, il lève une erreur
 * et le build échoue (une source qui a bougé ne doit jamais partir à moitié transformée).
 *
 * La page servie ne contient AUCUNE donnée utilisateur : une config constante (Pro à `false`, prix Pro tiré
 * du dictionnaire, adresses relatives, pont de mesure), puis un amorçage qui va chercher la session et le
 * plan par `fetch`, pose `window.AVYORA_SITE` et exécute enfin le script de l'éditeur, différé
 * (`type="text/plain"`) pour que son démarrage synchrone voie déjà le mode site (D76).
 *
 * Bêta gratuite (lib/beta.ts) : la session dit si elle court (`betaEditeurPlan`) ; l'amorçage remplace alors la phrase
 * du prix de Pro (`AVYORA_PRIX_PRO`, que l'éditeur lit à son démarrage) et, dans le texte qu'il exécute, le libellé
 * « Passer Pro » (boutons, fenêtres, barre) par « Compte gratuit », « est réservé à Pro » par « demande un compte,
 * gratuit pendant la bêta » et « des plans enregistrés sans limite » par « jusqu’à 30 plans enregistrés » (le plafond
 * d'un inscrit pendant la bêta, `PLANS_MAX_BETA`) ; les explications de l'éditeur disent le compte plutôt que Pro
 * (`TEXTES_BETA_EDITEUR` : « Sans compte : … », « Avec un compte : … », la phrase du prix sans « Pro » devant). Aucun
 * prix n'est donc cité pendant la bêta (la phrase du prix dit « Gratuit pendant la bêta… »). Et « Compte gratuit »
 * (barre, liens, boutons, `passerPro`) mène droit à l'inscription, dans le même onglet, comme l'invitation « Garde ce
 * plan dans ton compte » (`siteCreerCompte` : le plan est enregistré sur l'appareil et marqué pour la reprise) au lieu
 * de /tarifs dans un nouvel onglet : l'adresse des liens elle-même devient celle de l'inscription (un clic molette ou
 * « Ouvrir dans un nouvel onglet » y mène aussi). La source n'est pas touchée : hors bêta, l'éditeur d'avant.
 *
 * Si la session ne répond pas (panne, délai), l'éditeur d'avant, mais sans prix pendant la bêta : la page statique,
 * construite pendant la bêta, ne porte aucun prix, ni dans sa configuration ni dans le repli de l'éditeur
 * (`prixProEditeur` : « sans engagement »). Construite après la bêta, le prix du dictionnaire, comme avant.
 */

export const SOURCE_EDITEUR = path.join("maquettes", "plan-editor.html");

/** Three.js 0.147.0, copié de l'archive npm officielle dans `public/vendor` (licence MIT jointe). */
export const VENDOR_THREE = "/vendor/three@0.147.0/";
/** Geist et Geist Mono (paquet npm `geist`, licence OFL jointe), en polices variables : toutes les graisses. */
export const POLICES = {
  sans: "/fonts/geist/Geist-Variable.woff2",
  mono: "/fonts/geist/GeistMono-Variable.woff2",
} as const;

/** Les adresses que l'éditeur suit, toutes relatives (la préversion reste sur sa propre origine). */
export const URLS_EDITEUR = {
  accueil: "/logiciel-plan-maison",
  editeur: "/plan",
  api: "/api/plans",
  inscription: "/inscription?next=%2Fplan",
  tarifs: "/tarifs?source=editeur-plan",
} as const;

/**
 * La liste FERMÉE des événements que l'éditeur peut émettre (D48, D75, et C10 pour le compte) : tout autre nom
 * est ignoré.
 */
export const EVENEMENTS_EDITEUR = [
  "plan_ouvert",
  "premiere_piece",
  "premiere_decision",
  "estimer_ouvert",
  "vue_3d",
  "clic_passer_pro",
  "clic_chiffrer_construction",
  "visite_terminee",
  "visite_passee",
  /* C10 : un plan entre dans le compte (`source` : editeur | reclamation) ; la limite gratuite refuse un plan
     (`moment` : nouveau | reclamation). Seulement en mode site connecté. */
  "plan_enregistre_compte",
  "plan_limite_gratuit",
] as const;

/**
 * La liste FERMÉE des propriétés que le relais laisse passer (C10). Aucune ne porte de nom de plan, de code postal
 * ou de surface exacte (D48 § 10) : ce sont des codes, des booléens et des comptes. Toute autre clé est retirée, et
 * une chaîne qui n'est pas un code court (`PROPRIETE_CODE`) aussi. L'ordre est celui de l'envoi : les propriétés de
 * l'événement d'abord, `pro` et `telephone` (ajoutées à chaque appel par l'éditeur) en dernier.
 */
export const PROPRIETES_EDITEUR = [
  "origine",
  "source",
  "moment",
  "type",
  "modele",
  "suite",
  "premiereVisite",
  "exemple",
  "vide",
  "travaux",
  "detail",
  "repris",
  "accueil",
  "taches",
  "corpsEtat",
  "etape",
  "etapes",
  "pro",
  "telephone",
] as const;

/** Une valeur texte admise par le relais : un code (lettres, chiffres, `_`, `-`), 40 caractères au plus. */
export const PROPRIETE_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

const IMPORT_POLICES =
  "@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800&family=Geist+Mono:wght@500;600;700&display=swap');";

/** Une valeur JS sûre dans un `<script>` : JSON, et aucun `<` (donc ni `</script`, ni `<!--`). */
export function jsSur(v: unknown): string {
  return JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** La phrase du prix hors bêta, comme l'éditeur l'écrit lui-même dans son repli (« dès … par mois, sans engagement »). */
export function prixProHorsBeta(): string {
  return `dès ${dict("fr").tarifs.plans.mensuel.prix} par mois, sans engagement`;
}

/**
 * La phrase du prix que la page statique porte (configuration et repli de l'éditeur), lue AU BUILD : hors bêta, le
 * prix du dictionnaire ; pendant la bêta, aucun chiffre (décision de Dani du 16/10/2026), même dans le code source de
 * la page et quand la session ne répond pas (« Pro sans engagement »). Une page construite pendant la bêta le reste
 * jusqu'au redéploiement suivant (docs/beta.md §3).
 */
export function prixProEditeur(maintenant: Date = new Date()): string {
  return betaActive(maintenant) ? "sans engagement" : prixProHorsBeta();
}

/**
 * Pendant la bêta (la session le dit), les explications de l'éditeur parlent du compte, pas de Pro : un visiteur sans
 * compte lit « Sans compte : 1 plan enregistré », « Avec un compte : … », la phrase du prix sans « Pro » devant (elle
 * dit « Gratuit pendant la bêta… »), et l'infobulle de la barre la reprend seule. Remplacements EXACTS dans le texte du
 * script, faits par l'amorçage ; des textes fixes (aucune valeur venue du réseau).
 */
export const TEXTES_BETA_EDITEUR: readonly (readonly [string, string])[] = [
  ["Version gratuite", "Sans compte"],
  ["Avec Pro : ", "Avec un compte : "],
  ["Ce que Pro ajoute", "Ce qu\u2019un compte ajoute"],
  ["Estimation détaillée · avec Pro", "Estimation détaillée · avec un compte"],
  ["dans l'ordre du chantier : c'est Pro.", "dans l'ordre du chantier : avec un compte."],
  ['<span class="prixpro">Pro ${esc(PRIX_PRO)}</span>', '<span class="prixpro">${esc(PRIX_PRO)}</span>'],
  ["t.title='AVYORA Pro, '+PRIX_PRO", "t.title=PRIX_PRO"],
];

const FONT_FACES = [
  `@font-face{font-family:'Geist';src:url('${POLICES.sans}') format('woff2');font-weight:100 900;font-style:normal;font-display:swap}`,
  `@font-face{font-family:'Geist Mono';src:url('${POLICES.mono}') format('woff2');font-weight:100 900;font-style:normal;font-display:swap}`,
].join("\n");

/** Le voile, dans le HTML : il couvre l'éditeur (dont les boutons n'ont pas encore leurs fonctions) dès l'affichage. */
const VOILE =
  `<div id="avyora-voile" role="status" aria-live="polite" style="position:fixed;inset:0;z-index:2147483647;` +
  `display:flex;align-items:center;justify-content:center;background:var(--canvas,#f6f7fb);color:var(--nuit,#1E1B4B);` +
  `font:500 15px Geist,system-ui,sans-serif">Ouverture de ton plan…</div>`;

/**
 * Les phrases de l'amorçage (l'intérieur de l'éditeur reste en français). « Connecte-toi pour ouvrir ce plan »
 * est dit par l'éditeur lui-même (`compteAttendu`), avec son bouton « Me connecter ».
 */
const TXT_AMORCE = {
  panne: "La connexion à ton compte n'a pas abouti : ton plan reste sur cet appareil. Recharge la page pour réessayer.",
};

function configConstante(): string {
  return [
    "window.AVYORA_PRO=false;",
    /* D82 : le Projet rénovation mis de côté (FEATURES.planRenovation) : l'éditeur ne crée que des Plans finals */
    ...(FEATURES.planRenovation ? [] : ["window.AVYORA_RENO=false;"]),
    `window.AVYORA_PRIX_PRO=${jsSur(prixProEditeur())};`,
    `window.AVYORA_URLS=${jsSur(URLS_EDITEUR)};`,
    /* la file d'attente de Vercel Analytics, comme @vercel/analytics la pose (initQueue) */
    "window.va=window.va||function(){(window.vaq=window.vaq||[]).push([].slice.call(arguments));};",
    /* le relais (C10) : un nom de la liste fermée, des clés de la liste fermée, des valeurs simples et courtes */
    `window.AVYORA_TRACK=(function(){var E=${jsSur(EVENEMENTS_EDITEUR)};`,
    `var K=${jsSur(PROPRIETES_EDITEUR)};`,
    `var C=${PROPRIETE_CODE.toString()};`,
    "return function(n,d){if(typeof n!=='string'||E.indexOf(n)<0)return;var o={};",
    "if(d&&typeof d==='object')for(var i=0;i<K.length;i++){var k=K[i];",
    "if(!Object.prototype.hasOwnProperty.call(d,k))continue;var v=d[k];",
    "if(v===null||typeof v==='boolean'||(typeof v==='number'&&isFinite(v))||(typeof v==='string'&&C.test(v)))o[k]=v;}",
    "try{window.va('event',{name:n,data:o});}catch(e){}};})();",
  ].join("\n");
}

/** L'amorçage : lignes courtes, commentaires en bloc seulement (jamais de double barre oblique). */
function amorcage(): string {
  return `(function(){
var fait=false;
var T=${jsSur(TXT_AMORCE)};
var BT=${jsSur(TEXTES_BETA_EDITEUR)};
var U=window.AVYORA_URLS;
var q=null;
try{q=new URLSearchParams(location.search);}catch(e){}
var id=q?q.get('id'):null;
if(!id||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))id=null;
/* Postgres rend l'uuid en minuscules : un lien retapé en majuscules ouvre le même plan */
else id=id.toLowerCase();
var type=q?q.get('type'):null;
if(type!=='final'&&type!=='renovation')type=null;
var ctl=typeof AbortController==='function'?new AbortController():null;
function lire(chemin){
  var o={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
  if(ctl)o.signal=ctl.signal;
  return fetch(chemin,o).then(function(r){
    return r.text().then(function(t){var j=null;try{j=t?JSON.parse(t):null;}catch(e){}return {s:r.status,j:j};});
  });
}
function site(connecte,limite,plans,plan,quoi){
  var s={v:1,connecte:connecte,limite:limite,plans:plans,plan:plan,type:type,urls:U,lang:'fr',dev:false};
  /* panne : la session n'a pas répondu (le tampon de cet appareil s'ouvre tel quel) ;
     compteAttendu : anonyme avec ?id= (un plan du compte resté ici est mis de côté, pas effacé) */
  if(quoi==='panne')s.panne=true;
  if(quoi==='compte'&&id)s.compteAttendu=id;
  return s;
}
/* le script de l'éditeur n'est copié qu'une fois la page entière lue : avant, son texte serait tronqué */
var pret=document.readyState!=='loading';
var attente=null;
var minuterie=0;
var passer=null;
var reserve=null;
var plans=null;
var inscription=null;
function lancer(s,pro,message){
  window.AVYORA_PRO=!!pro;
  window.AVYORA_SITE=s;
  var src=document.getElementById('avyora-editeur');
  var el=document.createElement('script');
  var code=src?src.textContent:'';
  /* bêta gratuite : « Passer Pro » dit le compte gratuit, dans le script et dans la barre */
  if(passer){
    code=code.split('Passer Pro').join(passer);
    var b=document.getElementById('proTop');
    if(b){b.setAttribute('aria-label',passer);var l=b.querySelector('.lbl');if(l)l.textContent=passer;}
  }
  if(reserve)code=code.split('est réservé à Pro').join(reserve);
  if(plans)code=code.split('des plans enregistrés sans limite').join(plans);
  if(passer)for(var i=0;i<BT.length;i++)code=code.split(BT[i][0]).join(BT[i][1]);
  /* bêta gratuite : les liens « Compte gratuit » portent l'adresse de l'inscription (clic molette compris) */
  if(inscription){
    U.inscription=inscription;
    code=code.split("TARIFS_URL='"+U.tarifs+"'").join("TARIFS_URL='"+inscription+"'");
    var c=document.getElementById('proTop');
    if(c&&c.removeAttribute){c.removeAttribute('target');c.setAttribute('href',inscription);}
  }
  el.textContent=code;
  document.body.appendChild(el);
  /* bêta gratuite : « Compte gratuit » mène à l'inscription comme l'invitation (plan gardé, drapeau de reprise) */
  if(inscription&&typeof window.siteCreerCompte==='function'){
    var creer=window.siteCreerCompte;
    window.passerPro=function(o){
      try{if(typeof window.suivre==='function')window.suivre('clic_passer_pro',{origine:typeof o==='string'?o:'fenetre'});}catch(e){}
      creer();
    };
    if(document.addEventListener)document.addEventListener('click',function(e){
      var a=e.target&&e.target.closest?e.target.closest('a'):null;
      var h=a?a.getAttribute('href'):null;
      if(h===U.tarifs||h===inscription){e.preventDefault();creer();}
    },true);
  }
  var v=document.getElementById('avyora-voile');
  if(v&&v.parentNode)v.parentNode.removeChild(v);
  if(message&&typeof window.toast==='function'){try{window.toast(message);}catch(e){}}
}
/* une seule fois : le premier qui arrive (réponses ou délai) démarre l'éditeur */
function demarrer(s,pro,message){
  if(fait)return;
  fait=true;
  clearTimeout(minuterie);
  if(ctl){try{ctl.abort();}catch(e){}}
  if(pret)lancer(s,pro,message);
  else attente=[s,pro,message];
}
function local(message,quoi){demarrer(site(false,1,[],null,quoi),false,message);}
/* le délai de 6 s ne court qu'une fois la page lue : il borne les réponses, pas le téléchargement */
function armer(){if(!fait)minuterie=setTimeout(function(){local(T.panne,'panne');},6000);}
if(pret)armer();
else document.addEventListener('DOMContentLoaded',function(){
  pret=true;
  if(attente){var a=attente;attente=null;lancer(a[0],a[1],a[2]);}
  else armer();
});
lire(U.api+'/session').then(function(r){
  var S=r.j;
  if(r.s!==200||!S||typeof S!=='object')throw new Error('session');
  /* bêta gratuite : la phrase du prix et le libellé de Pro disent la bêta (la session le sait, la page statique non) */
  if(S.beta&&typeof S.beta.prix==='string')window.AVYORA_PRIX_PRO=S.beta.prix;
  if(S.beta&&typeof S.beta.passer==='string'&&/^[A-Za-zÀ-ÿ ]{1,40}$/.test(S.beta.passer))passer=S.beta.passer;
  if(S.beta&&typeof S.beta.reserve==='string'&&/^[A-Za-zÀ-ÿ ,]{1,80}$/.test(S.beta.reserve))reserve=S.beta.reserve;
  if(S.beta&&typeof S.beta.plans==='string'&&/^[A-Za-zÀ-ÿ0-9 ’]{1,60}$/.test(S.beta.plans))plans=S.beta.plans;
  if(S.beta&&typeof S.beta.inscription==='string'&&S.beta.inscription.indexOf('/inscription?')===0&&/^[A-Za-z0-9%=&_.-]{1,200}$/.test(S.beta.inscription.slice(13)))inscription=S.beta.inscription;
  if(S.connecte!==true){local(null,'compte');return;}
  var P=id?lire(U.api+'/'+encodeURIComponent(id)):Promise.resolve(null);
  return Promise.all([lire(U.api),P]).then(function(x){
    var L=x[0],R=x[1],plan=null;
    if(L.s!==200||!L.j||!Array.isArray(L.j.plans))throw new Error('liste');
    if(R&&R.s===200&&R.j&&R.j.id===id)plan=R.j;
    else if(R&&R.s!==404)throw new Error('plan');
    var lim=L.j.limite===null?null:1;
    demarrer(site(true,lim,L.j.plans,plan),S.pro===true,null);
  });
}).catch(function(){local(T.panne,'panne');});
})();`;
}

/** Vercel Analytics : seulement sur un déploiement Vercel (production et préversion), jamais en local. */
function scriptAnalytics(): string {
  // + le compteur « en ligne » de l'admin (public/presence.js, sans cookie) : l'éditeur ne passe pas par le layout du site.
  return process.env.VERCEL === "1"
    ? '<script defer src="/_vercel/insights/script.js"></script>\n<script defer src="/presence.js"></script>\n'
    : "";
}

type Motif = { quoi: string; motif: string; nombre: number; par: string };

export function motifs(admin = false): Motif[] {
  return [
    { quoi: "@import Google Fonts", motif: IMPORT_POLICES, nombre: 1, par: FONT_FACES },
    { quoi: "Three.js (jsDelivr)", motif: "https://cdn.jsdelivr.net/npm/three@0.147.0/", nombre: 1, par: VENDOR_THREE },
    { quoi: "adresses absolues du site", motif: "https://getavyora.fr/", nombre: 3, par: "/" },
    /* le repli de l'éditeur quand le site ne donne pas de phrase : la même que la configuration (aucun prix en bêta) */
    { quoi: "repli du prix de Pro", motif: `||'${prixProHorsBeta()}'`, nombre: 1, par: `||${jsSur(prixProEditeur())}` },
    { quoi: "meta viewport", motif: '<meta name="viewport"', nombre: 1, par: '<meta name="robots" content="noindex">\n<meta name="viewport"' },
    {
      quoi: "script principal",
      motif: "\n<script>\n",
      nombre: 1,
      par: admin
        ? `\n${VOILE}\n<script>\n${amorcageAdmin()}\n</script>\n<script type="text/plain" id="avyora-editeur">\n`
        : `\n${VOILE}\n<script>\n${configConstante()}\n</script>\n<script>\n${amorcage()}\n</script>\n` +
          `${scriptAnalytics()}<script type="text/plain" id="avyora-editeur">\n`,
    },
  ];
}

/** Compte les occurrences exactes (sans chevauchement). */
export function compter(s: string, m: string): number {
  let n = 0;
  for (let i = s.indexOf(m); i >= 0; i = s.indexOf(m, i + m.length)) n++;
  return n;
}

/**
 * L'amorçage de la vue admin (`/admin/plans/editeur?id=…`) : l'éditeur en LECTURE SEULE sur le plan d'un compte.
 * - Bac à sable : AVANT l'éditeur, `localStorage` est remplacé par une mémoire propre à l'onglet. L'éditeur tourne
 *   dans son mode « artefact » (pas d'AVYORA_SITE : aucun appel à /api/plans), et ses sauvegardes automatiques
 *   finissent dans cette mémoire : rien n'arrive au compte du propriétaire, rien ne remplace le brouillon de l'appareil.
 *   Si le remplacement échoue, l'éditeur ne démarre PAS.
 * - Le plan arrive par /api/admin/plans/[id] (réservé admin) et devient le brouillon de la mémoire, Pro affiché.
 * - Un bandeau rappelle la lecture seule ; l'unité (m / ft) et l'affichage choisis sur l'appareil sont repris.
 * Aucune donnée dans la page : elle est statique, le plan vient du réseau.
 */
function amorcageAdmin(): string {
  return `(function(){
window.AVYORA_PRO=true;
var vrai=null;try{vrai=window.localStorage;}catch(e){}
var mem={};
function garder(k){try{var v=vrai&&vrai.getItem(k);if(v!=null)mem[k]=v;}catch(e){}}
garder('avyora-plan-unite');garder('avyora-plan-view');
var faux={getItem:function(k){return Object.prototype.hasOwnProperty.call(mem,k)?mem[k]:null;},
  setItem:function(k,v){mem[String(k)]=String(v);},removeItem:function(k){delete mem[k];},
  clear:function(){mem={};},key:function(i){return Object.keys(mem)[i]||null;}};
Object.defineProperty(faux,'length',{get:function(){return Object.keys(mem).length;}});
try{Object.defineProperty(window,'localStorage',{configurable:true,get:function(){return faux;}});}catch(e){}
var sur=false;try{sur=window.localStorage===faux;}catch(e){}
function dire(t){var v=document.getElementById('avyora-voile');if(v)v.textContent=t;}
var q=null;try{q=new URLSearchParams(location.search);}catch(e){}
var id=q?q.get('id'):null;
if(!id||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))id=null;
function demarrer(P){
  mem['avyora-plan-welcome']='1';mem['avyora-plan-pro']='1';
  var st={};for(var k in P.etat)if(Object.prototype.hasOwnProperty.call(P.etat,k))st[k]=P.etat[k];
  st.id=P.id;st.name=P.nom;
  mem['avyora-plan-v2']=JSON.stringify({state:st,view:P.vue||undefined});
  var src=document.getElementById('avyora-editeur');
  var el=document.createElement('script');el.textContent=src?src.textContent:'';
  document.body.appendChild(el);
  var v=document.getElementById('avyora-voile');if(v&&v.parentNode)v.parentNode.removeChild(v);
  document.title='Admin · '+P.nom;
  var b=document.createElement('div');b.setAttribute('role','status');
  b.style.cssText='position:fixed;left:50%;bottom:52px;transform:translateX(-50%);z-index:2147483646;background:#fdf1e1;color:#8a530b;border:1px solid #f0c98a;border-radius:999px;padding:7px 14px;font:600 12.5px Geist,system-ui,sans-serif;box-shadow:0 6px 18px rgba(30,27,75,.18);pointer-events:none;max-width:92vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  b.textContent='Vue admin · lecture seule · plan de '+(P.proprietaire||'?')+' · rien n\u2019est enregistr\u00e9';
  document.body.appendChild(b);
}
function lancer(){
  if(!sur){dire('Vue admin impossible dans ce navigateur : rien n\u2019a été ouvert.');return;}
  if(!id){dire('Plan introuvable.');return;}
  fetch('/api/admin/plans/'+id,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}})
    .then(function(r){return r.json().then(function(j){return {s:r.status,j:j};});})
    .then(function(r){
      if(r.s===401||r.s===403){dire('Accès réservé à l\u2019admin.');return;}
      if(r.s!==200||!r.j||!r.j.etat||!Array.isArray(r.j.etat.levels)){dire('Plan introuvable.');return;}
      demarrer(r.j);
    }).catch(function(){dire('Le plan n\u2019a pas pu être chargé. Recharge la page.');});
}
if(document.readyState!=='loading')lancer();else document.addEventListener('DOMContentLoaded',lancer);
})();`;
}

/** La transformation pure : compte TOUS les motifs sur la source d'origine, puis remplace. */
export function transformerEditeur(source: string, admin = false): string {
  const M = motifs(admin);
  for (const m of M) {
    const n = compter(source, m.motif);
    if (n !== m.nombre) {
      throw new Error(`Éditeur hébergé : motif « ${m.quoi} » trouvé ${n} fois au lieu de ${m.nombre} (${SOURCE_EDITEUR}).`);
    }
  }
  let out = source;
  for (const m of M) out = out.split(m.motif).join(m.par);
  return out;
}

/** Le HTML de la vue admin en lecture seule (`/admin/plans/editeur`), lu et transformé au build. */
export async function editeurAdmin(): Promise<string> {
  const source = await readFile(path.join(process.cwd(), SOURCE_EDITEUR), "utf8");
  return transformerEditeur(source, true);
}

/** Le HTML servi sur /plan, lu et transformé au build. */
export async function editeurHeberge(): Promise<string> {
  const source = await readFile(path.join(process.cwd(), SOURCE_EDITEUR), "utf8");
  return transformerEditeur(source);
}

/* ── L'éditeur SANS COMPTE et SANS PRIX (08/12/2026, décision de Dani) ──────────────────────────────────────────────
   Le plan se dessine sans compte ; il faut un compte pour l'enregistrer. L'éditeur recopie une partie du barème pour
   son compteur (tables PRIX…) : la page servie à un visiteur sans session (le proxy réécrit /plan vers /plan/libre)
   porte ces tables VIDÉES (chaque nombre à 0, commentaires retirés), la table de finition vide, et ses deux fonctions
   d'affichage des euros rendent un cadenas. Le visiteur voit ses surfaces, ses pièces, sa 3D ; le budget, avec un compte. */

/** Les tables de prix de l'éditeur dont chaque nombre est remis à 0. */
export const TABLES_PRIX_EDITEUR = ["EQUIP_PRIX", "PRIX_PLANCHER", "PRIX_POUTRE", "PRIX_POTEAU", "PRIX_TOIT", "PRIX", "PRIX_DOUCHE", "PRIX_ACC", "FACADE_PRIX"] as const;

/** Fin d'un littéral objet ouvert à `debut` (l'accolade), en sautant chaînes et commentaires. */
function finLitteral(src: string, debut: number): number {
  let prof = 0;
  for (let i = debut; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === "`") {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2) + 1; continue; }
    if (c === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i); continue; }
    if (c === "{" || c === "[") prof++;
    else if (c === "}" || c === "]") { prof--; if (prof === 0) return i; }
  }
  throw new Error("Éditeur sans prix : littéral non refermé");
}

/** Un littéral : nombres hors chaînes mis à 0, commentaires retirés. */
function viderNombres(lit: string): string {
  let out = "";
  for (let i = 0; i < lit.length; i++) {
    const c = lit[i];
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      for (; j < lit.length && lit[j] !== c; j++) if (lit[j] === "\\") j++;
      out += lit.slice(i, j + 1); i = j; continue;
    }
    if (c === "/" && lit[i + 1] === "*") { i = lit.indexOf("*/", i + 2) + 1; continue; }
    if (c === "/" && lit[i + 1] === "/") { i = lit.indexOf("\n", i) - 1; continue; }
    if (/[0-9.]/.test(c) && !/[A-Za-z0-9_$]/.test(lit[i - 1] ?? "") && (c !== "." || /[0-9]/.test(lit[i + 1] ?? ""))) {
      let j = i;
      while (j < lit.length && /[0-9._eE]/.test(lit[j])) j++;
      out += "0"; i = j - 1; continue;
    }
    out += c;
  }
  return out;
}

export function retirerPrixEditeur(html: string): string {
  let out = html;
  for (const nom of TABLES_PRIX_EDITEUR) {
    const motif = `\nconst ${nom}={`;
    const n = compter(out, motif);
    if (n !== 1) throw new Error(`Éditeur sans prix : table « ${nom} » trouvée ${n} fois au lieu de 1.`);
    const debut = out.indexOf(motif) + motif.length - 1;
    const fin = finLitteral(out, debut);
    out = out.slice(0, debut) + viderNombres(out.slice(debut, fin + 1)) + out.slice(fin + 1);
  }
  const remplacer = (quoi: string, motif: string, par: string) => {
    const n = compter(out, motif);
    if (n !== 1) throw new Error(`Éditeur sans prix : motif « ${quoi} » trouvé ${n} fois au lieu de 1.`);
    out = out.split(motif).join(par);
  };
  {
    const motif = "\nconst FINITION_PRIX={";
    if (compter(out, motif) !== 1) throw new Error("Éditeur sans prix : table « FINITION_PRIX » introuvable.");
    const debut = out.indexOf(motif) + motif.length - 1;
    out = out.slice(0, debut) + "{}" + out.slice(finLitteral(out, debut) + 1);
  }
  remplacer("euros (compteur)", "const fmtEur=x=>milliers(", "const fmtEur=x=>window.AVYORA_SANS_PRIX?'🔒':milliers(");
  remplacer("euros (fiche)", "const eur=n=>milliers(", "const eur=n=>window.AVYORA_SANS_PRIX?'🔒':milliers(");
  remplacer("drapeau", "window.AVYORA_PRO=false;", "window.AVYORA_PRO=false;window.AVYORA_SANS_PRIX=true;");
  return out;
}

/** Le HTML servi à un visiteur SANS COMPTE (`/plan/libre`, via le proxy), lu et transformé au build. */
export async function editeurHebergeSansPrix(): Promise<string> {
  return retirerPrixEditeur(await editeurHeberge());
}
