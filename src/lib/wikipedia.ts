import type { Institute, Poll } from "@/data/types";

const PARTY_COL_MAP: Record<string, string> = {
  con: "conservative",
  lab: "labour",
  ld: "liberal-democrats",
  "lib dem": "liberal-democrats",
  libdem: "liberal-democrats",
  reform: "reform-uk",
  ref: "reform-uk",
  "reform uk": "reform-uk",
  grn: "green-party",
  green: "green-party",
  greens: "green-party",
  snp: "snp",
  pc: "plaid-cymru",
  plaid: "plaid-cymru",
  rb: "restore-britain",
  oth: "others",
  others: "others",
  other: "others",
};

const INST_MAP: Record<string, { id: string; reliability: number }> = {
  yougov: { id: "yougov", reliability: 88 },
  opinium: { id: "opinium", reliability: 84 },
  ipsos: { id: "ipsos", reliability: 86 },
  "more in common": { id: "moreincommon", reliability: 80 },
  deltapoll: { id: "deltapoll", reliability: 78 },
  "find out now": { id: "findoutnow", reliability: 76 },
  savanta: { id: "savanta", reliability: 79 },
  "redfield & wilton": { id: "redfield", reliability: 74 },
  "techne uk": { id: "techne", reliability: 70 },
  techne: { id: "techne", reliability: 70 },
  "people polling": { id: "people-polling", reliability: 68 },
  survation: { id: "survation", reliability: 76 },
  "bmg research": { id: "bmg", reliability: 74 },
  bmg: { id: "bmg", reliability: 74 },
  kantar: { id: "kantar", reliability: 78 },
  "jl partners": { id: "jlpartners", reliability: 72 },
  norstat: { id: "norstat", reliability: 72 },
  "electoral calculus": { id: "electoral-calculus", reliability: 70 },
  focaldata: { id: "focaldata", reliability: 72 },
  panelbase: { id: "panelbase", reliability: 74 },
};

function cleanText(el: Element): string {
  // Strip inline <style>, citation markers and collapsed breakdowns
  // (e.g. "Others 2%" cells that expand into per-party figures).
  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll("style, sup.reference, .mw-collapsible-content")
    .forEach((n) => n.remove());
  return (clone.textContent ?? "").replace(/\[[\w\s\d]+\]/g, "").trim();
}

function parseFieldworkEnd(dateStr: string): string | null {
  const s = dateStr
    .replace(/\[.*?\]/g, "")
    .replace(/–|—/g, "-")
    .trim();

  const toISO = (day: string, month: string, year: string): string | null => {
    const d = new Date(`${day} ${month} ${year}`);
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  };

  const rangeYear = s.match(/\d+\s*-\s*(\d+)\s+([A-Za-z]+)\s+(\d{4})/);
  if (rangeYear) return toISO(rangeYear[1], rangeYear[2], rangeYear[3]);

  const singleYear = s.match(/(\d+)\s+([A-Za-z]+)\s+(\d{4})/);
  if (singleYear) return toISO(singleYear[1], singleYear[2], singleYear[3]);

  const monthYear = s.match(/([A-Za-z]+)\s+(\d{4})/);
  if (monthYear) {
    const d = new Date(`1 ${monthYear[1]} ${monthYear[2]}`);
    if (!isNaN(d.getTime())) {
      d.setMonth(d.getMonth() + 1, 0);
      return d.toISOString().slice(0, 10);
    }
  }

  const now = new Date();
  const inferYear = (day: string, month: string): string | null => {
    for (let offset = 0; offset <= 2; offset++) {
      const year = now.getFullYear() - offset;
      const iso = toISO(day, month, String(year));
      if (!iso) continue;
      const diff = (now.getTime() - new Date(iso).getTime()) / 86400000;
      if (diff >= 0 && diff <= 425) return iso;
    }
    return null;
  };

  const rangeNoYear = s.match(/\d+\s*-\s*(\d+)\s+([A-Za-z]+)/);
  if (rangeNoYear) return inferYear(rangeNoYear[1], rangeNoYear[2]);

  const singleNoYear = s.match(/(\d+)\s+([A-Za-z]+)/);
  if (singleNoYear) return inferYear(singleNoYear[1], singleNoYear[2]);

  return null;
}

function parseNum(s: string): number | null {
  const c = s.replace(/[,%]/g, "").trim();
  if (!c || /^[-–—n\/a]+$/i.test(c)) return null;
  const n = parseFloat(c);
  return isNaN(n) ? null : n;
}

function resolveInstitute(rawName: string): { id: string; name: string; reliability: number } {
  const name = rawName.replace(/\s+for\s+.*/i, "").trim();
  const lower = name.toLowerCase();
  for (const [key, val] of Object.entries(INST_MAP)) {
    if (lower === key || lower.startsWith(key)) return { ...val, name };
  }
  const id = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { id, name, reliability: 72 };
}

function headerCols(headerRow: Element): string[] {
  const cols: string[] = [];
  for (const th of Array.from(headerRow.querySelectorAll("th"))) {
    const span = parseInt(th.getAttribute("colspan") ?? "1");
    const text = cleanText(th).toLowerCase().trim();
    cols.push(text);
    for (let i = 1; i < span; i++) cols.push("");
  }
  return cols;
}

function dataCells(row: Element): { cells: string[]; els: (Element | null)[] } {
  const cells: string[] = [];
  const els: (Element | null)[] = [];
  for (const td of Array.from(row.querySelectorAll("td"))) {
    const span = parseInt(td.getAttribute("colspan") ?? "1");
    cells.push(cleanText(td));
    els.push(td);
    for (let i = 1; i < span; i++) {
      cells.push("");
      els.push(null);
    }
  }
  return { cells, els };
}

// Date cells carry the exact fieldwork end date as data-sort-value="YYYY-MM-DD";
// the visible text (e.g. "4–5 Oct") omits the year.
function sortValueDate(el: Element | null): string | null {
  const v = el?.getAttribute("data-sort-value")?.trim() ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

// Area values accepted as GB-level national polls
const GB_AREAS = new Set(["gb", "uk", "gbni", "england", "e&w", "eng", "gb+"]);

export type WikiPollResult = {
  polls: Poll[];
  institutes: Institute[];
  fetchedAt: string;
};

const parseInBrowser = (html: string) => new DOMParser().parseFromString(html, "text/html");

/** `parse` lets the server pass its own HTML parser, since DOMParser only exists in browsers. */
export async function fetchWikipolls(
  parse: (html: string) => Document = parseInBrowser,
  init?: RequestInit,
): Promise<WikiPollResult> {
  const endpoint =
    "https://en.wikipedia.org/w/api.php" +
    "?action=parse" +
    "&page=Opinion_polling_for_the_next_United_Kingdom_general_election" +
    "&prop=text" +
    "&format=json" +
    "&origin=*";

  const res = await fetch(endpoint, init);
  if (!res.ok) throw new Error(`Wikipedia fetch failed: ${res.status}`);

  const json = (await res.json()) as { parse?: { text?: { "*"?: string } } };
  const html = json?.parse?.text?.["*"];
  if (!html) throw new Error("No HTML in Wikipedia response");

  const doc = parse(html);
  const polls: Poll[] = [];
  const instituteMap = new Map<string, Institute>();
  let pollIdx = 0;

  // National polls live in one table per year, each under a "2026"/"2025"/…
  // heading. Everything else (seat projections, regional, constituency,
  // hypothetical scenarios) sits under non-year headings and is skipped.
  let headingYear: string | null = null;
  for (const node of Array.from(doc.querySelectorAll("h2, h3, h4, table.wikitable"))) {
    if (node.tagName !== "TABLE") {
      const text = cleanText(node);
      headingYear = /^\d{4}$/.test(text) ? text : null;
      continue;
    }
    if (!headingYear) continue;
    const table = node;
    const rows = Array.from(table.querySelectorAll("tr"));

    let headerRow: Element | null = null;
    for (const row of rows) {
      if (row.querySelectorAll("th").length >= 4) {
        headerRow = row;
        break;
      }
    }
    if (!headerRow) continue;

    const cols = headerCols(headerRow);

    let firmCol = -1;
    let datesCol = -1;
    let sampleCol = -1;
    let areaCol = -1;
    const partyMap: Record<number, string> = {};

    for (let ci = 0; ci < cols.length; ci++) {
      const h = cols[ci].trim();
      if (!h) continue;
      if (/polling|firm|pollster/.test(h) && firmCol < 0) {
        firmCol = ci;
        continue;
      }
      if (/date|fieldwork|conducted/.test(h) && datesCol < 0) {
        datesCol = ci;
        continue;
      }
      if (/\barea\b/.test(h) && areaCol < 0) {
        areaCol = ci;
        continue;
      }
      if (/sample|size/.test(h) && !/lead/.test(h) && sampleCol < 0) {
        sampleCol = ci;
        continue;
      }
      const partyId = PARTY_COL_MAP[h];
      if (partyId) partyMap[ci] = partyId;
    }

    // Only process tables that have date, firm, and Area columns.
    // Tables without Area are sub-national (Scotland/Wales) or non-poll tables.
    if (firmCol < 0 || datesCol < 0 || areaCol < 0 || Object.keys(partyMap).length < 3) continue;

    for (const row of rows) {
      if (row.querySelectorAll("td").length < 3) continue;
      const { cells, els } = dataCells(row);

      // Only include GB/UK national polls; non-GB areas are always excluded
      const area = (cells[areaCol] ?? "").toLowerCase().trim();
      if (area && !GB_AREAS.has(area)) continue;

      const rawFirm = (cells[firmCol] ?? "").split("\n")[0].trim();
      if (!rawFirm || rawFirm.length < 2) continue;
      // Reject event rows (by-elections, political announcements etc.)
      if (/\belection\b|\bannounce|\bresign|\bhold\b|\bgain\b/i.test(rawFirm)) continue;

      const fieldworkEnd =
        sortValueDate(els[datesCol] ?? null) ??
        parseFieldworkEnd(`${cells[datesCol] ?? ""} ${headingYear}`);
      if (!fieldworkEnd) continue;

      const ageDays = (Date.now() - new Date(fieldworkEnd).getTime()) / 86400000;
      if (ageDays < 0 || ageDays > 395) continue;

      const sampleSize = sampleCol >= 0 ? (parseNum(cells[sampleCol] ?? "") ?? 1000) : 1000;

      const results: Record<string, number> = {};
      for (const [ci, partyId] of Object.entries(partyMap)) {
        const v = parseNum(cells[parseInt(ci)] ?? "");
        if (v !== null && v > 0) results[partyId] = v;
      }
      if (Object.keys(results).length < 3) continue;
      // SNP > 20% nationally is impossible — this is a Scotland-only poll
      if ((results["snp"] ?? 0) > 20) continue;

      const inst = resolveInstitute(rawFirm);
      if (!instituteMap.has(inst.id)) {
        instituteMap.set(inst.id, {
          id: inst.id,
          countryCode: "united-kingdom",
          name: inst.name,
          reliability: inst.reliability,
        });
      }

      const publishDate = new Date(fieldworkEnd);
      publishDate.setDate(publishDate.getDate() + 2);

      polls.push({
        id: `wiki-${++pollIdx}`,
        countryCode: "united-kingdom",
        instituteId: inst.id,
        fieldworkEnd,
        publishDate: publishDate.toISOString().slice(0, 10),
        sampleSize: Math.round(sampleSize),
        electionType: "national",
        results,
      });
    }
  }

  return {
    polls: polls.sort((a, b) => b.fieldworkEnd.localeCompare(a.fieldworkEnd)),
    institutes: Array.from(instituteMap.values()),
    fetchedAt: new Date().toISOString(),
  };
}
