import type { QuestionDef } from '../quiz/content';

/** Made-up questions in the form teachers will write them: one for each answer type. */
export const SAMPLES: QuestionDef[] = [
  {
    kind: 'fixed', id: 'sample-single', sectionId: 's3', title: 'Choose one, with a very long name',
    fixed: {
      answerType: 'single',
      prompt: 'A variable is called score. Which name is the clearest for a variable that counts lives?',
      explanation: 'A good name is short and says what the variable is for.\nlivesLeft does both.',
      options: [
        { id: 'a', text: 'livesLeft' },
        { id: 'b', text: 'x' },
        { id: 'c', text: 'theNumberOfLivesThatThePlayerStillHas'.repeat(6).slice(0, 200) },
      ],
      correctIds: ['a'],
      accepted: [],
    },
  },
  {
    kind: 'fixed', id: 'sample-multiple', sectionId: 's3', title: 'Choose all, in Arabic with code',
    fixed: {
      answerType: 'multiple',
      prompt: 'نفّذ البرنامج set total to -5 ثم increment total by: 3 مرة واحدة. ما الجمل الصحيحة؟',
      explanation: 'يبدأ المتغير total بالقيمة -5. بعد إضافة 3 تصبح القيمة -5 + 3 = -2. العدد -2 أصغر من 0.',
      options: [
        { id: 'a', text: 'القيمة النهائية هي -2' },
        { id: 'b', text: 'القيمة النهائية هي 8' },
        { id: 'c', text: 'الشرط total < 0 صحيح في النهاية' },
        { id: 'd', text: 'تتغير القيمة 3 مرات' },
      ],
      correctIds: ['a', 'c'],
      accepted: [],
    },
  },
  {
    kind: 'fixed', id: 'sample-text', sectionId: 's4', title: 'Type an answer, with a missing picture',
    fixed: {
      answerType: 'text',
      prompt: 'Look at the picture. How many stars does the rocket fly past?',
      explanation: 'There are 3 stars between the Moon and Mars. You can type 3 or three.',
      picture: {
        file: 'missing-rocket-map.png',
        alt: 'A rocket flies past 3 stars on its way from the Moon to Mars.',
      },
      options: [],
      correctIds: [],
      accepted: ['3', 'three'],
    },
  },
  {
    kind: 'fixed', id: 'sample-order', sectionId: 's7', title: 'Put in order',
    fixed: {
      answerType: 'order',
      prompt: 'A cat says hello when the dog calls it. Put the steps in the order they happen.',
      explanation: 'The dog must send the signal before the cat can receive it.',
      options: [
        { id: 'a', text: 'The player clicks the dog' },
        { id: 'b', text: 'The dog sends the signal hello' },
        { id: 'c', text: 'The cat receives the signal hello' },
        { id: 'd', text: 'The cat says "Hello!" for 2 seconds' },
      ],
      correctIds: [],
      accepted: [],
    },
  },
];
