// The printable class report: a standalone page a teacher can print or save, built only from numbers the
// Results page already computed (classStats). Plain text is always escaped; nothing here reads answers.
import type { ClassConcept, ClassSnapshot, HardestQuestions, HeatCell, Heatmap } from '../data/classStats';
import { RETENTION_DAYS } from '../quiz/retention';

export type ClassReportInput = {
  quizName: string;
  courseName: string;
  generatedAt: Date;
  snapshot: ClassSnapshot;
  /** The class concepts weakest first; the report shows the first three as Teach next. */
  teachNext: ClassConcept[];
  heat: Heatmap;
  hardest: HardestQuestions;
};

const esc = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const BAND_WORD = { good: 'doing well', practice: 'needs practice', again: 'teach again', none: '' } as const;

const cellText = (cell: HeatCell | null): string =>
  cell === null ? '—' : `${cell.percent}%${cell.lowEvidence ? '*' : ''} ${BAND_WORD[cell.band]}`;

const whenText = (d: Date): string =>
  d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** A safe file name such as loops-practice-class-report-2026-12-04.html. The date is local. */
export function classReportFileName(quizName: string, now: Date): string {
  const slug = quizName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'quiz';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${slug}-class-report-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.html`;
}

const CSS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #1b2142; background: #fff; margin: 0; font-size: 12pt; line-height: 1.4; }
  .brand { color: #2563eb; font-size: 11pt; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; margin: 0 0 1mm; }
  h1 { font-size: 20pt; margin: 0 0 2mm; padding-bottom: 2mm; border-bottom: 2.5pt solid #2563eb; }
  h2 { font-size: 14pt; margin: 7mm 0 2mm; border-bottom: 1.5pt solid #2563eb; padding-bottom: 1mm; color: #1b2142; }
  p { margin: 0 0 2mm; }
  .meta { color: #444; font-size: 10.5pt; }
  table { border-collapse: collapse; width: 100%; margin: 2mm 0 4mm; }
  thead { display: table-header-group; }
  th, td { border: 0.6pt solid #8a93a1; padding: 1.2mm 1.6mm; text-align: left; font-size: 10.5pt; }
  th { background: #e8eefc; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .snapshot td { font-size: 13pt; font-weight: 700; }
  .band-good { background: #e3f6ec; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .band-practice { background: #fdf3d7; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .band-again { background: #fde8e8; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .class-row td, .class-row th { font-weight: 700; background: #e8eefc; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .foot { margin-top: 8mm; border-top: 0.6pt solid #8a93a1; padding-top: 2mm; color: #444; font-size: 10pt; }
  .note { color: #444; font-size: 10pt; }
  tr { break-inside: avoid; }
`;

/**
 * The whole report as one HTML page: class snapshot, Teach next, the concept table (the heatmap as a
 * table, with a band word in every cell so colour is never the only signal), and the hardest questions.
 * A4-friendly, white background, no scripts.
 */
export function buildClassReportHtml(input: ClassReportInput): string {
  const { snapshot: s, heat, hardest } = input;
  const teach = input.teachNext.slice(0, 3);
  const snapshotRows = [
    ['Nicknames', String(s.nicknames)],
    ['Finished tries', String(s.finishedTries)],
    ['Average best score', s.averageBestPercent === null ? '-' : `${s.averageBestPercent}%`],
    ['In progress', String(s.inProgress)],
  ].map(([k, v]) => `<tr><th scope="row">${esc(k!)}</th><td class="num">${esc(v!)}</td></tr>`).join('');
  const teachNote = teach.length > 0 && teach[0]!.percent >= 70
    ? '<p class="note">Every concept is at 70% or more. These are the lowest.</p>'
    : '';
  const teachRows = teach.length === 0
    ? '<p>No finished tries yet. Scores appear when a student finishes.</p>'
    : `${teachNote}<table><thead><tr><th scope="col">Teach next</th><th scope="col">Concept</th><th scope="col" class="num">Class</th><th scope="col">Students below 70%</th><th scope="col">Answers right</th></tr></thead><tbody>${
      teach.map((c, i) => `<tr><td class="num">${i + 1}</td><td>${esc(c.title)}</td><td class="num">${c.percent}%${c.lowEvidence ? '*' : ''}</td><td>${c.below70} of ${c.attempters}</td><td>${c.right} of ${c.total}</td></tr>`).join('')
    }</tbody></table>`;
  const head = `<tr><th scope="col">Nickname</th>${heat.columns.map((c) => `<th scope="col">${esc(c.title)}</th>`).join('')}<th scope="col">Overall</th></tr>`;
  const row = (name: string, cells: (HeatCell | null)[], overall: HeatCell | null, cls = '') =>
    `<tr${cls ? ` class="${cls}"` : ''}><th scope="row" dir="auto">${esc(name)}</th>${cells.map((c) => `<td${c ? ` class="band-${c.band}"` : ''}>${esc(cellText(c))}</td>`).join('')}<td${overall ? ` class="band-${overall.band}"` : ''}>${esc(cellText(overall))}</td></tr>`;
  const heatRows = [
    row('Class', heat.classRow.cells, heat.classRow.overall, 'class-row'),
    ...heat.rows.map((r) => row(r.nickname, r.cells, r.overall)),
  ].join('');
  const hardestRows = hardest.ranked.length === 0
    ? '<p>No question has been in 5 finished tries yet, so none can be ranked.</p>'
    : `<table><thead><tr><th scope="col">Hardest</th><th scope="col">Question</th><th scope="col">Concept</th><th scope="col">Correct</th><th scope="col" class="num">Percent</th></tr></thead><tbody>${
      hardest.ranked.map((q, i) => `<tr><td class="num">${i + 1}</td><td>Question ${q.index + 1}: <span dir="auto">${esc(q.title)}</span></td><td>${esc(q.conceptTitle)}</td><td>${q.right} of ${q.seen}</td><td class="num">${q.percent}%</td></tr>`).join('')
    }</tbody></table>`;
  const extra = [
    hardest.notEnough.length > 0 ? `${hardest.notEnough.length} ${hardest.notEnough.length === 1 ? 'question has' : 'questions have'} been in fewer than 5 finished tries.` : '',
    hardest.notDrawn.length > 0 ? `${hardest.notDrawn.length} ${hardest.notDrawn.length === 1 ? 'question has' : 'questions have'} not been tried yet.` : '',
  ].filter(Boolean).join(' ');
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Class report: ${esc(input.quizName)}</title><style>${CSS}</style></head>
<body>
<p class="brand">Code Orbit</p>
<h1>Class report: <span dir="auto">${esc(input.quizName)}</span></h1>
<p class="meta">${input.courseName ? `<span dir="auto">${esc(input.courseName)}</span> · ` : ''}Made ${esc(whenText(input.generatedAt))}. Results are for practice, not official grades. Nicknames are not verified.</p>
<h2>Class snapshot</h2>
<table class="snapshot"><tbody>${snapshotRows}</tbody></table>
<p class="note">${s.withFinished} of ${s.nicknames} nicknames have a finished try · ${s.unfinishedTries} unfinished ${s.unfinishedTries === 1 ? 'try' : 'tries'} · Each try has ${s.perTry} ${s.perTry === 1 ? 'question' : 'questions'}.</p>
<h2>Teach next</h2>
${teachRows}
<h2>Concept scores</h2>
<p class="note">70% or more: doing well · 50-69%: needs practice · Under 50%: teach again · — No finished try with this concept yet · * Fewer than 3 questions</p>
<table><thead>${head}</thead><tbody>${heatRows}</tbody></table>
<h2>Hardest questions</h2>
${hardestRows}
${extra ? `<p class="note">${esc(extra)}</p>` : ''}
<p class="foot">Results delete themselves after ${RETENTION_DAYS} days. Unofficial practice quiz. Not made or approved by Logiscool.</p>
</body>
</html>`;
}

/**
 * Opens the report in a new window and prints it. Returns false when the browser blocked the window, so
 * the caller can download the report instead. The report page has no scripts of its own.
 */
export function openPrintReport(html: string): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.setTimeout(() => win.print(), 250);
  return true;
}
