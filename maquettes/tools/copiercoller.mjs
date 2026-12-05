/**
 * D90 · copier, coller, dupliquer TOUT élément du plan (murs avec leurs ouvertures, pièce entière, fenêtre seule sur le
 * mur visé, équipements, notes, cotes), Cmd Z d'un coup, copie figée, menus du clic droit, champs de saisie respectés.
 * Plan d'essai : tools/fixtures/maison-compacte.json (la maison prête « La Compacte »). Lancer : node tools/copiercoller.mjs "$PWD"
 */
import puppeteer from "puppeteer-core"; import fs from "fs";
import { fileURLToPath } from "url"; import path from "path";
const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = process.argv[2] || path.join(ICI, "..");
const fx = JSON.parse(fs.readFileSync(path.join(ICI, "fixtures/maison-compacte.json"), "utf8")), corps = { etat: fx.state, vue: fx.view };
const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args:["--no-sandbox"] });
const p = await b.newPage(); const err=[]; p.on("pageerror", e => err.push(e.message));
await p.evaluateOnNewDocument(()=>{ window.AVYORA_RENO=false; });
await p.setViewport({ width: 1440, height: 900 });
await p.goto("file://" + path.join(RACINE, "plan-editor.html")); await new Promise(r=>setTimeout(r,1500));
await p.evaluate(c=>{ try{closeModal()}catch{} load(JSON.stringify({state:c.etat, view:c.vue})); try{closeModal()}catch{} setTool('select'); }, corps);
await new Promise(r=>setTimeout(r,500));
const R = await p.evaluate(async ()=>{
  const r={}, lv=()=>L(), N=()=>({w:lv().walls.length,o:lv().openings.length,i:lv().items.length,t:TX(lv()).length,d:lv().dims.length,ro:lv().rooms.length});
  const toasts=[]; const T0=window.toast; window.toast=(m,...a)=>{toasts.push(m);return T0(m,...a);};
  const touche=(k)=>window.dispatchEvent(new KeyboardEvent('keydown',{key:k,metaKey:true,bubbles:true}));
  const n0=N();
  // 1) un mur avec ses ouvertures
  const w=lv().walls.find(w=>!isVirtual(w)&&lv().openings.filter(o=>o.wallId===w.id).length>=1);
  const nOw=lv().openings.filter(o=>o.wallId===w.id).length;
  sel={kind:'wall',id:w.id};touche('c');
  hover=v((w.a.x+w.b.x)/2+0,(w.a.y+w.b.y)/2+20);touche('v');
  const n1=N();
  r["mur : Cmd C puis Cmd V colle le mur ET ses "+nOw+" ouverture(s), à la souris ("+toasts.at(-1)+")"]= n1.w===n0.w+1&&n1.o===n0.o+nOw&&sel.kind==='marquee'||(nOw===0&&sel.kind==='wall');
  const wNew=lv().walls.at(-1); r["mur collé : nouvel identifiant, même longueur, centré sous la souris"]= wNew.id!==w.id && Math.abs(dist(wNew.a,wNew.b)-dist(w.a,w.b))<1e-9 && Math.abs((wNew.a.y+wNew.b.y)/2-((w.a.y+w.b.y)/2+20))<0.6;
  r["les ouvertures collées pointent vers le NOUVEAU mur"]= lv().openings.filter(o=>o.wallId===wNew.id).length===nOw;
  undo(); r["Cmd Z retire tout le collage d'un coup"]= JSON.stringify(N())===JSON.stringify(n0);
  // 2) une pièce entière
  const f=(facesCache[lv().id]||[]).find(f=>f.room&&f.room.type==='sdb')||(facesCache[lv().id]||[]).find(f=>f.room);
  const nItemsDedans=lv().items.filter(i=>pointIn(i,f.poly)).length, nMurs=new Set(f.edges.filter(Boolean).map(e=>e.wall)).size, nom=f.room.type;
  sel={kind:'room',id:f.room.id};touche('c'); const lib=toasts.at(-1);
  const minx=Math.min(...lv().walls.flatMap(w=>[w.a.x,w.b.x])), maxx=Math.max(...lv().walls.flatMap(w=>[w.a.x,w.b.x]));
  hover=v(maxx+8,(f.poly[0].y+f.poly[2].y)/2);touche('v');
  const n2=N(); afterChange();
  const faces2=facesCache[lv().id]||[], nf=faces2.filter(g=>g.room&&g.room.type===nom).length, nf0=(()=>{return null})();
  r["pièce ("+nom+") : Cmd C / Cmd V colle ses "+nMurs+" murs, leurs ouvertures, ses "+nItemsDedans+" équipements ("+lib+")"]= n2.w===n0.w+nMurs && n2.i===n0.i+nItemsDedans && n2.o>n0.o;
  r["la pièce collée est une vraie pièce, du même type ("+nf+" pièces "+nom+")"]= nf>=2;
  undo();
  // 3) une fenêtre seule, collée sur un autre mur
  const o=lv().openings.find(o=>OPENINGS[o.type]&&/fenetre/.test(o.type)); const cible=lv().walls.find(x=>!isVirtual(x)&&x.id!==o.wallId&&dist(x.a,x.b)>3);
  sel={kind:'opening',id:o.id};touche('c');
  hover=v((cible.a.x+cible.b.x)/2,(cible.a.y+cible.b.y)/2);touche('v');
  const n3=N(); const oNew=lv().openings.at(-1);
  r["fenêtre seule : collée sur le mur visé, même modèle et même largeur"]= n3.o===n0.o+1&&oNew.wallId===cible.id&&oNew.type===o.type&&oNew.w===o.w;
  undo();
  hover=v(-500,-500);touche('v'); r["fenêtre seule collée dans le vide : rien n'est posé, un message le dit ("+toasts.at(-1)+")"]= JSON.stringify(N())===JSON.stringify(n0)&&/Vise un mur/.test(toasts.at(-1));
  // 4) équipements (comme avant)
  const it=lv().items.find(i=>i.type==='lit2'||i.type==='canape')||lv().items[0];
  sel={kind:'item',id:it.id};multi=[];touche('c');hover=v(it.x+3,it.y);touche('v');
  r["équipement : Cmd C / Cmd V marche comme avant ("+toasts.slice(-1)[0]+")"]= N().i===n0.i+1&&sel.kind==='item'&&sel.id!==it.id;
  undo();
  // 5) Cmd D : un mur dupliqué à côté
  sel={kind:'wall',id:w.id};touche('d'); r["Cmd D sur un mur : une copie à 30 cm, presse-papiers intact"]= N().w===n0.w+1&&!!clipboard&&clipboard.items.length===1; undo();
  sel={kind:'opening',id:o.id};touche('d'); const od=lv().openings.at(-1);
  r["Cmd D sur une fenêtre : la copie glisse le long du MÊME mur"]= N().o===n0.o+1&&od.wallId===o.wallId&&Math.abs(od.t-o.t)>0.01; undo();
  // 6) note et cote
  history.push(snapshot());TX(lv()).push({id:'tn1',x:1,y:1,text:'Essai',color:Object.keys(NOTE_COLORS)[0]});lv().dims.push({id:'td1',a:v(0,0),b:v(2,0),off:0.5});afterChange();
  const n6=N(); sel={kind:'marquee'};msel=[{kind:'text',id:'tn1'},{kind:'dim',id:'td1'}];touche('c');hover=v(5,5);touche('v');
  r["note + cote choisies au cadre : collées ensemble ("+toasts.at(-1)+")"]= N().t===n6.t+1&&N().d===n6.d+1&&sel.kind==='marquee'&&msel.length===2;
  // 7) l'original modifié après la copie ne change pas ce qui est copié
  sel={kind:'wall',id:w.id};touche('c');const L0=dist(clipboard.walls[0].a,clipboard.walls[0].b);w.b={...w.b,x:w.b.x+1};r["la copie est figée : modifier l'original ensuite ne la change pas"]= Math.abs(dist(clipboard.walls[0].a,clipboard.walls[0].b)-L0)<1e-9; w.b={...w.b,x:w.b.x-1};
  // 8) menus
  sel=null;let A=actionsSel();r["clic droit dans le vide, avec quelque chose de copié : « Coller ici »"]= A.length===1&&A[0].id==='coller';
  sel={kind:'room',id:f.room.id};A=actionsSel().map(a=>a.id);r["clic droit sur une pièce : Copier la pièce, Dupliquer la pièce, Coller ici"]= A.join()==='copier,dupliquer,coller';
  sel={kind:'wall',id:w.id};A=actionsSel().map(a=>a.id);r["clic droit sur un mur : Dupliquer, Copier, Coller ici"]= ['dupliquer','copier','coller'].every(x=>A.includes(x));
  // 9) un champ de saisie garde son Cmd C
  const inp=document.createElement('input');document.body.appendChild(inp);inp.focus();const avant=N();sel={kind:'wall',id:w.id};const cb=clipboard;
  inp.dispatchEvent(new KeyboardEvent('keydown',{key:'v',metaKey:true,bubbles:true}));r["dans un champ texte, Cmd V reste celui du champ (rien collé dans le plan)"]= JSON.stringify(N())===JSON.stringify(avant);inp.remove();
  return r;
});
let ok=0,ko=0; for(const [k,v] of Object.entries(R)){ console.log((v?"  ok   ":"  ECHEC ")+k); v?ok++:ko++; }
if(err.length){ console.log("  ECHEC erreurs de la page : "+err.join(" | ")); ko++; }
console.log(ok+"/"+(ok+ko)+" contrôles verts"); await b.close(); process.exit(ko?1:0);
