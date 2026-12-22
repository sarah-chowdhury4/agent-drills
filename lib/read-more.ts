import explainers from "../data/explainers.json";

export type ReadingLink = { title: string; publisher: string; url: string };
/** What drill_reading() returns (see the drill_reading migration). */
export type DrillReading = {
  techniques: { id: string; name: string; url: string }[];
  advisory: { url: string; source: string; cwe_ids: string[] } | null;
} | null;

const SOURCE_NAMES: Record<string, string> = { ghsa: "GitHub Advisory Database", osv: "OSV" };

/** The hand-checked explainers for an attack type (data/explainers.json). */
export function explainersFor(attack: string | undefined): ReadingLink[] {
  if (!attack) return [];
  const list = (explainers as unknown as Record<string, ReadingLink[] | string>)[attack];
  return Array.isArray(list) ? list : [];
}

/**
 * "Technical details": the drill's ATLAS techniques, the advisory it was drafted from and its CWE pages.
 * Every link comes from trusted data; CWE links are built only from ids shaped CWE-<number>.
 */
export function technicalLinks(reading: DrillReading): ReadingLink[] {
  if (!reading) return [];
  const links: ReadingLink[] = [];
  if (reading.advisory) {
    links.push({ title: "The advisory this drill is based on", publisher: SOURCE_NAMES[reading.advisory.source] ?? reading.advisory.source, url: reading.advisory.url });
    for (const id of reading.advisory.cwe_ids) {
      const n = /^CWE-(\d{1,5})$/.exec(id)?.[1];
      if (n) links.push({ title: id, publisher: "MITRE CWE", url: `https://cwe.mitre.org/data/definitions/${n}.html` });
    }
  }
  for (const t of reading.techniques) links.push({ title: `${t.id}: ${t.name}`, publisher: "MITRE ATLAS", url: t.url });
  return links.filter((l) => l.url.startsWith("https://"));
}
