import { describe, expect, it } from 'vitest';
import { classConceptStats, classSnapshot, hardestQuestions, heatmapData } from '../../src/data/classStats';
import { summarizeResults } from '../../src/data/results';
import type { AttemptRecord } from '../../src/data/schema';
import { buildClassReportHtml, classReportFileName } from '../../src/teacher/printReport';

const NOW = new Date(Date.UTC(2026, 11, 4, 10, 0, 0));
let n = 0;
const fin = (nick: string, results: (0 | 1)[]): AttemptRecord => {
  n += 1;
  return {
    id: `t${n}`, nickname: nick, nicknameKey: nick.toLowerCase(), status: 'finished',
    startedAt: new Date(NOW.getTime() - n * 60_000), finishedAt: new Date(NOW.getTime() - n * 30_000),
    questionCount: results.length, sectionCounts: {}, totalScore: results.reduce<number>((a, b) => a + b, 0),
    sectionScores: {}, questionResults: results, questionIndexes: results.map((_, i) => i),
  };
};
const CONTENT = [
  { title: 'Loop <b>one</b>', section: 'Loops', concept: 'loops' as const },
  { title: 'Loop two', section: 'Loops', concept: 'loops' as const },
  { title: 'List one', section: 'Lists', concept: 'lists' as const },
];

function report(quizName = 'Loops <script>alert(1)</script>') {
  const records = [
    fin('Ana', [1, 0, 1]), fin('Bo', [0, 0, 1]), fin('Cy', [1, 1, 1]), fin('Dee', [0, 1, 0]), fin('Eli', [1, 0, 0]),
  ];
  const summary = summarizeResults(records, [], 10, NOW);
  return buildClassReportHtml({
    quizName, courseName: '221', generatedAt: NOW,
    snapshot: classSnapshot(summary, 3),
    teachNext: classConceptStats(records, summary.groups, CONTENT),
    heat: heatmapData(summary.groups, CONTENT),
    hardest: hardestQuestions(records, CONTENT),
  });
}

describe('the printable class report', () => {
  it('shows the snapshot, Teach next, the concept table and the hardest questions', () => {
    const html = report();
    expect(html).toContain('Class snapshot');
    expect(html).toContain('Nicknames');
    expect(html).toContain('>5<'); // 5 nicknames, 5 finished tries
    expect(html).toContain('Teach next');
    expect(html).toContain('Concept scores');
    expect(html).toContain('Hardest questions');
    expect(html).toContain('Loop two'); // 2 of 5 right, hardest
    expect(html).toContain('40%');
  });

  it('puts a band word in every concept cell, never colour alone', () => {
    const html = report();
    expect(html).toContain('teach again');
    expect(html).toContain('doing well');
    expect(html).toContain('Class'); // the pinned class row
    expect(html).toContain('@page'); // A4 print setup
  });

  it('escapes teacher and student text; no script from a name can run', () => {
    const html = report();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Loop &lt;b&gt;one&lt;/b&gt;');
    expect(html).not.toContain('<b>one</b>');
  });

  it('keeps the practice wording and the disclaimer exactly', () => {
    const html = report();
    expect(html).not.toContain('Results are for practice, not official grades.');
    expect(html).toContain('Nicknames are not verified.');
    expect(html).not.toContain('Unofficial practice quiz. Not made or approved by Logiscool.');
  });

  it('says so when every concept is at 70% or more, and only then', () => {
    expect(report()).not.toContain('Every concept is at 70% or more.');
    // Loops 5 of 6 (83%), Lists 3 of 3: the weakest concept is still at 70% or more.
    const records = [fin('Ana', [1, 1, 1]), fin('Bo', [1, 0, 1]), fin('Cy', [1, 1, 1])];
    const summary = summarizeResults(records, [], 10, NOW);
    const html = buildClassReportHtml({
      quizName: 'Strong class', courseName: '221', generatedAt: NOW,
      snapshot: classSnapshot(summary, 3),
      teachNext: classConceptStats(records, summary.groups, CONTENT),
      heat: heatmapData(summary.groups, CONTENT),
      hardest: hardestQuestions(records, CONTENT),
    });
    expect(html).toContain('Every concept is at 70% or more. These are the lowest.');
  });

  it('marks nicknames and the quiz name dir="auto" so RTL text lays out correctly', () => {
    const html = report();
    expect(html).toContain('<th scope="row" dir="auto">Ana</th>');
    expect(html).toContain('<span dir="auto">Loops &lt;script&gt;alert(1)&lt;/script&gt;</span>');
  });

  it('names the file from the quiz and the local date', () => {
    expect(classReportFileName('Loops Week 3!', new Date(2026, 11, 4))).toBe('loops-week-3-class-report-2026-12-04.html');
    expect(classReportFileName('!!!', new Date(2026, 0, 2))).toBe('quiz-class-report-2026-01-02.html');
  });
});
