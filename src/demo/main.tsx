import { render } from 'preact';
import { useState } from 'preact/hooks';
import type { Answer, Attempt } from '../data/schema';
import { createAttempt } from '../quiz/attempt';
import { buildContent, builtInQuestions } from '../quiz/content';
import { STARTER_COURSES } from '../quiz/courses';
import { drawnContent, drawQuestions } from '../quiz/draw';
import { isCorrect } from '../quiz/marking';
import { cryptoRng } from '../quiz/random';
import { Layout } from '../ui/Layout';
import { Question } from '../ui/Question';
import '../student/student.css';

// Class demo: practice quiz that runs only in this browser. Nothing is saved or sent anywhere.
const PER_TRY = 20;

function newTry(): Attempt {
  const course = STARTER_COURSES[0]!;
  const content = buildContent(course, builtInQuestions(course.id));
  const picked = drawnContent(content, drawQuestions(content, PER_TRY, cryptoRng));
  return createAttempt(picked, cryptoRng);
}

function Demo() {
  const [attempt, setAttempt] = useState(newTry);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState(false);

  const qs = attempt.questions;
  const q = qs[index]!;
  const id = q.questionId;
  const checked = checks[id];
  const right = Object.values(checks).filter(Boolean).length;
  let streak = 0;
  for (let i = index; i >= 0; i--) {
    const c = checks[qs[i]!.questionId];
    if (c === true) streak++;
    else break;
  }

  const restart = () => {
    setAttempt(newTry());
    setIndex(0);
    setAnswers({});
    setChecks({});
    setDone(false);
    window.scrollTo(0, 0);
  };
  const go = (i: number) => {
    setIndex(i);
    window.scrollTo(0, 0);
  };

  if (done) {
    const pct = Math.round((right / qs.length) * 100);
    return (
      <Layout area="plain" title="Your result">
        <section class="panel stack">
          <p><strong>{right} of {qs.length} right ({pct}%).</strong></p>
          <p>{pct >= 70 ? 'Great work!' : 'Good practice! Try again to get better.'}</p>
          <button type="button" class="btn" onClick={restart}>Try again with new questions</button>
        </section>
      </Layout>
    );
  }

  return (
    <Layout area="plain" title="Code Orbit practice (class demo)">
      <p class="message">Demo for class. Nothing is saved. Answer, press Check, and see if you are right.</p>
      <section class="panel stack quiz-panel">
        <div class="row between">
          <h2 id="question-heading">Question {index + 1} of {qs.length}</h2>
          <span class="small soft">Right so far: {right}{streak >= 2 ? `  ·  ${streak} in a row!` : ''}</span>
        </div>
        <Question
          key={id}
          question={q}
          answer={answers[id]}
          onAnswer={(a) => { if (checked === undefined) setAnswers({ ...answers, [id]: a }); }}
          {...(checked !== undefined ? { review: { correct: checked } } : {})}
        />
        {checked === undefined ? (
          <div class="check-row">
            <button type="button" class="btn" disabled={!answers[id]}
              onClick={() => setChecks({ ...checks, [id]: isCorrect(q, answers[id]) })}>
              Check
            </button>
          </div>
        ) : null}
        <div class="row between quiz-actions">
          <div class="row">
            <button type="button" class="btn alt" disabled={index === 0} onClick={() => go(index - 1)}>Previous</button>
            <button type="button" class="btn alt" disabled={index === qs.length - 1} onClick={() => go(index + 1)}>Next</button>
          </div>
          <button type="button" class="btn" onClick={() => setDone(true)}>Finish</button>
        </div>
      </section>
    </Layout>
  );
}

render(<Demo />, document.getElementById('app')!);
