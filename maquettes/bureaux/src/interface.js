/* ───────────────────────── Interface : rail, étiquettes, panneau, priorités ───────────────────────── */
const rail = document.getElementById("rail"), zoneEtq = document.getElementById("etiquettes"), panneau = document.getElementById("panneau");
const svg = (d) => '<svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="' + d + '" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
for (const p of PIECES) {
  const b = document.createElement("button"); b.type = "button"; b.title = p.nom; b.setAttribute("aria-label", p.nom + " : " + ETATS[p.etat]); b.setAttribute("aria-pressed", "false");
  b.onclick = () => choisir(p); rail.appendChild(b); p.bouton = b;
  const e = document.createElement("button"); e.type = "button"; e.className = "etq"; e.tabIndex = -1;
  e.onclick = () => choisir(p); zoneEtq.appendChild(e); p.etq = e; pastilles(p);
}
function pastilles(p) {
  p.bouton.setAttribute("aria-label", p.nom + " : " + ETATS[p.etat]); p.bouton.innerHTML = svg(ICONES[p.id]) + (p.etat === "bon" ? "" : '<span class="pt c-' + p.etat + '"></span>');
  p.etq.innerHTML = '<span class="pt c-' + p.etat + '"></span>' + p.nom + (p.nb ? ' <span class="nb">' + p.nb + "</span>" : "") + (p.euro ? ' <span class="eur">' + p.euro + "</span>" : "");
  if (p.lisere) p.lisere.material.color.setHex(COULEUR_ETAT[p.etat]);
}
/* L'insigne du responsable d'une pièce, redessiné quand l'état de son agent change */
function majInsigne(p) { const r = persos.find((q) => q.piece === p && q.type === "responsable"); if (r && r.insigne) { r.g.remove(r.insigne); insigne(r, "responsable"); } }

/* ── Les jauges de la salle des serveurs : une barre par limite ── */
function jaugesHtml(p) {
  const ton = (part) => (part == null ? "vide" : part >= 0.85 ? "critique" : part >= 0.6 ? "attention" : "bon");
  return "<h3>" + p.titre + '</h3><ul class="jauges">' + p.jauges.map((j) => '<li><div class="j-tete"><b>' + j.hote + " · " + j.nom + '</b><span class="puce ' + ton(j.part) + '">' + (j.part == null ? (j.mot || "à brancher") : j.part > 0 && j.part < 0.01 ? "< 1 %" : Math.round(j.part * 100) + " %") + "</span></div>" +
    '<div class="barre-j"><i class="' + ton(j.part) + '" style="width:' + (j.part == null ? 0 : Math.max(2, Math.min(100, j.part * 100))).toFixed(1) + '%"></i></div><span class="j-texte">' + j.texte + "</span></li>").join("") + "</ul>";
}

/* ── Le planning de la salle de réunion : deux onglets (cette semaine, la suivante), un jour par ligne, un clic ouvre le rendez-vous ── */
let semaineVue = 0, rdvOuvert = null;
const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
function planning() {
  if (SOURCE && !RDVS.length) return '<h3>Le planning</h3><p class="mission">Aucun rendez-vous cette semaine ni la suivante. Cale-les dans le planning de l\'admin.</p>';
  const auj = new Date().toDateString();
  let h = "<h3>Le planning</h3>" + '<div class="onglets" role="tablist">' + ["Cette semaine", "Semaine prochaine"].map((t, s) => '<button type="button" role="tab" data-s="' + s + '" aria-selected="' + (s === semaineVue) + '">' + t + "</button>").join("") + "</div>" +
    '<p class="fuseau">' + (RDVS.some(heureIci) ? "Heure de France, et <i>ton heure</i> en dessous" : "Heures de France") + " · clique pour le détail</p>";
  for (let j = 0; j < 7; j++) {
    const n = semaineVue * 7 + j, d = jourDu(n), liste = RDVS.map((r, i) => [r, i]).filter((x) => x[0].j === n);
    if (j > 4 && !liste.length) continue;                                    // le week-end n'apparaît que s'il y a un rendez-vous
    h += '<div class="jour' + (d.toDateString() === auj ? " auj" : "") + '"><div class="date"><b>' + d.getDate() + "</b>" + JOURS[j] + '</div><div class="rdvs">' + (liste.length ? liste.map(([r, i]) => {
      const e = etatRdv(r), ouvert = rdvOuvert === i, ici = heureIci(r);
      return '<button type="button" class="rdv" data-i="' + i + '" aria-expanded="' + ouvert + '"><span class="h">' + r.h + (ici ? "<i>" + ici.h + "</i>" : "") + '</span><span class="t"><b>' + r.qui + "</b><span>" + r.quoi + " · " + r.mode + '</span></span><span class="puce ' + e[0] + '">' + e[1] + "</span></button>" +
        (ouvert ? '<div class="detail"><p>' + r.sujet + "</p><dl><dt>Heure</dt><dd>" + r.h + " en France" + (ici ? " · " + ici.h + " pour toi" + (ici.jour ? " (" + ici.jour + ")" : "") : "") + "</dd><dt>Fiche du client</dt><dd>" + (SOURCE ? "À préparer (l'Agent Rappels n'est pas encore créé)" : passe(r) ? "Utilisée pendant l'appel" : "Prête la veille (Agent Rappels)") + "</dd><dt>Compte rendu</dt><dd>" + e[2] + "</dd></dl>" +
          (!passe(r) && !r.confirme ? (SOURCE ? '<a class="ouvrir" href="/admin/planning">Confirmer dans le planning</a>' : '<button type="button" data-confirmer="' + i + '">Confirmer le créneau</button>') : "") + "</div>" : "");
    }).join("") : '<span class="libre">Libre</span>') + "</div></div>";
  }
  return h;
}
/* « Où mettre ton énergie aujourd'hui » (LISTE_JOUR) : une ligne ouvre sa pièce (ou le bureau de l'agent), « Ouvrir » mène à la page de
   l'admin ; la routine se coche. Le bloc en montre `plafond`, puis « + N autres » ouvre ton bureau, où le panneau montre tout. */
const ligneListeJour = (l, i) => "<li" + (l.routine ? ' class="routine"' : "") + ">" + (l.routine ? caseRoutine(l) : '<span class="rg">' + (i + 1) + "</span>") +
  '<button type="button" class="tx" data-piece="' + l.piece + '"' + (l.poste ? ' data-poste="' + l.poste + '"' : "") + ">" + texteJour(l) + "</button>" +
  (l.lien ? '<a class="aller" href="' + l.lien + '">Ouvrir</a>' : "") + "</li>";
const listeJourHtml = (tout) => { const ls = LISTE_JOUR.lignes, n = tout ? ls.length : Math.min(ls.length, LISTE_JOUR.plafond);
  if (!ls.length) return '<ol class="jour"><li class="calme"><button type="button" class="tx" data-piece="projets">Rien ne t\'attend : regarde les estimations de la semaine</button></li></ol>';
  return '<ol class="jour">' + ls.slice(0, n).map(ligneListeJour).join("") + "</ol>" + (ls.length > n ? '<button type="button" class="autres" data-piece="bureau">+ ' + (ls.length - n) + " autre" + (ls.length - n > 1 ? "s" : "") + " dans ton bureau</button>" : ""); };
const majPriorites = () => { document.getElementById("priorites").innerHTML = "<h2>Où mettre ton énergie aujourd'hui</h2>" + listeJourHtml(false); };
majPriorites();
/* Un clic dans la liste du jour (le bloc ou le panneau du bureau) : la case coche la routine, le texte ouvre la pièce, le lien va à l'admin */
function clicListeJour(e) {
  const c = e.target.closest("input[data-routine]"); if (c) { if (c.checked) cocher(c.dataset.routine, c, () => { majPriorites(); if (choisie && choisie.id === "bureau") { const h = panneau.scrollTop; rendre(choisie); panneau.scrollTop = h; } }); return true; }
  const b = e.target.closest("ol.jour button[data-piece], button.autres[data-piece]"); if (!b || !parId[b.dataset.piece]) return false;
  choisir(parId[b.dataset.piece], b.dataset.poste || null); return true;
}
document.getElementById("priorites").addEventListener("click", clicListeJour);
document.getElementById("ensemble").onclick = () => choisir(null);

/* ── Les agents IA : la ligne de l'agent en haut de la fiche, puis sa fiche de poste (mission, tâches, donner une tâche) ── */
const LOGO_AGENT = '<svg width="22" height="22" viewBox="0 0 64 64" aria-hidden="true"><rect x="2" y="2" width="60" height="60" rx="14" fill="#4F46E5"/><path d="M17 45 32 15l15 30" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="39" r="4.5" fill="#C4B5FD"/></svg>';
const ETOILE = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1E1B4B" stroke="#f5c451" stroke-width="1.6"/><path d="m12 5.6 1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="#f5c451"/></svg>';
const ORDRE_AGENTS = ["attend", "travail", "repos", "creer"];
const puceAgent = (a) => '<span class="puce ' + ETATS_AGENT[a.etat][1] + '">' + ETATS_AGENT[a.etat][0] + "</span>";
const ligne = (l) => '<li><div class="t"><b>' + l[0] + "</b><span>" + l[1] + '</span></div><span class="puce ' + l[2] + '">' + l[3] + "</span></li>";
const propre = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/* L'Accueil : tous les visiteurs passés aujourd'hui, repliés derrière un bouton (la liste peut être longue). Textes déjà échappés à la lecture. */
let visiteursOuverts = false;
function visiteursJourHtml(p) {
  const vs = p.visiteursJour;
  if (!vs) return '<h3>Les visiteurs d\'aujourd\'hui</h3><p class="mission">Historique indisponible pour l\'instant.</p>';
  const tete = '<button type="button" class="deplier" data-visiteurs aria-expanded="' + visiteursOuverts + '"><span>Les visiteurs d\'aujourd\'hui</span><b>' + vs.length + "</b><i aria-hidden=\"true\">" + (visiteursOuverts ? "▴" : "▾") + "</i></button>";
  if (!visiteursOuverts) return tete;
  if (!vs.length) return tete + '<p class="mission">Personne depuis minuit (heure de Paris).</p>';
  return tete + '<ul class="liste visiteurs">' + vs.map((v) => "<li" + (v.lien ? ' class="lien"' : "") + ">" + (v.lien ? '<a href="' + v.lien + '">' : "") +
    '<div class="t"><b>' + v.qui + "</b><span>" + v.lieu + " · " + v.heures + (v.duree ? ' · <b class="duree">' + v.duree + "</b>" : "") + "</span><span>" + (v.pages || "—") + (v.plus ? " (+" + v.plus + ")" : "") + "</span></div>" +
    '<span class="puce ' + (v.lien ? "bon" : "vide") + '">' + (v.lien ? "membre" : "visiteur") + "</span>" + (v.lien ? "</a>" : "") + "</li>").join("") + "</ul>" +
    '<p class="mission">Depuis minuit, heure de Paris. Les visiteurs sans compte restent anonymes.</p>';
}
function ligneAgent(p) {
  const a = p.agent, equipe = PIECES.filter((q) => q.agent).length;
  return a ? '<button type="button" class="agent" title="Voir ses tâches">' + LOGO_AGENT + '<span class="qui"><b>' + a.nom + "</b><span>" + a.fait + "</span></span>" + puceAgent(a) + "</button>"
    : '<button type="button" class="agent" title="Voir tes agents">' + ETOILE + '<span class="qui"><b>Toi, le manager</b><span>' + equipe + " agents IA sous ta responsabilité</span></span></button>";
}
function ficheAgent(p) {
  const a = p.agent;
  if (!a) {                                                                  // ton bureau : le tableau de bord de l'équipe, ceux qui t'attendent en premier
    const equipe = PIECES.filter((q) => q.agent).sort((x, y) => ORDRE_AGENTS.indexOf(x.agent.etat) - ORDRE_AGENTS.indexOf(y.agent.etat)), compte = (e) => equipe.filter((q) => q.agent.etat === e).length;
    return '<h3 id="fiche-agent">Tes agents IA</h3>' + '<p class="bilan">' + ORDRE_AGENTS.filter(compte).map((e) => '<span class="puce ' + ETATS_AGENT[e][1] + '">' + compte(e) + " " + ETATS_AGENT[e][2] + "</span>").join("") + "</p>" +
      '<ul class="liste">' + equipe.map((q) => '<li class="lien"><button type="button" data-piece="' + q.id + '"><div class="t"><b>' + q.agent.nom + "</b><span>" + q.agent.fait + "</span></div>" + puceAgent(q.agent) + "</button></li>").join("") + "</ul>" +
      '<p class="limite">Clique un agent pour voir ses tâches et lui en donner une.</p>';
  }
  const absent = a.etat === "creer";
  if (SOURCE) return '<h3 id="fiche-agent">' + a.nom + ' · sa fiche de poste</h3><p class="mission">' + a.role + "</p>" + (a.taches.length ? '<ul class="liste">' + a.taches.map(ligne).join("") + "</ul>" : "") +
    '<p class="limite">' + a.limite + "</p>" + (a.etat === "creer" ? '<p class="limite">Cet agent n\'est pas encore construit : cette fiche décrit ce qu\'il fera.</p>' : "");
  return '<h3 id="fiche-agent">' + a.nom + ' · sa fiche de poste</h3><p class="mission">' + a.role + '</p><ul class="liste">' + a.taches.map(ligne).join("") + "</ul>" +
    '<form class="donner"><input type="text" maxlength="80" aria-label="Donner une tâche à ' + a.nom + '" placeholder="' + (absent ? "Agent pas encore créé" : "Donner une tâche à cet agent…") + '"' + (absent ? " disabled" : "") + '><button type="submit"' + (absent ? " disabled" : "") + ">Donner</button></form>" +
    '<p class="limite">' + a.limite + "</p>";
}
/* ── La salle Marketing : trois bureaux, un par agent. Dans la fiche de la salle, un bouton par bureau ; le clic sur le robot
   ou son bureau (ZONES_POSTES, visés par la souris dans fin.js) ouvre directement le panneau de l'agent. ── */
const COULEURS_POSTES = { prospection: "#4f46e5", seo: "#30a46c", reseaux: "#d9486e" };
const posteVide = (id) => ({ etat: id === "reseaux" ? "creer" : "repos", resume: id === "reseaux" ? "À créer" : "Pas encore de tournée", tournee: null, faits: [], chiffres: [], bilan: [], attend: [], prochaine: SOURCE ? "Pas encore prévue" : "" });
function postesHtml() {
  return '<h3>Les bureaux des agents</h3><ul class="postes">' + POSTES_MARKETING.map((def) => { const v = POSTES[def.id] || posteVide(def.id);
    return '<li><button type="button" data-poste="' + def.id + '"><i style="background:' + COULEURS_POSTES[def.id] + '"></i><span class="t"><b>' + def.nom + "</b><span>" + v.resume + "</span></span>" + puceAgent(v) + "</button></li>"; }).join("") + "</ul>";
}
function rendrePoste(p, id) {
  const def = POSTES_MARKETING.find((x) => x.id === id) || POSTES_MARKETING[0], v = POSTES[def.id] || posteVide(def.id);
  const lignesJ = (ls) => '<ul class="liste">' + ls.map((l) => '<li><span class="pt c-' + l[1] + '"></span><div class="t"><b>' + l[0] + "</b></div></li>").join("") + "</ul>";
  const kpis = (ks) => '<div class="kpis">' + ks.map((k) => '<div class="kpi"><span>' + k[0] + "</span><b>" + k[1] + "</b></div>").join("") + "</div>";
  panneau.innerHTML = '<header><div><p class="sur">Marketing · bureau de l\'agent</p><h2>' + def.nom + '</h2></div><button type="button" class="fermer" aria-label="Fermer et revenir à la vue d\'ensemble">✕</button></header>' +
    '<button type="button" class="retour-salle" data-poste="">← Toute la salle Marketing</button>' +
    '<p class="tournee">' + puceAgent(v) + (v.tournee ? '<span class="quand">Dernière tournée ' + v.tournee + "</span>" : "") + "</p>" +
    '<section class="journee"><h3>La journée</h3><p class="resume">' + v.resume + "</p>" + (v.faits.length ? lignesJ(v.faits) : "") + (v.chiffres.length ? kpis(v.chiffres) : "") + "</section>" +
    "<h3>Le bilan · 7 derniers jours</h3>" + (v.bilan.length ? kpis(v.bilan) : '<p class="mission">Pas encore de chiffres.</p>') +
    '<section class="journee"><h3>Ce qui t\'attend</h3>' + (v.attend.length ? lignesJ(v.attend) : '<p class="mission">Rien ne t\'attend.</p>') + "</section>" +
    "<h3>Prochaine tournée</h3>" + '<p class="mission">' + (v.prochaine || "Pas encore prévue") + "</p>" +
    '<a class="ouvrir" href="' + (v.lien || def.lien) + '">Ouvrir dans l\'admin</a>' +                     // SA sous-page (Marketing › Prospection, SEO, Réseaux)
    "<h3>Sa mission</h3>" + '<p class="mission">' + def.role + '</p><p class="limite">' + def.limite + "</p>";
  panneau.querySelector(".fermer").onclick = () => choisir(null);
}
/* La bulle « ❗ » au-dessus du bonhomme Prospection (RAPPEL_PROSPECTION) : un clic ouvre son panneau. Redessinée à chaque relecture
   des données, placée à chaque image au-dessus de sa tête (placerSignal, appelée par la boucle). */
const signal = document.createElement("button"); signal.type = "button"; signal.className = "signal"; signal.hidden = true; zoneEtq.appendChild(signal);
signal.onclick = () => choisir(parId.marketing, "prospection");
let signalVu = false;
function majSignal() {
  const r = RAPPEL_PROSPECTION; signalVu = !!(r && parId.marketing && ZONES_POSTES.some((z) => z.userData.poste === "prospection"));
  if (!signalVu) { signal.hidden = true; return; }
  signal.innerHTML = '<span class="signal-pt" aria-hidden="true">❗</span><span class="signal-txt">' + r.lignes.map((l) => "<span>" + l + "</span>").join("") + "</span>";
  signal.setAttribute("aria-label", "Agent Prospection : " + r.lignes.join(" ").replace(/<[^>]*>/g, "") + ". Ouvrir son bureau.");
}
majSignal();
const v3s = new THREE.Vector3();
function placerSignal(loin) {
  if (!signalVu) return;
  const z = ZONES_POSTES.find((q) => q.userData.poste === "prospection"); v3s.set(z.userData.x, 2.25, z.userData.z + 0.2).project(camera);
  const cache = loin || v3s.z > 1 || Math.abs(v3s.x) > 1.1 || Math.abs(v3s.y) > 1.1; if (signal.hidden !== cache) signal.hidden = cache;
  if (!cache) { signal.style.left = ((v3s.x * 0.5 + 0.5) * boite.clientWidth).toFixed(1) + "px"; signal.style.top = ((-v3s.y * 0.5 + 0.5) * boite.clientHeight).toFixed(1) + "px"; }
}
function ouvrirPoste(id) {
  const p = parId.marketing; if (!p) return;
  if (choisie !== p) { choisir(p, id); return; }
  posteChoisi = id || null; rendre(p); panneau.scrollTop = 0; if (posteChoisi) versPoste(posteChoisi); else versPiece(p);
}
function rendre(p) {
  if (p.id === "marketing" && posteChoisi) { rendrePoste(p, posteChoisi); return; }
  panneau.innerHTML = '<header><div><p class="sur">' + p.sur + "</p><h2>" + p.nom + '</h2></div><button type="button" class="fermer" aria-label="Fermer et revenir à la vue d\'ensemble">✕</button></header>' +
    '<span class="etat ' + p.etat + '"><span class="pt c-' + p.etat + '" style="width:8px;height:8px;border-radius:50%"></span>' + ETATS[p.etat] + (p.euro ? " · " + p.euro + " à aller chercher" : "") + "</span>" +
    ligneAgent(p) +
    '<div class="kpis">' + p.kpis.map((k) => '<div class="kpi"><span>' + k[0] + "</span><b>" + k[1] + "</b></div>").join("") + "</div>" +
    (p.id === "bureau" ? '<h3>Ta liste du jour</h3><div class="liste-jour">' + listeJourHtml(true) + "</div>" : "") +
    (p.id === "reunion" ? planning() : p.jauges ? jaugesHtml(p) : "<h3>" + p.titre + '</h3><ul class="liste">' + p.liste.map(ligne).join("") + "</ul>") +
    (p.id === "accueil" ? visiteursJourHtml(p) : "") +
    (p.id === "marketing" ? postesHtml() : "") +
    '<p class="conseil">' + p.conseil + "</p>" + (p.lien ? '<a class="ouvrir" href="' + p.lien + '">Ouvrir dans l\'admin</a>' : "") + ficheAgent(p);
  const redessiner = () => { const haut = panneau.scrollTop; rendre(p); panneau.scrollTop = haut; };
  panneau.querySelectorAll(".onglets button").forEach((b) => { b.onclick = () => { semaineVue = +b.dataset.s; rdvOuvert = null; redessiner(); }; });
  panneau.querySelectorAll(".rdv").forEach((b) => { b.onclick = () => { const i = +b.dataset.i; rdvOuvert = rdvOuvert === i ? null : i; redessiner(); }; });
  panneau.querySelectorAll("[data-confirmer]").forEach((b) => { b.onclick = () => { RDVS[+b.dataset.confirmer].confirme = true; majReunion(); pastilles(p); majInsigne(p); redessiner(); }; });   // confirmer : le créneau est tenu, l'agent n'attend plus
  const dv = panneau.querySelector("[data-visiteurs]"); if (dv) dv.onclick = () => { visiteursOuverts = !visiteursOuverts; redessiner(); };
  panneau.querySelector(".fermer").onclick = () => choisir(null);
  panneau.querySelector("button.agent").onclick = () => panneau.querySelector("#fiche-agent").scrollIntoView({ behavior: calme ? "auto" : "smooth", block: "start" });   // la ligne de l'agent mène à sa fiche de poste, plus bas
  const f = panneau.querySelector(".donner");
  if (f) f.onsubmit = (e) => {                                               // donner une tâche : elle entre en tête de la file de l'agent (dans la maquette, elle reste le temps de la visite)
    e.preventDefault(); const t = f.querySelector("input").value.trim(), a = p.agent; if (!t || a.etat === "creer") return;
    a.taches.unshift([propre(t), "Donnée par toi à l'instant", "attention", "en file"]);
    if (a.etat === "repos") { a.etat = "travail"; a.fait = "Vient de recevoir une tâche"; majInsigne(p); }
    const haut = panneau.scrollTop; rendre(p); panneau.scrollTop = haut; const champ = panneau.querySelector(".donner input"); if (champ) champ.focus();
  };
}
panneau.addEventListener("click", (e) => { if (e.target.closest(".liste-jour")) { clicListeJour(e); return; } const b = e.target.closest("button[data-piece]"); if (b) choisir(parId[b.dataset.piece]);
  const q = e.target.closest("button[data-poste]"); if (q) ouvrirPoste(q.dataset.poste); });

function choisir(p, poste) {
  choisie = p; posteChoisi = p && p.id === "marketing" && POSTES_MARKETING.some((x) => x.id === poste) ? poste : null;
  for (const q of PIECES) { q.bouton.setAttribute("aria-pressed", q === p ? "true" : "false"); q.etq.classList.toggle("choisie", q === p); }
  document.getElementById("priorites").hidden = !!p; document.getElementById("aide").hidden = !!p;
  if (!p) { panneau.hidden = true; versEnsemble(); return; }
  panneau.hidden = false; rendre(p); panneau.scrollTop = 0; if (posteChoisi) versPoste(posteChoisi); else versPiece(p);
}

/* ── Sur le site : les données se relisent chaque minute, tant que l'onglet est visible. Les chiffres, les pastilles, les priorités
   et la fiche ouverte suivent ; le nombre de personnes dans les pièces, lui, date de l'ouverture de la page. ── */
const heure = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
function dire(texte, classe) { const e = document.getElementById("exemple"); e.textContent = texte; e.className = "exemple " + classe; }
async function rafraichir() {
  if (document.visibilityState !== "visible") return;
  try { await lireDonnees(); } catch (e) { dire("Lecture impossible à " + heure(), "panne"); return; }
  for (const p of PIECES) pastilles(p); majPriorites(); majSignal(); for (const id of ["accompagnement", "reunion", "securite"]) if (parId[id]) majInsigne(parId[id]);
  majEcranSecurite();                                                        // le grand écran de la salle Sécurité suit l'état du jour
  if (choisie) { const haut = panneau.scrollTop; rendre(choisie); panneau.scrollTop = haut; }
  dire("En direct · " + heure(), "direct");
}
if (SOURCE) { dire("En direct · " + heure(), "direct"); setInterval(rafraichir, 60000); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rafraichir(); }); }
