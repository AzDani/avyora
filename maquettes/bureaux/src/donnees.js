/* Les bureaux sont faits pour l'ordinateur. Sur un téléphone ou une tablette, on n'ouvre pas la scène 3D (trop lourde, elle ferait
   ramer l'appareil) : aucun modèle n'est téléchargé, rien n'est dessiné, on affiche un mot à la place. (?force=1 pour essayer quand même.) */
const TELEPHONE = !/[?&]force=1/.test(location.search) && (/[?&]tel=1/.test(location.search) || Math.min(screen.width, screen.height) < 600 || (matchMedia("(pointer: coarse)").matches && matchMedia("(hover: none)").matches));
/* ───────────────────────── Maquette ou site ─────────────────────────
   Dans la maquette (l'artefact), tout ce qui suit est donné en EXEMPLE. Sur le site (/admin/bureaux), la page porte l'adresse des
   vraies données (data-source) : elles remplacent les exemples AVANT que l'étage se construise, et se relisent chaque minute.
   Si la lecture échoue à l'ouverture, les bureaux ne s'ouvrent pas : jamais d'exemple présenté comme du vrai. */
const APP = document.querySelector(".app"), SOURCE = APP.dataset.source || "";
/* Les cabines de la salle Marketing (prospection, seo, reseaux) : true = l'agent est construit et en service, son robot devient
   plein ; sinon un hologramme « à créer ». Lu dans les données du site (`cabines`) ; la maquette montre la prospection en service.
   `majCabines` est posé par gens.js (le robot), une fois la scène construite. */
let ACTIFS_CABINES = SOURCE ? {} : { prospection: true }, majCabines = null;
/* Les trois bureaux de la salle Marketing, cliquables un par un (le robot ou son bureau) : la journée de l'agent (sa dernière
   tournée), le bilan de la semaine, ce qui t'attend, la prochaine tournée. Sur le site : `agentsMarketing` des données (journal
   des agents, migration 0021). La maquette montre des EXEMPLES. `ZONES_POSTES` : les volumes invisibles que vise la souris (pieces.js). */
const POSTES_MARKETING = [   // `lien` : sa sous-page de l'admin (Marketing › Prospection, SEO, Réseaux), pour « Ouvrir dans l'admin »
  { id: "prospection", lien: "/admin/marketing/prospection", nom: "Agent Prospection", role: "Trouve des pros du bâtiment, leur écrit depuis contact@getavyora.fr, prépare des messages Instagram que tu envoies toi-même, et te remonte ceux qui répondent.", limite: "Rien ne part sans ton go. Un STOP, et plus jamais de message à cette personne, sur aucun canal." },
  { id: "seo", lien: "/admin/marketing/seo", nom: "Agent SEO", role: "Suit le classement Google (Search Console) et la santé des pages du site, et te propose quoi améliorer.", limite: "Il ne change rien sur le site sans ton go." },
  { id: "reseaux", lien: "/admin/marketing/reseaux", nom: "Agent Réseaux", role: "Préparera les Reels et les publications Instagram et TikTok.", limite: "Il ne publiera rien sans ton go." },
];
let POSTES = SOURCE ? {} : {
  prospection: { etat: "attend", resume: "12 réponses lues · 2 STOP · 20 e-mails préparés · envoyés à 10 h 05", tournee: "aujourd'hui à 8 h 00",
    faits: [["12 réponses lues dans contact@", "bon"], ["2 STOP enregistrés : plus jamais de message", "vide"], ["20 e-mails préparés · plombiers de Bordeaux", "bon"], ["Envoyés à 10 h 05, après ton go", "bon"], ["5 messages Instagram préparés", "attention"]],
    chiffres: [["Réponses lues", "12"], ["STOP", "2"], ["E-mails préparés", "20"]],
    bilan: [["Tournées", "5"], ["E-mails envoyés", "60"], ["Messages Instagram", "12"], ["Réponses", "9"], ["STOP", "3"], ["Rendez-vous", "1"]],
    attend: [["Plomberie Garonne · Intéressé · à rappeler", "attention"], ["5 messages Instagram à envoyer toi-même, puis « Marquer envoyé »", "attention"]], prochaine: "demain 8 h" },
  seo: { etat: "travail", resume: "Search Console relevée · 40 pages vérifiées · aucune hors de Google", tournee: "aujourd'hui à 7 h 30",
    faits: [["Search Console relevée (28 derniers jours)", "bon"], ["40 pages du sitemap vérifiées", "bon"], ["3 requêtes en page 2 : à pousser", "attention"]],
    chiffres: [["Pages vérifiées", "40"], ["Hors de Google", "0"]], bilan: [["Tournées", "6"], ["Clics · 28 jours", "12"], ["Position moyenne", "38,2"]],
    attend: [["Lire le rapport SEO et dire go", "attention"]], prochaine: "demain 7 h 30" },
  reseaux: { etat: "creer", resume: "À créer", tournee: null, faits: [], chiffres: [], bilan: [], attend: [], prochaine: "Quand l'agent sera créé" },
};
/* La bulle « ❗ » au-dessus du bonhomme Prospection : des e-mails de prospection attendent ton go (et des messages Instagram à
   envoyer à la main). Sur le site : `rappelProspection` des données, null = pas de bulle ; elle part d'elle-même à la relecture
   suivante (chaque minute) une fois les e-mails envoyés. `lignes` : une ou deux lignes de texte, déjà échappées. */
let RAPPEL_PROSPECTION = SOURCE ? null : { lignes: ["Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)", "+ 5 messages Instagram à envoyer"] };
const ZONES_POSTES = [];
const net = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));   // tout ce qui vient du site est du texte, jamais du HTML
/* ───────────────────────── Les pièces et leurs données d'EXEMPLE ───────────────────────── */
const ETATS = { critique: "À traiter maintenant", attention: "À surveiller", bon: "Tout est à jour", vide: "Pas encore en service" };
const PIECES = [
  { id: "accueil", nom: "Accueil", sur: "Visiteurs en direct", x0: -10, x1: 8, z0: 10, z1: 21, sol: 0xe6c79c, etat: "bon", nb: 7,
    kpis: [["En ce moment", "7"], ["Aujourd'hui", "212"], ["Inscrits du jour", "4"]],
    titre: "Où ils sont", liste: [["Estimation rénovation", "3 visiteurs", "bon", "en direct"], ["Plan 3D", "2 visiteurs", "bon", "en direct"], ["Prix par ville · Bordeaux", "1 visiteur", "bon", "en direct"], ["Accompagnement", "1 visiteur", "attention", "à convertir"]],
    visiteursJour: [{ qui: "Visiteur sans compte", lien: null, lieu: "Bordeaux, France", heures: "10:42 → 10:51", duree: "9 min", pages: "Accueil → Estimation rénovation → Inscription", plus: 0 },
      { qui: "marie.travaux", lien: null, lieu: "Lyon, France", heures: "09:15 → 09:40", duree: "25 min", pages: "Mes projets → Plan 2D & 3D", plus: 2 }, { qui: "Visiteur sans compte", lien: null, lieu: "Lieu inconnu", heures: "08:03", duree: "< 1 min", pages: "Prix par ville · Nantes", plus: 0 }],
    conseil: "Les visiteurs restent anonymes : tu vois les pages, jamais les personnes." },
  { id: "accompagnement", nom: "Bureau Accompagnement", sur: "Ce qui rapporte", x0: 8, x1: 16, z0: -2, z1: 8, sol: 0xd9b48a, etat: "critique", nb: 3, euro: "297 €",
    kpis: [["Rappels à faire", "3"], ["Avis à 99 €", "2"], ["Attente max", "3 j"]],
    titre: "À rappeler", liste: [["Julie M.", "Rappel demandé il y a 3 jours", "critique", "en retard"], ["Karim B.", "Avis avant achat · 99 €", "attention", "à appeler"], ["Sophie L.", "Relecture de devis", "attention", "à appeler"]],
    conseil: "Un rappel qui attend, c'est une vente qui refroidit. <b>Commence ici.</b>" },
  { id: "reunion", nom: "Salle de réunion", sur: "Le planning", x0: 8, x1: 14, z0: 15.6, z1: 20.3, sol: 0xd9c2a0, etat: "attention", nb: 0,
    kpis: [], titre: "Le planning", liste: [],
    conseil: "Un rendez-vous confirmé, c'est un accompagnement qui se tient : <b>réponds vite aux créneaux en attente.</b>" },
  { id: "projets", nom: "Salle des projets", sur: "Inscrits et estimations", x0: -8, x1: 6, z0: -15, z1: -5, sol: 0xdcb98e, etat: "bon", nb: 31,
    kpis: [["Inscrits", "148"], ["Estimations / 7 j", "31"], ["Sans « Tu es… »", "12"]],
    titre: "Cette semaine", liste: [["Rénovation rapide", "18 estimations", "bon", "en hausse"], ["Rénovation détaillée", "6 estimations", "bon", "stable"], ["Construction neuve", "7 estimations", "bon", "stable"]],
    conseil: "12 comptes n'ont pas encore dit s'ils sont particuliers ou pros." },
  { id: "plan", nom: "Studio Plan 2D & 3D", sur: "L'éditeur de plan", x0: 6, x1: 14, z0: -15, z1: -5, sol: 0xcfd6ee, etat: "attention", nb: 9,
    kpis: [["Plans dessinés", "54"], ["Cette semaine", "9"], ["Vers l'estimation", "3"]],
    titre: "Le parcours", liste: [["Plans commencés", "9 cette semaine", "bon", "ok"], ["Plans terminés", "5 cette semaine", "bon", "ok"], ["Estimés depuis le plan", "3 seulement", "attention", "faible"]],
    conseil: "Peu de plans vont jusqu'à l'estimation : <b>c'est le passage à améliorer.</b>" },
  { id: "attente", nom: "Salle d'attente artisans", sur: "Candidatures", x0: -22, x1: -14, z0: -2, z1: 8, sol: 0xe9d7b5, etat: "critique", nb: 4,
    kpis: [["À examiner", "4"], ["À compléter", "2"], ["Attente max", "6 j"]],
    titre: "Ils attendent ta réponse", liste: [["Maçonnerie Durand", "Gironde · depuis 6 jours", "critique", "à appeler"], ["Élec Martin", "Landes · depuis 4 jours", "attention", "à examiner"], ["Toitures Roy", "Gironde · depuis 2 jours", "attention", "à examiner"], ["Plomberie Faure", "Dordogne · depuis 1 jour", "bon", "nouveau"]],
    conseil: "Un artisan qui attend une semaine va s'inscrire ailleurs." },
  { id: "atelier", nom: "Atelier du réseau", sur: "Artisans validés", x0: -14, x1: -2, z0: -2, z1: 8, sol: 0xd6ad82, etat: "attention", nb: 9,
    kpis: [["Validés", "9"], ["Masqués", "1"], ["Décennales à refaire", "1"]],
    titre: "À surveiller", liste: [["Carrelage Petit", "Décennale expire dans 18 jours", "attention", "à relancer"], ["DLC TRAVAUX", "Masqué du réseau", "vide", "masqué"], ["7 autres artisans", "Dossier à jour", "bon", "ok"]],
    conseil: "Plus d'artisans par département = plus de demandes de devis satisfaites." },
  { id: "devis", nom: "Salle des devis", sur: "Clients et artisans", x0: -2, x1: 8, z0: -2, z1: 8, sol: 0xdfc19a, etat: "attention", nb: 5,
    kpis: [["Demandes en cours", "5"], ["Sans réponse", "2"], ["Avis à modérer", "1"]],
    titre: "En ce moment", liste: [["Rénovation · Bordeaux", "2 artisans sans réponse depuis 4 jours", "attention", "à relancer"], ["Avis de Marc T.", "En attente de ta validation", "attention", "à publier"], ["Extension · Mérignac", "Devis reçu, signature en cours", "bon", "ok"]],
    conseil: "Un avis publié rassure le prochain client : valide-les vite." },
  { id: "bureau", nom: "Ton bureau", sur: "Daniel", x0: 16, x1: 22, z0: -2, z1: 8, sol: 0xc9b6f0, etat: "attention", nb: 8,
    kpis: [["À faire", "8"], ["Qui rapportent", "3"], ["En retard", "1"]],
    titre: "Ta liste, triée par ce qui rapporte", liste: [["Rappeler 3 demandes", "Accompagnement · jusqu'à 297 €", "critique", "1"], ["Examiner 4 candidatures", "Salle d'attente artisans", "attention", "2"], ["Publier 1 avis", "Salle des devis", "attention", "3"], ["Relancer 1 décennale", "Atelier du réseau", "bon", "4"]],
    conseil: "Tu commences par le haut de la liste, tu descends." },
  { id: "marketing", nom: "Marketing", sur: "Agents IA", x0: -22, x1: -8, z0: -15, z1: -5, sol: 0xd9d2f2, etat: "attention", nb: 2,
    kpis: [["Agents actifs", "1"], ["E-mails envoyés", "20"], ["Réponses", "3"]],
    titre: "Une cabine par agent", liste: [["Agent Prospection", "20 e-mails envoyés · 3 réponses", "attention", "à traiter"], ["Agent SEO", "Pages et positions Google", "vide", "à créer"], ["Agent Réseaux", "Reels et publications", "vide", "à créer"]],
    conseil: "2 prospects ont répondu : rappelle-les tant que c'est chaud." },
  { id: "caisse", nom: "Comptabilité", sur: "Entrées et charges", x0: 8, x1: 14, z0: 10, z1: 15.6, sol: 0xd2e6d6, etat: "attention", nb: 2,
    kpis: [["Entrées du mois", "198 €"], ["Charges fixes", "226 €"], ["Résultat", "− 28 €"]],
    titre: "Ce mois-ci", liste: [["Entrées · Stripe", "2 avis avant achat · 198 €", "bon", "encaissé"], ["Abonnement Claude", "Charge fixe · 180 € par mois", "vide", "payé"], ["Vercel et Supabase", "Hébergement et base · 45 € par mois", "vide", "payé"], ["Nom de domaine", "12 € par an · se renouvelle en juillet", "vide", "payé"], ["Abonnements Pro", "Bêta gratuite jusqu'au 31 décembre", "vide", "en attente"]],
    conseil: "Les charges dépassent encore les entrées : <b>il faut 3 accompagnements par mois pour couvrir les frais.</b>" },
  { id: "archives", nom: "Archives", sur: "Tout l'historique", x0: 14, x1: 22, z0: -15, z1: -5, sol: 0xc8c2b6, etat: "bon", nb: 489,
    kpis: [["Estimations", "412"], ["Demandes de devis", "23"], ["Plans", "54"]],
    titre: "Les rayons", liste: [["Estimations rénovation", "301 dossiers", "bon", "classé"], ["Estimations neuf", "111 dossiers", "bon", "classé"], ["Demandes de devis", "23 dossiers", "bon", "classé"], ["Plans", "54 dossiers", "bon", "classé"]],
    conseil: "Chaque dossier rouvre la vraie fiche dans l'admin." },
  { id: "serveurs", nom: "Salle des serveurs", sur: "Vercel et Supabase", x0: 15.6, x1: 22.7, z0: 10, z1: 15.6, sol: 0xc9ccd4, etat: "bon", nb: 31,
    kpis: [["Photos et fichiers", "31 %"], ["Base de données", "24 %"], ["Comptes actifs ce mois", "0 %"]],
    titre: "Supabase gratuit · Vercel gratuit", liste: [],
    jauges: [{ hote: "Supabase", nom: "Photos et fichiers", part: 0.31, texte: "312 Mo sur 1 Go · 418 fichiers" }, { hote: "Supabase", nom: "Base de données", part: 0.24, texte: "120 Mo sur 500 Mo" },
      { hote: "Supabase", nom: "Comptes actifs ce mois", part: 0.003, texte: "148 sur 50 000 · connectés depuis 30 jours" }, { hote: "Supabase", nom: "Données envoyées", part: null, texte: "Limite 5 Go par mois · clé d'accès à créer" },
      { hote: "Vercel", nom: "Données envoyées", part: null, texte: "Limite 100 Go par mois · clé d'accès à créer" }],
    conseil: "Vercel gratuit interdit l'usage commercial : AVYORA vend, le passage en Pro est à faire même si les jauges sont vertes." },
  { id: "claude", nom: "Salle Claude Code", sur: "Limites et crédits", x0: 15.6, x1: 22.7, z0: 15.6, z1: 20.3, sol: 0x968878, etat: "attention", nb: 67,
    kpis: [["Fenêtre de 5 h", "5 %"], ["Semaine · Fable", "67 %"], ["Crédits API du mois", "0,42 $"]],
    titre: "Forfait Max · API Claude", liste: [],
    jauges: [{ hote: "Claude Code", nom: "Fenêtre de 5 h", part: 0.05, texte: "5 % utilisés · se libère dans 1 h 04 · relevé il y a 12 min" }, { hote: "Claude Code", nom: "Semaine · tous modèles", part: 0.38, texte: "38 % utilisés · repart le mer. 3 déc." },
      { hote: "Claude Code", nom: "Semaine · Fable", part: 0.67, texte: "67 % utilisés · repart le mer. 3 déc." }, { hote: "API Claude", nom: "Crédits du mois", part: 0.0042, texte: "0,42 $ sur 100 $ · 6 appels des agents" },
      { hote: "API Claude", nom: "Clé du site", part: null, mot: "372 j", texte: "Expire le 4 décembre 2027 · à renouveler dans la console Anthropic" }],
    conseil: "Les jauges passent à l'orange à 60 % et au rouge à 85 %. Les crédits API se comptent appel par appel, au tarif officiel." },
  { id: "securite", nom: "Salle Sécurité", sur: "Journal de sécurité", x0: -22, x1: -10, z0: 16, z1: 20.3, sol: 0x3d424d, etat: "bon", nb: 0,   // (l'aile gauche, derrière le palier des ascenseurs)
    kpis: [["Alertes", "0"], ["Mots de passe ratés", "2"], ["Événements surveillés", "37"]],
    titre: "Dernières 24 h : rien d'anormal", liste: [["Connexions", "14 réussies · 2 ratées", "bon", "normal"], ["Inscriptions", "4 nouvelles", "bon", "normal"], ["Admin", "Aucune tentative", "bon", "fermé"], ["Barème des prix", "9 chargements", "bon", "normal"]],
    conseil: "La Sentinelle ne voit pas les attaques arrêtées avant le site (Vercel) ni les appels directs au service de connexion de Supabase." },
];
/* « Où mettre ton énergie aujourd'hui » : la liste du jour de Daniel (sur le site : `listeJour` des données, lib/bureaux/liste-du-jour.ts).
   Une ligne = { texte, agent (préfixe discret ou null), lien (page de l'admin ou null), piece, poste (bureau d'agent ou null), etat,
   routine ({ cle, cochable } ou null) }. Le bloc en montre `plafond`, puis « + N autres » ; le panneau du bureau montre tout.
   `ROUTINE` : l'adresse où cocher la routine (data-routine) ; sans elle (maquette, page d'essai), la case ne fait que masquer la ligne. */
const ROUTINE = APP.dataset.routine || "";
const ligneJ = (texte, piece, lien, x) => Object.assign({ texte, agent: null, lien, piece, poste: null, etat: "attention", routine: null }, x || {});
let LISTE_JOUR = SOURCE ? { lignes: [], plafond: 8 } : { plafond: 8, lignes: [
  ligneJ("Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)", "marketing", "/admin/marketing/prospection", { poste: "prospection" }),
  ligneJ("Rappeler 2 prospects intéressés", "marketing", "/admin/marketing/prospection", { poste: "prospection" }),
  ligneJ("4 artisans à valider", "attente", "/admin/artisans"),
  ligneJ("1 avis client à valider", "devis", "/admin/avis"),
  ligneJ("5 messages Instagram à envoyer toi-même, puis « Marquer envoyé »", "marketing", "/admin/marketing/prospection", { agent: "Prospection", poste: "prospection" }),
  ligneJ("Lire le rapport SEO et dire go", "marketing", "/admin/marketing/seo", { agent: "SEO", poste: "seo" }),
  ligneJ("Répondre aux commentaires et messages sur tes réseaux (15 min)", "bureau", null, { etat: "bon", routine: { cle: "reseaux-15min", cochable: true } }),
] };
let toutTelephone = false;                                                   // sur un téléphone : « + N autres » déplie la liste
const ICONES = {
  accueil: "M3 13V7l5-4 5 4v6M6.5 13V9.5h3V13", accompagnement: "M3 9a5 5 0 0 1 10 0M3 9v2.5h2V9M13 9v2.5h-2V9M11 11.5c0 1.2-1.2 2-3 2",
  projets: "M2.5 4.5h4l1.2 1.5h5.8v6.5h-11z", plan: "M2.5 2.5h11v11h-11zM2.5 8h5V2.5M7.5 8v5.5M10 8h3.5",
  attente: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM8 5v3.2l2 1.3", atelier: "M3 11.5h10M4 11.5a4 4 0 0 1 8 0M8 5V3.5M5.2 6.2l-1-1M10.8 6.2l1-1",
  devis: "M4 1.8h5.2L12.5 5v9.2H4V1.8ZM9 1.8V5h3.5M6.2 8.2h4.1M6.2 10.8h4.1", bureau: "M8 8a2.6 2.6 0 1 0 0-5.2A2.6 2.6 0 0 0 8 8ZM3 13.5a5 5 0 0 1 10 0",
  marketing: "M3 10V6l7-3v10l-7-3ZM10 6.2c1.6.3 2.6 1 2.6 1.8s-1 1.5-2.6 1.8M5 10.5V13", caisse: "M2.5 5h11v7h-11zM2.5 7.5h11M5 10h2",
  archives: "M3 3h10v3H3zM3.8 6v7h8.4V6M6.5 8.5h3", claude: "M2.5 3.5h11v9h-11zM4.8 6.4l2 1.6-2 1.6M8.2 10h3", serveurs: "M3 2.5h10v4.5H3zM3 9h10v4.5H3zM5.3 4.75h.01M5.3 11.25h.01M8 4.75h3M8 11.25h3", reunion: "M3 4h10v9.5H3zM3 7h10M5.5 2.5v3M10.5 2.5v3M5.6 9.6h1.6M8.8 9.6h1.6",
  securite: "M8 1.8l5 1.9v3.9c0 3.1-2 5.5-5 6.6-3-1.1-5-3.5-5-6.6V3.7L8 1.8ZM5.8 8.1l1.6 1.6 2.9-3.1",
};
const parId = Object.fromEntries(PIECES.map((p) => [p.id, p]));

/* ───────────────────────── Les agents IA : un par pièce, chacun sa mission (données d'EXEMPLE) ─────────────────────────
   Le manager de tous les agents, c'est Daniel : « Ton bureau » n'a donc pas d'agent, il affiche le tableau de bord de l'équipe.
   etat : travail (il a du travail en cours) · attend (il a fini sa part, il attend ta décision) · repos (rien à faire) · creer (pas encore construit).
   Une tâche : [quoi, détail, couleur de la pastille, où elle en est]. */
const ETATS_AGENT = { travail: ["Au travail", "bon", "au travail"], attend: ["T'attend", "attention", "t'attendent"], repos: ["Au repos", "vide", "au repos"], creer: ["À créer", "vide", "à créer"] };   // [pastille, couleur, mot du bilan]
const AGENTS = {
  accueil: { nom: "Agent Accueil", role: "Regarde qui entre, d'où il vient et à quelle page il repart.", etat: "travail", fait: "Compte les visiteurs en direct",
    taches: [["Résumé du trafic du jour", "Envoyé chaque soir sur ton bureau", "bon", "prévu 19 h"], ["Page qui fait partir", "Prix par ville · Bordeaux : 1 visiteur sur 2 s'en va", "attention", "à regarder"], ["Alerte de pic", "Te prévient si le trafic double", "vide", "en veille"]],
    limite: "Il observe. Il ne contacte personne et ne voit jamais qui est le visiteur." },
  accompagnement: { nom: "Agent Rappels", role: "Avant l'appel, il prépare la fiche du client. Après, il écrit le compte rendu depuis l'enregistrement et l'envoie par e-mail.", etat: "attend", fait: "3 fiches prêtes, 1 compte rendu à relire",
    taches: [["Fiche de Julie M.", "Son projet, son estimation, sa question", "critique", "prête · à appeler"], ["Fiche de Karim B.", "Avis avant achat · 99 €", "attention", "prête"], ["Fiche de Sophie L.", "Relecture de devis", "attention", "prête"],
      ["Compte rendu · appel de Thomas R.", "Écrit depuis l'enregistrement · à relire", "attention", "t'attend"], ["Compte rendu · appel de Léa D.", "Ce qu'on s'est dit, ce qu'il lui reste à faire", "bon", "envoyé par e-mail"]],
    limite: "C'est toi qui appelles. Le client est prévenu que l'appel est enregistré, et le compte rendu part après ta relecture." },
  reunion: { nom: "Agent Agenda", role: "Ton secrétaire : il cale les rendez-vous, envoie les rappels et prépare chaque appel.", etat: "travail", fait: "", taches: [],
    fixes: [["Rappel au client", "Un e-mail la veille de chaque rendez-vous", "bon", "en cours"], ["Fiche avant l'appel", "Demandée à l'Agent Rappels pour chaque rendez-vous", "bon", "en cours"], ["Après l'appel", "Transmet l'enregistrement pour le compte rendu", "vide", "en veille"]],
    limite: "Il propose des créneaux dans tes disponibilités, à ton heure à toi. Il ne déplace et n'annule aucun rendez-vous sans toi." },
  projets: { nom: "Agent Projets", role: "Suit les inscrits et leurs estimations, repère ceux qui s'arrêtent en route.", etat: "travail", fait: "Classe les 31 estimations de la semaine",
    taches: [["Classer les estimations", "31 cette semaine, par type de projet", "bon", "en cours"], ["Comptes sans « Tu es… »", "12 comptes · message de relance rédigé", "attention", "attend ton accord"], ["Estimations abandonnées", "Te signale celles arrêtées à la dernière étape", "vide", "en veille"]],
    limite: "Aucun e-mail ne part sans ton accord sur le texte." },
  plan: { nom: "Agent Plans", role: "Te prévient à chaque nouveau plan et aide ceux qui bloquent à aller jusqu'à l'estimation.", etat: "travail", fait: "Surveille 9 plans en cours",
    taches: [["Nouveaux plans", "9 cette semaine · un mot sur ton bureau à chaque plan terminé", "bon", "en cours"], ["Plans arrêtés en route", "4 plans sans visite depuis 3 jours", "attention", "à relancer"], ["Du plan à l'estimation", "3 sur 9 seulement : il cherche où ça coince", "attention", "en cours"]],
    limite: "Il ne touche jamais au plan d'un utilisateur." },
  attente: { nom: "Agent Candidatures", role: "Contrôle chaque dossier d'artisan avant qu'il arrive sur ton bureau.", etat: "attend", fait: "2 dossiers contrôlés, prêts pour toi",
    taches: [["Maçonnerie Durand", "SIRET et décennale vérifiés", "critique", "attend ta décision"], ["Toitures Roy", "Dossier complet", "attention", "attend ta décision"], ["Élec Martin", "Attestation illisible · pièce redemandée", "attention", "en cours"], ["Plomberie Faure", "Contrôle du SIRET", "bon", "en cours"]],
    limite: "La validation reste à toi : il ne valide et ne refuse jamais seul." },
  atelier: { nom: "Agent Réseau", role: "Veille sur les artisans validés : décennales, fiches, réponses aux clients.", etat: "travail", fait: "Relance 1 décennale qui expire",
    taches: [["Carrelage Petit", "Décennale à refaire · relance envoyée", "attention", "en cours"], ["Fiches sans photo", "2 artisans à relancer", "bon", "en cours"], ["Départements vides", "Landes : 1 seul artisan", "attention", "à signaler"]],
    limite: "Il ne masque et ne retire aucun artisan sans toi." },
  devis: { nom: "Agent Devis", role: "Suit chaque demande de devis jusqu'à la réponse de l'artisan, et trie les avis.", etat: "attend", fait: "1 avis trié, prêt à publier",
    taches: [["Avis de Marc T.", "Rien à signaler dans le texte", "attention", "attend ta décision"], ["Rénovation · Bordeaux", "2 artisans relancés", "attention", "en cours"], ["Extension · Mérignac", "Suit la signature du devis", "bon", "en cours"]],
    limite: "Il ne publie aucun avis et ne choisit pas l'artisan à la place du client." },
  marketing: { nom: "Agent Prospection", role: "Trouve des pros du bâtiment, leur écrit depuis contact@getavyora.fr, et te remonte ceux qui répondent.", etat: "attend", fait: "2 réponses à traiter",
    taches: [["Plomberie Garonne", "Paul · Intéressé · Mérignac", "attention", "t'attend"], ["Agence Les Chartrons", "A répondu · Bordeaux", "attention", "t'attend"], ["4 relances dues", "Sans réponse depuis 7 jours", "attention", "à relancer"], ["1 STOP à respecter", "Plus jamais d'e-mail à ces adresses", "vide", "respecté"], ["Dernier lot · 28 novembre", "20 prospects dans ce lot", "vide", "fait"]],
    fixes: [["Préparer les e-mails du matin", "Pros du bâtiment, par métier et par ville", "vide", "en veille"], ["Relancer sans réponse", "Une seule relance, 7 jours après", "vide", "en veille"], ["Te remonter les réponses", "Chaque réponse arrive sur ton bureau", "vide", "en veille"]],
    limite: "Il prépare les e-mails chaque matin ; rien ne part sans ton go. Un STOP, et il n'écrit plus jamais à cette personne." },
  caisse: { nom: "Agent Comptable", role: "Relie Stripe et tes charges fixes pour te dire chaque mois ce qu'il reste.", etat: "travail", fait: "Tient les comptes du mois",
    taches: [["Entrées Stripe", "2 paiements rapprochés · 198 €", "bon", "fait"], ["Charges fixes du mois", "Claude, Vercel, Supabase, nom de domaine · 226 €", "attention", "en cours"], ["Renouvellements", "Te prévient un mois avant chaque échéance", "vide", "en veille"], ["Paiement échoué", "Te prévient tout de suite", "vide", "en veille"], ["Bilan du mois", "Entrées, charges, résultat · sur ton bureau le 1er", "vide", "prévu le 1er"]],
    limite: "Il lit Stripe et tes factures. Il ne paie, n'encaisse et ne rembourse rien." },
  serveurs: { nom: "Agent Serveurs", role: "Surveille les limites de Vercel et de Supabase, et te prévient avant qu'une fonction du site s'arrête.", etat: "travail", fait: "Surveille 5 jauges",
    taches: [["Relever les jauges", "Fichiers, base, comptes actifs · toutes les 10 minutes", "bon", "en cours"], ["Alerte à 85 %", "Passe en tête de tes priorités", "vide", "en veille"], ["Données envoyées", "Attend les clés d'accès de Vercel et de Supabase", "vide", "à brancher"]],
    fixes: [["Relever les jauges", "Fichiers, base, comptes actifs · toutes les 10 minutes", "bon", "en cours"], ["Alerte à 85 %", "Passe en tête de tes priorités", "vide", "en veille"]],
    limite: "Il lit les compteurs. Il ne change jamais d'abonnement et ne paie rien." },
  claude: { nom: "Agent Compteur", role: "Relève tes limites Claude Code et compte ce que les agents du site dépensent, pour qu'aucun quota ne déborde.", etat: "travail", fait: "Relève les limites toutes les heures",
    taches: [["Relever les limites", "5 h, semaine, semaine Fable · toutes les heures", "bon", "en cours"], ["Compter les crédits API", "Chaque appel des agents, au tarif officiel", "bon", "en cours"], ["Alerte à 85 %", "Passe en tête de tes priorités", "vide", "en veille"]],
    fixes: [["Relever les limites", "5 h, semaine, semaine Fable · toutes les heures", "bon", "en cours"], ["Compter les crédits API", "Chaque appel des agents, au tarif officiel", "bon", "en cours"], ["Alerte à 85 % · clé à renouveler", "Passe en tête de tes priorités", "vide", "en veille"]],
    limite: "Il lit les compteurs. Il ne change jamais de forfait et ne paie rien." },
  archives: { nom: "Agent Archives", role: "Range chaque dossier et le retrouve quand tu le demandes.", etat: "repos", fait: "Rien à faire : tout est classé",
    taches: [["Classement", "489 dossiers rangés", "bon", "fait"], ["Résumé de la semaine", "Les chiffres des sept derniers jours", "vide", "prévu lundi"]],
    limite: "Il ne supprime jamais rien." },
  securite: { nom: "Agent Sentinelle", role: "Surveille le journal de sécurité du site : mots de passe devinés en série, tentatives sur l'admin, copie du barème, inscriptions de robots, connexion à ton compte depuis une nouvelle adresse.", etat: "travail", fait: "Surveille les connexions, l'admin et le barème",
    taches: [["Rien d'anormal ces dernières 24 h", "37 événements relus", "bon", "calme"], ["Mots de passe devinés en série", "2 essais ratés aujourd'hui, rien de suspect", "vide", "en veille"], ["Copie du barème", "Aucun compte ne charge les prix en boucle", "vide", "en veille"]],
    fixes: [["Relire le journal de sécurité", "Connexions, admin, barème, inscriptions · chaque minute", "bon", "en cours"], ["Alerte", "Passe en tête de tes priorités dès qu'il voit quelque chose", "vide", "en veille"]],
    limite: "Ne bloque personne et ne change aucun réglage seul : il te prévient, c'est toi qui décides." },
};
for (const p of PIECES) p.agent = AGENTS[p.id] || null;

/* ───────────────────────── Le planning des rendez-vous d'accompagnement (EXEMPLE) ─────────────────────────
   Deux semaines : celle en cours et la suivante, calées sur la date du jour. j = nombre de jours depuis le lundi de cette semaine.
   Un rendez-vous passé est « fait » (son compte rendu est envoyé, ou à relire) ; un rendez-vous à venir est confirmé ou à confirmer. */
const RDVS = [
  { j: 0, h: "15:00", qui: "Léa D.", quoi: "Avis avant achat", mode: "par téléphone", sujet: "Maison de 1975 à Pessac : elle hésite à cause de la toiture.", confirme: true, cr: "envoye" },
  { j: 2, h: "14:30", qui: "Thomas R.", quoi: "Relecture de devis", mode: "en visio", sujet: "Deux devis de salle de bains à comparer.", confirme: true },
  { j: 4, h: "16:00", qui: "Karim B.", quoi: "Avis avant achat", mode: "par téléphone", sujet: "Appartement à rénover à Bordeaux, il visite samedi.", confirme: true },
  { j: 7, h: "17:30", qui: "Sophie L.", quoi: "Relecture de devis", mode: "par téléphone", sujet: "Devis d'extension : elle veut savoir si le prix est cohérent.", confirme: true },
  { j: 8, h: "18:00", qui: "Nadia P.", quoi: "Avis avant achat", mode: "en visio", sujet: "Premier achat locatif, budget travaux à cadrer.", confirme: false },
  { j: 10, h: "14:00", qui: "Hugo et Clara V.", quoi: "Point projet", mode: "en visio", sujet: "Rénovation complète en cours : point d'étape.", confirme: true },
  { j: 11, h: "19:00", qui: "Marc T.", quoi: "Avis avant achat", mode: "par téléphone", sujet: "Longère à rénover, gros doute sur l'électricité.", confirme: false },
];
const LUNDI = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; })();
const jourDu = (n) => { const d = new Date(LUNDI); d.setDate(d.getDate() + n); return d; };
/* Les heures des rendez-vous sont des heures de FRANCE (celles du client). instantParis rend le vrai instant d'une heure de Paris,
   quel que soit le fuseau de l'ordinateur ; heureIci en tire l'heure chez toi, pour afficher les deux côte à côte. */
const fmtParis = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function instantParis(y, m, d, h, mn) {
  const vise = Date.UTC(y, m, d, h, mn); let t = vise;
  for (let i = 0; i < 2; i++) { const o = {}; for (const p of fmtParis.formatToParts(new Date(t))) o[p.type] = +p.value; t += vise - Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute); }
  return new Date(t);
}
const quand = (r) => { const d = jourDu(r.j), hm = r.h.split(":"); return instantParis(d.getFullYear(), d.getMonth(), d.getDate(), +hm[0], +hm[1]); };
function heureIci(r) {                                                       // { h: "10:00", jour: "" | "la veille" | "le lendemain" } ; null si ton heure est celle de la France
  const t = quand(r), d = jourDu(r.j), h = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0"), meme = t.getDate() === d.getDate();
  return h === r.h && meme ? null : { h, jour: meme ? "" : t < d ? "la veille" : "le lendemain" };
}
const passe = (r) => quand(r) < new Date();
/* [couleur de la pastille, mot de la pastille, état du compte rendu] */
const etatRdv = (r) => passe(r) ? (r.cr === "envoye" ? ["vide", "fait", "Envoyé au client par e-mail"] : r.cr === "aucun" ? ["vide", "passé", "Pas encore de compte rendu"] : ["attention", "à relire", "Écrit depuis l'enregistrement, il attend ta relecture"])
  : r.confirme ? ["bon", "confirmé", "Écrit après l'appel"] : ["attention", "à confirmer", "Écrit après l'appel"];
/* Tout ce qui se déduit du planning : les chiffres de la pièce, son état, et le travail de l'agent */
function majReunion() {
  const p = parId.reunion, a = p.agent, attente = RDVS.filter((r) => !passe(r) && !r.confirme), s0 = RDVS.filter((r) => r.j < 7).length;
  p.nb = s0; p.kpis = [["Cette semaine", String(s0)], ["Semaine prochaine", String(RDVS.length - s0)], ["À confirmer", String(attente.length)]];
  p.etat = attente.length ? "attention" : "bon";
  a.etat = attente.length ? "attend" : "travail"; a.fait = attente.length ? attente.length + (attente.length > 1 ? " créneaux" : " créneau") + " à confirmer" : "Planning à jour, rappels programmés";
  a.taches = a.taches.filter((t) => t[3] === "en file").concat(attente.length ? [["Créneaux à confirmer", attente.map((r) => r.qui).join(", "), "attention", "t'attend"]] : [], a.fixes);
}
/* Les vraies données du site : le contenu de chaque pièce, les priorités. Les agents n'existent pas encore : tous « à créer ».
   Chaque texte est échappé ici, une fois pour toutes ; `brut` garde les textes d'origine pour les tableaux dessinés dans la 3D. */
function appliquerDonnees(d) {
  for (const p of PIECES) {
    const v = d && d.pieces && d.pieces[p.id]; if (!v) continue;
    const liste = Array.isArray(v.liste) ? v.liste : [];
    p.etat = ETATS[v.etat] ? v.etat : "vide"; p.nb = +v.nb || 0; p.euro = null; p.foule = Math.max(0, +v.gens || 0);   // (pas « p.gens » : les déplacements y rangent la LISTE des personnes de la pièce)
    p.kpis = (v.kpis || []).map((k) => [net(k[0]), net(k[1])]); p.titre = net(v.titre); p.conseil = net(v.conseil);
    p.liste = liste.map((l) => [net(l[0]), net(l[1]), ETATS[l[2]] ? l[2] : "vide", net(l[3])]); p.brut = liste.map((l) => [String(l[0]), String(l[1]), ETATS[l[2]] ? l[2] : "vide", String(l[3])]);
    p.jauges = Array.isArray(v.jauges) ? v.jauges.map((j) => ({ hote: net(j.hote), nom: net(j.nom), texte: net(j.texte), mot: j.mot ? net(j.mot) : null, brut: [String(j.hote), String(j.nom), String(j.texte), j.mot ? String(j.mot) : ""], part: typeof j.part === "number" && isFinite(j.part) ? Math.max(0, j.part) : null })) : p.jauges;
    p.lien = typeof v.lien === "string" && /^\/admin(\/[a-z-]+)*$/.test(v.lien) ? v.lien : null;
    if (p.id === "accueil") p.visiteursJour = Array.isArray(v.visiteursJour) ? v.visiteursJour.slice(0, 150).map((x) => ({ qui: net(x.qui), lieu: net(x.lieu), heures: net(x.heures), duree: net(x.duree || ""), pages: net(x.pages), plus: Math.max(0, +x.plus || 0),
      lien: typeof x.lien === "string" && /^\/admin\/inscrits\/[0-9a-f-]{36}$/.test(x.lien) ? x.lien : null })) : null;   // les visiteurs du jour (null = historique illisible)
  }
  if (d && Array.isArray(d.rdvs)) { RDVS.length = 0; for (const r of d.rdvs) RDVS.push({ j: +r.j || 0, h: /^\d\d:\d\d$/.test(r.h) ? r.h : "00:00", qui: net(r.qui), quoi: net(r.quoi), mode: net(r.mode), sujet: net(r.sujet), confirme: !!r.confirme, cr: r.cr === "envoye" || r.cr === "a_relire" ? r.cr : "aucun" }); }
  if (d && d.agents && typeof d.agents === "object") for (const id of Object.keys(d.agents)) {          // les agents qui travaillent déjà pour de vrai
    const p = parId[id], v = d.agents[id]; if (!p || !p.agent || !v || !ETATS_AGENT[v.etat]) continue;
    p.agent.etat = v.etat; p.agent.fait = net(v.fait); p.agent.taches = (Array.isArray(v.taches) ? v.taches : []).map((l) => [net(l[0]), net(l[1]), ETATS[l[2]] ? l[2] : "vide", net(l[3])]);
  }
  if (d && d.agentsMarketing && typeof d.agentsMarketing === "object") for (const def of POSTES_MARKETING) {   // les trois bureaux de la salle Marketing
    const v = d.agentsMarketing[def.id]; if (!v || typeof v !== "object") { delete POSTES[def.id]; continue; }
    const lignes = (ls) => (Array.isArray(ls) ? ls : []).slice(0, 12).map((l) => [net(l[0]), ETATS[l[1]] ? l[1] : "vide"]);
    const paires = (ls) => (Array.isArray(ls) ? ls : []).slice(0, 8).map((k) => [net(k[0]), net(k[1])]);
    POSTES[def.id] = { etat: ETATS_AGENT[v.etat] ? v.etat : "repos", resume: net(v.resume), tournee: v.tournee ? net(v.tournee) : null, faits: lignes(v.faits), chiffres: paires(v.chiffres), bilan: paires(v.bilan), attend: lignes(v.attend), prochaine: net(v.prochaine),
      lien: typeof v.lien === "string" && /^\/admin(\/[a-z-]+)*$/.test(v.lien) ? v.lien : null };
  }
  if (d) { const r = d.rappelProspection, ls = r && typeof r === "object" && Array.isArray(r.lignes) ? r.lignes.slice(0, 2).map(net).filter(Boolean) : [];
    RAPPEL_PROSPECTION = ls.length ? { lignes: ls } : null; }                                                // pas de bulle si rien n'attend (ou si la donnée manque)
  if (d && d.cabines && typeof d.cabines === "object") { ACTIFS_CABINES = { prospection: d.cabines.prospection === true, seo: d.cabines.seo === true, reseaux: d.cabines.reseaux === true }; if (majCabines) majCabines(ACTIFS_CABINES); }
  if (d && d.listeJour && Array.isArray(d.listeJour.lignes)) {                                             // la liste du jour : du texte, des liens de l'admin seulement
    const lien = (l) => (typeof l === "string" && /^\/admin(\/[a-z-]+)*$/.test(l) ? l : null);
    LISTE_JOUR = { plafond: Math.min(20, Math.max(1, +d.listeJour.plafond || 8)), lignes: d.listeJour.lignes.filter((l) => l && typeof l === "object" && parId[l.piece]).slice(0, 60).map((l) => ({
      texte: net(l.texte), agent: l.agent ? net(l.agent) : null, lien: lien(l.lien), piece: l.piece, poste: POSTES_MARKETING.some((x) => x.id === l.poste) ? l.poste : null, etat: ETATS[l.etat] ? l.etat : "vide",
      routine: l.routine && typeof l.routine.cle === "string" && /^[a-z0-9-]{1,40}$/.test(l.routine.cle) ? { cle: l.routine.cle, cochable: l.routine.cochable === true } : null })) };
  }
}
async function lireDonnees() {
  if (!SOURCE) return false;
  const r = await fetch(SOURCE, { credentials: "same-origin", cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "cette page est réservée à l'admin" : "les données du site n'ont pas pu être lues (" + r.status + ")");
  appliquerDonnees(await r.json()); return true;
}
if (SOURCE) {
  RDVS.length = 0;                                                           // sur le site, les rendez-vous viennent du planning de l'admin (jamais ceux d'exemple)
  for (const p of PIECES) { const a = p.agent; if (!a) continue;
    if (p.id === "serveurs") { a.taches = a.fixes; a.fait = "Relève les jauges toutes les 10 minutes"; continue; }
    if (p.id === "claude") { a.taches = a.fixes; a.fait = "Relève les limites et compte les crédits"; continue; }
    if (p.id === "securite") { a.taches = a.fixes; a.fait = "Relit le journal de sécurité chaque minute"; continue; }   // (ses vraies tâches arrivent avec les données : agents.securite)   // (sans IA, comme les serveurs)   // le relevé des jauges, lui, fonctionne déjà (sans IA)
    a.etat = "creer"; a.fait = "Pas encore construit"; a.taches = (a.fixes || (p.id === "marketing" ? a.taches : [])).map((t) => [t[0], t[1], "vide", "à créer"]); }   // (les tâches d'exemple citent des noms inventés : sur le site, on ne garde que les missions générales)
  document.getElementById("retour").hidden = false; const e = document.getElementById("exemple"); e.textContent = "Lecture des données…"; e.className = "exemple";
} else majReunion();
/* Une ligne de la liste du jour (bloc, panneau du bureau, téléphone) : la case de la routine, ou le rang ; l'agent en préfixe discret. */
const caseRoutine = (l) => '<input type="checkbox" class="coche" data-routine="' + l.routine.cle + '" aria-label="Fait pour aujourd\'hui : ' + l.texte.replace(/"/g, "&quot;") + '"' + (l.routine.cochable ? "" : ' disabled title="La case arrive avec la migration 0022"') + ">";
const texteJour = (l) => (l.agent ? '<small class="qui-l">' + l.agent + "</small>" : "") + l.texte;
function listeTelephone() {
  const ls = LISTE_JOUR.lignes, n = toutTelephone ? ls.length : Math.min(ls.length, LISTE_JOUR.plafond);
  document.getElementById("tel-priorites").innerHTML = !ls.length ? '<li class="calme"><span>Rien ne t\'attend : regarde les estimations de la semaine</span></li>'
    : ls.slice(0, n).map((l, i) => "<li" + (l.routine ? ' class="routine"' : "") + ">" + (l.routine ? caseRoutine(l) : "<i>" + (i + 1) + "</i>") + (l.lien ? '<a href="' + l.lien + '">' + texteJour(l) + "</a>" : "<span>" + texteJour(l) + "</span>") + "</li>").join("") +
      (ls.length > n ? '<li class="autres"><button type="button" data-tout="1">+ ' + (ls.length - n) + " autre" + (ls.length - n > 1 ? "s" : "") + "</button></li>" : "");
  const zone = document.getElementById("tel-marketing"); if (!zone) return;                                       // sur un téléphone, les trois bureaux du Marketing en cartes lisibles
  zone.innerHTML = POSTES_MARKETING.map((def) => { const v = POSTES[def.id] || { etat: "repos", resume: "Pas encore de tournée", tournee: null, attend: [], prochaine: "Pas encore prévue" }, e = ETATS_AGENT[v.etat] || ETATS_AGENT.repos;
    const rappel = def.id === "prospection" && RAPPEL_PROSPECTION ? '<p class="signal-tel" role="status"><span class="signal-pt" aria-hidden="true">❗</span><span>' + RAPPEL_PROSPECTION.lignes.join("<br>") + "</span></p>" : "";
    return '<article class="poste-tel"><header><b>' + def.nom + '</b><span class="puce ' + e[1] + '">' + e[0] + "</span></header>" + rappel + "<p>" + v.resume + (v.tournee ? "<small>Tournée " + v.tournee + "</small>" : "") + "</p>" +
      (v.attend.length ? "<ul>" + v.attend.map((l) => '<li><span class="pt c-' + l[1] + '"></span>' + l[0] + "</li>").join("") + "</ul>" : "") + "<small>Prochaine tournée : " + v.prochaine + "</small></article>"; }).join("");
  document.getElementById("tel-marketing-titre").hidden = false;
}
/* Cocher la routine : sur le site, l'action admin enregistre la case pour aujourd'hui (heure de Paris, même case sur le Mac et le
   téléphone) ; la ligne disparaît jusqu'au lendemain. En cas d'échec, la case se décoche et le dit. `apres` redessine la liste. */
async function cocher(cle, boite, apres) {
  boite.disabled = true;
  const retirer = () => { LISTE_JOUR.lignes = LISTE_JOUR.lignes.filter((l) => !(l.routine && l.routine.cle === cle)); apres(); };
  if (!ROUTINE) { retirer(); return; }
  try {
    const r = await fetch(ROUTINE, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle }) });
    if (!r.ok) throw new Error(String(r.status));
    retirer();
  } catch (e) { boite.checked = false; boite.disabled = false; boite.title = "Pas enregistré : réessaie"; }
}
const telListe = document.getElementById("tel-priorites");
telListe.addEventListener("change", (e) => { const b = e.target.closest("input[data-routine]"); if (b && b.checked) cocher(b.dataset.routine, b, listeTelephone); });
telListe.addEventListener("click", (e) => { if (e.target.closest("button[data-tout]")) { toutTelephone = true; listeTelephone(); } });
if (!SOURCE) listeTelephone();
if (TELEPHONE) { document.querySelector(".corps").hidden = true; document.getElementById("telephone").hidden = false; for (const id of ["miami", "ensemble"]) document.getElementById(id).hidden = true; window.__pret = true;
  if (SOURCE) lireDonnees().then(listeTelephone).catch(() => { document.querySelector("#telephone h3").hidden = true; }); }
else {
