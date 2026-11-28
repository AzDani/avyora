/**
 * Un petit lecteur de markdown pour les scripts de l'Agent Réseaux : titres (###), listes (- ), **gras**, *italique*, `code`.
 * Tout reste du TEXTE (aucun HTML n'est interprété) : ce qui vient de la base ne peut rien injecter dans la page.
 */
function enLigne(t: string, cle: string): React.ReactNode[] {
  const morceaux = t.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g);
  return morceaux.map((m, i) => {
    const k = `${cle}-${i}`;
    if (/^\*\*[^*]+\*\*$/.test(m)) return <strong key={k} className="font-semibold text-ink">{m.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(m)) return <code key={k} className="rounded bg-surface-2 px-1 text-[0.92em]">{m.slice(1, -1)}</code>;
    if (/^\*[^*\s][^*]*\*$/.test(m)) return <em key={k}>{m.slice(1, -1)}</em>;
    return m;
  });
}

export default function TexteMarkdown({ texte }: { texte: string }) {
  const blocs: React.ReactNode[] = [];
  let liste: string[] = [];
  const fermer = () => {
    if (!liste.length) return;
    const n = blocs.length;
    blocs.push(<ul key={`l${n}`} className="my-2 list-disc space-y-1.5 pl-5">{liste.map((l, i) => <li key={i}>{enLigne(l, `l${n}-${i}`)}</li>)}</ul>);
    liste = [];
  };
  texte.split("\n").forEach((ligne, i) => {
    const l = ligne.trimEnd();
    if (/^\s*[-*] /.test(l)) { liste.push(l.replace(/^\s*[-*] /, "")); return; }
    fermer();
    if (!l.trim()) return;
    const titre = l.match(/^#{1,6}\s+(.*)$/);
    if (titre) blocs.push(<p key={i} className="mt-3 font-semibold text-ink">{enLigne(titre[1], `t${i}`)}</p>);
    else if (l.trim() === "---") blocs.push(<hr key={i} className="my-3 border-line" />);
    else blocs.push(<p key={i} className="my-2">{enLigne(l, `p${i}`)}</p>);
  });
  fermer();
  return <div className="text-[14px] leading-relaxed text-muted">{blocs}</div>;
}
