/* Sans dépendance serveur : importable côté navigateur (components/admin/EnLigne.tsx) comme côté serveur. */
/** Le temps passé sur le site, de l'arrivée à la dernière activité : « < 1 min », « 9 min », « 1 h 05 ». */
export function dureeVisite(arrivee: number, dernier: number): string {
  const mn = Math.floor(Math.max(0, dernier - arrivee) / 60000);
  if (mn < 1) return "< 1 min";
  if (mn < 60) return `${mn} min`;
  return `${Math.floor(mn / 60)} h ${String(mn % 60).padStart(2, "0")}`;
}
