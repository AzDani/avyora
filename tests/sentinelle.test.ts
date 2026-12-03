import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { analyser, lireLigne, masquerIp, pic, type EvenementSecu } from "@/lib/securite/sentinelle";

const MAINTENANT = new Date("2026-12-03T12:00:00Z");
const ADMIN = "admin@exemple.fr";
let n = 0;
/** Un événement `min` minutes avant MAINTENANT. */
const ev = (type: string, min: number, o: Partial<EvenementSecu> = {}): EvenementSecu =>
  ({ le: new Date(MAINTENANT.getTime() - min * 60e3).toISOString(), type, ip: "81.250.12.34", email: `u${n++}@exemple.fr`, userId: null, ...o });
const bilan = (l: EvenementSecu[]) => analyser(l, [ADMIN], MAINTENANT);

describe("Agent Sentinelle", () => {
  it("calme quand il ne se passe rien d'anormal", () => {
    const b = bilan([ev("connexion_reussie", 10), ev("connexion_echouee", 20), ev("inscription", 30)]);
    expect(b.niveau).toBe("calme");
    expect(b.constats).toEqual([]);
    expect(b.chiffres).toMatchObject({ evenements: 3, connexionsRatees: 1, connexionsReussies: 1, inscriptions: 1 });
  });

  it("repère des mots de passe devinés en série depuis une même adresse (attention à 5, alerte à 10 en 1 h)", () => {
    const cinq = Array.from({ length: 5 }, (_, i) => ev("connexion_echouee", i * 5));
    expect(bilan(cinq).niveau).toBe("attention");
    const dix = Array.from({ length: 10 }, (_, i) => ev("connexion_echouee", i * 5));
    const b = bilan(dix);
    expect(b.niveau).toBe("alerte");
    expect(b.constats[0].titre).toContain("10 mots de passe ratés");
    expect(b.constats[0].detail).toContain("81.250.x.x");
    expect(b.constats[0].detail).not.toContain("12.34");
  });

  it("ne compte pas des échecs étalés sur plus d'une heure comme une série", () => {
    expect(bilan(Array.from({ length: 6 }, (_, i) => ev("connexion_echouee", i * 30))).niveau).toBe("calme");
  });

  it("repère un compte visé depuis plusieurs adresses, en alerte si c'est l'admin", () => {
    const vise = (email: string) => Array.from({ length: 5 }, (_, i) => ev("connexion_echouee", i * 100, { email, ip: `10.0.0.${i}` }));
    expect(bilan(vise("client@exemple.fr")).niveau).toBe("attention");
    const b = bilan(vise(ADMIN));
    expect(b.niveau).toBe("alerte");
    expect(b.constats[0].titre).toContain("Ton compte admin");
  });

  it("signale les tentatives sur l'admin, en alerte à partir de 5", () => {
    expect(bilan([ev("acces_refuse", 5)]).niveau).toBe("attention");
    expect(bilan(Array.from({ length: 5 }, (_, i) => ev("acces_refuse", i))).niveau).toBe("alerte");
  });

  it("repère la copie du barème : 40 chargements par un compte, ou un refus à la limite", () => {
    const copie = Array.from({ length: 40 }, (_, i) => ev("bareme_charge", i * 10, { userId: "u-1", email: "copieur@exemple.fr" }));
    expect(bilan(copie).niveau).toBe("attention");
    expect(bilan(copie.slice(0, 10)).niveau).toBe("calme");
    expect(bilan([ev("bareme_charge", 1, { userId: "u-2", refus: "limite" })]).niveau).toBe("alerte");
  });

  it("repère des inscriptions en rafale depuis une même adresse (robots)", () => {
    expect(bilan(Array.from({ length: 5 }, (_, i) => ev("inscription", i))).niveau).toBe("attention");
    expect(bilan(Array.from({ length: 15 }, (_, i) => ev("lien_acces_demande", i))).niveau).toBe("alerte");
  });

  it("signale une connexion admin depuis une adresse jamais vue, pas la toute première ni une adresse connue", () => {
    const connue = ev("connexion_reussie", 3 * 24 * 60, { email: ADMIN, ip: "1.1.1.1" });
    expect(bilan([connue]).niveau).toBe("calme");
    expect(bilan([connue, ev("connexion_reussie", 5, { email: ADMIN, ip: "1.1.1.1" })]).niveau).toBe("calme");
    const b = bilan([connue, ev("connexion_reussie", 5, { email: ADMIN, ip: "203.0.113.9" })]);
    expect(b.niveau).toBe("attention");
    expect(b.constats[0].titre).toContain("nouvelle adresse");
  });

  it("ignore ce qui a plus de 24 h pour les alertes", () => {
    expect(bilan(Array.from({ length: 12 }, (_, i) => ev("connexion_echouee", 26 * 60 + i))).niveau).toBe("calme");
  });

  it("lit une ligne d'activity_log et ignore ce qui n'est pas de la sécurité", () => {
    expect(lireLigne({ created_at: "2026-12-03T10:00:00Z", type: "secu:connexion_echouee", user_id: null, payload: { ip: "1.2.3.4", email: "a@b.fr" } }))
      .toEqual({ le: "2026-12-03T10:00:00Z", type: "connexion_echouee", ip: "1.2.3.4", email: "a@b.fr", userId: null, refus: null });
    expect(lireLigne({ created_at: "x", type: "projet_cree", user_id: null, payload: {} })).toBeNull();
  });

  it("masque les adresses et mesure le pic sur une fenêtre glissante", () => {
    expect(masquerIp("81.250.12.34")).toBe("81.250.x.x");
    expect(masquerIp("2a01:cb00:1234:5678::1")).toBe("2a01:cb00:1234:…");
    expect(pic([0, 10, 20, 5000, 5010], 100)).toBe(3);
  });
});

import { agentSentinelle, salleSecurite } from "@/lib/bureaux/donnees";

describe("salle Sécurité des bureaux", () => {
  it("sans journal lisible, la pièce le dit (rien d'inventé)", () => {
    expect(salleSecurite(null).titre).toBe("Lecture impossible");
    expect(agentSentinelle(null).etat).toBe("repos");
  });
  it("au calme : pièce verte, agent au travail", () => {
    const b = bilan([ev("connexion_reussie", 5)]);
    expect(salleSecurite(b).etat).toBe("bon");
    expect(agentSentinelle(b).etat).toBe("travail");
  });
  it("en alerte : pièce rouge, l'alerte en tête de liste, l'agent t'attend", () => {
    const b = bilan(Array.from({ length: 10 }, (_, i) => ev("connexion_echouee", i)));
    const p = salleSecurite(b);
    expect(p.etat).toBe("critique");
    expect(p.liste[0][0]).toContain("mots de passe ratés");
    expect(agentSentinelle(b).etat).toBe("attend");
  });
});

import { emailAlerteSecurite } from "@/lib/email";

describe("e-mail d'alerte de la Sentinelle", () => {
  it("échappe le contenu et met l'alerte dans l'objet", () => {
    const m = emailAlerteSecurite({ alerte: true, constats: [{ titre: "10 mots de passe ratés <script>", detail: "Adresse 81.250.x.x", critique: true }], url: "https://getavyora.fr/admin/securite" });
    expect(m.subject).toContain("Alerte sécurité");
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("/admin/securite");
  });
});
