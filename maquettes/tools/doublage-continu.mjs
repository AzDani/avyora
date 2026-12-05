/**
 * D92 · l'isolant est CONTINU : posé pièce par pièce avec l'outil Doublage, les tronçons voisins d'une même face se soudent,
 * la cloison vient buter contre la plaque (pas de pont thermique à la jonction), sauf contre un mur porteur qui arrête le doublage.
 * Retirer au clic n'enlève que la part de la pièce visée. Plan d'essai : tools/fixtures/maison-compacte.json (sans doublage).
 * Lancer : node tools/doublage-continu.mjs "$PWD"
 */
import puppeteer from "puppeteer-core"; import fs from "fs";
import { fileURLToPath } from "url"; import path from "path";
const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = process.argv[2] || path.join(ICI, "..");
const fx = JSON.parse(fs.readFileSync(path.join(ICI, "fixtures/maison-compacte.json"), "utf8"));
const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--no-sandbox"] });
const p = await b.newPage(); const err = []; p.on("pageerror", (e) => err.push(e.message));
await p.evaluateOnNewDocument(() => { window.AVYORA_RENO = false; });
await p.setViewport({ width: 1440, height: 900 });
await p.goto("file://" + path.join(RACINE, "plan-editor.html")); await new Promise((r) => setTimeout(r, 1500));
const R = await p.evaluate((fx) => {
  try { closeModal(); } catch {} load(JSON.stringify(fx)); try { closeModal(); } catch {} setTool('select'); afterChange();
  const r = {}; let lv = L();
  /* un mur extérieur porteur qui reçoit au moins deux cloisons en T : trois tronçons ou plus */
  let w = lv.walls.find((x) => !isVirtual(x) && isPorteur(x) && arretsDoublage(lv, x).length >= 4 && (wallSideInside(x, 1) !== wallSideInside(x, -1)));
  r["plan d'essai : un mur de façade avec deux cloisons en T trouvé"] = !!w; if (!w) return r;
  const s = interiorSideN(w), arr = arretsDoublage(lv, w), T = (i) => (arr[i] + arr[i + 1]) / 2;
  let cl = lv.walls.find((o) => o !== w && !isPorteur(o) && !isVirtual(o) && [o.a, o.b].some((q) => Math.abs(projT(q, w.a, w.b) - arr[1]) < 2e-3 && distSeg(q, w.a, w.b) < 0.2));
  r["la jonction en T est une cloison"] = !!cl;
  const bout = cl && ([cl.a, cl.b].find((q) => distSeg(q, w.a, w.b) < 0.2)), autre = cl && (bout === cl.a ? cl.b : cl.a);
  const ret0 = cl ? retraitContreDoublage(cl, bout, autre) : 0;
  Object.assign(DBL_CFG, { action: 'poser', mode: 'iti', mat: 'gv', e: 0.10 });
  let [a, c] = tronconDeLaPiece(w, T(0)); poserDoublage(w, s, a, c); [a, c] = tronconDeLaPiece(w, T(1)); poserDoublage(w, s, a, c);
  const l = isosOnSide(w, s);
  r["deux pièces doublées l'une après l'autre : UN seul doublage, continu derrière la cloison (" + l.length + ")"] = l.length === 1 && Math.abs(isoT0(l[0]) - arr[0]) < 1e-6 && Math.abs(isoT1(l[0]) - arr[2]) < 1e-6;
  const ret1 = cl ? retraitContreDoublage(cl, bout, autre) : 0;
  r["la cloison vient buter contre la plaque : son bout recule de l'axe du mur à la face du doublage (" + Math.round(ret0 * 1000) + " → " + Math.round(ret1 * 1000) + " mm)"] = ret0 < 1e-6 && Math.abs(ret1 - (wallT(w) / 2 + 0.12)) < 0.005;
  const f = (facesCache[lv.id] || []).find((g) => g.edges.some((e, i) => e.wall === w.id && g.dbl[i]));
  r["les pièces voient leur doublage (surface intérieure déduite)"] = !!f;
  [a, c] = tronconDeLaPiece(w, T(2)); poserDoublage(w, s, a, c);
  r["une troisième pièce se soude aussi (" + isosOnSide(w, s).length + ")"] = isosOnSide(w, s).length === 1;
  retirerDoublageAu(w, s, T(1));
  const l2 = isosOnSide(w, s).sort((x, y) => isoT0(x) - isoT0(y));
  r["retirer la pièce du milieu laisse les deux autres (" + l2.length + ")"] = l2.length === 2 && Math.abs(isoT1(l2[0]) - arr[1]) < 1e-6 && Math.abs(isoT0(l2[1]) - arr[2]) < 1e-6;
  undo(); lv = L(); w = lv.walls.find((x) => x.id === w.id); cl = cl && lv.walls.find((x) => x.id === cl.id);
  r["Cmd Z rend le doublage continu"] = isosOnSide(w, s).length === 1;
  /* contre un mur porteur, le doublage s'arrête */
  isoList(w).length = 0; afterChange(); if (cl) cl.porteur = true;
  [a, c] = tronconDeLaPiece(w, T(0)); poserDoublage(w, s, a, c); [a, c] = tronconDeLaPiece(w, T(1)); poserDoublage(w, s, a, c);
  r["contre un mur porteur, les deux tronçons restent séparés (" + isosOnSide(w, s).length + ")"] = isosOnSide(w, s).length === 2;
  if (cl) delete cl.porteur;
  /* un isolant différent ne se soude pas */
  isoList(w).length = 0; afterChange();
  [a, c] = tronconDeLaPiece(w, T(0)); poserDoublage(w, s, a, c); DBL_CFG.e = 0.14; [a, c] = tronconDeLaPiece(w, T(1)); poserDoublage(w, s, a, c); DBL_CFG.e = 0.12;
  r["deux épaisseurs différentes restent deux doublages"] = isosOnSide(w, s).length === 2;
  return r;
}, { state: fx.state, view: fx.view });
let ok = 0, n = 0; for (const [k, v] of Object.entries(R)) { n++; if (v) ok++; console.log((v ? "✓ " : "✗ ECHEC ") + k); }
if (err.length) { console.log("✗ ECHEC erreurs de page : " + err.join(" | ")); n++; }
console.log(`${ok}/${n} contrôles verts`); await b.close(); process.exit(ok === n ? 0 : 1);
