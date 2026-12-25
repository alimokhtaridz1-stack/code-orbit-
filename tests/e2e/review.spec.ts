import { expect, test, type Locator, type Page } from '@playwright/test';

const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
const IDS = ['1', '2', '3', '4', '5', '6', '7', '8']
  .flatMap((n) => ['A', 'B', 'C', 'D', 'E', 'F'].map((l) => n + l))
  .concat(['9A', '9B', '9C', '9D', '9E', '9F', '9G', '9H'])
  .concat(['10A', '10B', '10C', '10D', '11A', '11B', '11C', '11D'])
  .concat(['12A', '12B', '12C', '12D', '12E', '12F', '12G', '12H', '12I', '12J']);
/** The Mix types of 312, M1A ... M9I, as many per section as the catalogue has. */
const MIX_COUNTS = [18, 17, 15, 13, 12, 12, 8, 10, 9];
const MIX_IDS = MIX_COUNTS.flatMap((count, i) => Array.from({ length: count }, (_, k) => `M${i + 1}${String.fromCharCode(65 + k)}`));
/** The Python types of 431, P1A ... P8J, as many per section as the catalogue has. */
const PY_COUNTS = [14, 14, 14, 12, 12, 16, 13, 10];
const PY_IDS = PY_COUNTS.flatMap((count, i) => Array.from({ length: count }, (_, k) => `P${i + 1}${String.fromCharCode(65 + k)}`));
/** The types of one group: 1 gives 1A-1F, not 10A-11D. */
const ofGroup = (n: string): string[] => IDS.filter((id) => new RegExp(`^${n}[A-Z]$`).test(id));
const PAGES = [
  '/review.html', '/', '/teacher.html', '/privacy.html',
  '/review.html?layout=student', '/review.html?layout=teacher',
];

const card = (page: Page, id: string): Locator => page.locator(`#type-${id}`);
const keyOf = (c: Locator): Locator => c.locator('.answer-key');
const codeText = (c: Locator): Promise<string[]> => c.locator('.code-text p').allTextContents();
const button = (c: Locator, name: string | RegExp): Locator => c.getByRole('button', { name });
const orderTexts = (c: Locator): Promise<string[]> => c.locator('.order-item .order-text').allTextContents();
/** The correct answer the page shows, as a list of texts. */
const shownKey = (c: Locator): Promise<string[]> => keyOf(c).locator('.shown-value').allTextContents();

async function check(c: Locator, expected: 'Right' | 'Not right') {
  await button(c, 'Check my answer').click();
  await expect(c.locator('.try-result')).toHaveText(expected);
}

/** Puts the items in this order, using only the keyboard. */
async function sortWithKeyboard(page: Page, c: Locator, wanted: string[]) {
  for (let to = 0; to < wanted.length; to++) {
    for (let from = (await orderTexts(c)).indexOf(wanted[to]!); from > to; from--) {
      await c.locator('.order-item').nth(from).getByRole('button', { name: /^Move up/ }).focus();
      await page.keyboard.press('Enter');
      await expect(c.locator('.order-text').nth(from - 1)).toHaveText(wanted[to]!);
    }
  }
}

/** Answers with the keyboard, using the correct answer that the page shows. */
async function answerCorrectly(page: Page, c: Locator) {
  const key = await shownKey(c);
  if (await c.locator('.order-item').count()) {
    await sortWithKeyboard(page, c, key);
    await button(c, 'Use this order').focus();
    await page.keyboard.press('Enter');
  } else if ((await c.getByRole('radio').count()) || (await c.getByRole('checkbox').count())) {
    const labels = await c.locator('.choice-label').allTextContents();
    for (const text of key) {
      const input = c.locator('.choice').nth(labels.indexOf(text)).locator('input');
      await input.focus();
      await page.keyboard.press('Space');
      await expect(input).toBeChecked();
    }
  } else {
    await c.getByRole('textbox').focus();
    await page.keyboard.type(key[0]!);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/review.html');
  await expect(page.locator('.type-card').first()).toBeVisible();
});

test.describe('review page', () => {
  test('shows all 293 types in section order (74 Blox, then 114 Mix, then 105 Python), with the details the trainer needs', async ({ page }) => {
    await expect(page.locator('.type-card')).toHaveCount(293);
    const ids = await page.locator('.type-card').evaluateAll((els) => els.map((e) => e.id.replace('type-', '')));
    // Grouped by section, in exam concept order: Start, Coordinates, Loops, Nested loops, Signals, Cloning,
    // Signals and cloning, Lists, Mix.
    const g = (n: string) => ofGroup(n);
    expect(ids).toEqual([
      ...g('10'), '12G', ...g('4'), '12A', '12B', ...g('1'), ...g('2'), ...g('3'), ...g('7'), '12H',
      ...g('8'), '12E', '12F', ...g('11'), ...g('5'), ...g('6'), '12C', '12D', ...g('9'), '12I', '12J', ...MIX_IDS, ...PY_IDS,
    ]);
    await expect(page.getByText(NOTICE, { exact: true })).toHaveCount(0);
    await expect(page.getByText('only for the teacher').first()).toBeVisible();
    await expect(page.getByText('not part of the published site').first()).toBeVisible();
    const c = card(page, '3A');
    await expect(c.getByRole('heading', { name: /3A.*Nested loops: add the inner count/ })).toBeVisible();
    for (const text of ['221 and 212', '221 L16 (nested loops)', 'Outer rounds A: 2 to 4', 'Start value C: 0 to 20']) {
      await expect(c.getByText(text).first()).toBeVisible();
    }
    await expect(card(page, '9D').getByText('212 L14 builds text in a loop')).toBeVisible();
    // The level is for teachers: it is on the review card.
    await expect(card(page, '1D').locator('dd', { hasText: /^Easy$/ })).toBeVisible();
    await expect(card(page, '1C').locator('dd', { hasText: /^Hard$/ })).toBeVisible();
    // Mix types: course 312, a Python code box with line numbers, and the level for teachers.
    const m = card(page, 'M2F');
    await expect(m.locator('dd', { hasText: /^312$/ })).toBeVisible();
    await expect(m.locator('dd', { hasText: /^Hard$/ })).toBeVisible();
    await expect(m.locator('.code-python .py-number').first()).toHaveText('1');
    await expect(m.locator('.code-python .py-keyword').first()).toHaveText('when');
    // Python types: course 431, the Python code box, console-style output choices, and the level for teachers.
    const p = card(page, 'P4H');
    await expect(p.locator('dd', { hasText: /^431$/ })).toBeVisible();
    await expect(p.locator('dd', { hasText: /^Hard$/ })).toBeVisible();
    await expect(p.locator('.code-python .py-number').first()).toHaveText('1');
    await expect(card(page, 'P5A').locator('.choice-out').first()).toBeVisible();
    await expect(card(page, 'P6B').getByText('431 L6 and L12').first()).toBeVisible();
    for (const id of [...IDS, ...MIX_IDS, ...PY_IDS]) {
      expect((await shownKey(card(page, id))).length, id).toBeGreaterThan(0);
      expect(await keyOf(card(page, id)).locator('.explanation p').count(), id).toBeGreaterThan(0);
    }
  });

  test('asks the trainer to check only the wording that was not seen', async ({ page }) => {
    const noted = await page
      .locator('.type-card', { hasText: 'Please check in SchoolCode' })
      .evaluateAll((els) => els.map((e) => e.id));
    // Broadcast, When I Receive, key pressed, add to list and increment X position were seen in the lesson quizzes.
    expect(noted).toEqual(['type-8A', 'type-8B', 'type-8C', 'type-8D', 'type-8E', 'type-8F', 'type-5C', 'type-12I', 'type-M1E']);
  });

  test('can jump to a section', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await expect(nav.getByRole('listitem')).toHaveText([
      '1Start', '2Coordinates', '3Loops', '4Nested loops', '5Signals', '6Cloning', '7Signals and cloning', '8Lists', '9Mix',
      '10312: Blocks and code', '11312: Conditions and loops', '12312: Lists', '13312: Functions', '14312: Sum, count and conditional sum',
      '15312: Minimum, maximum and average', '16312: Linear search', '17312: Sorting and swap', '18312: Mix',
      '19431: Printing and text', '20431: Variables and types', '21431: Conditions', '22431: While loops', '23431: For loops and range',
      '24431: Lists', '25431: Working with lists', '26431: Mix',
    ]);
    const signals = nav.getByRole('link', { name: /^5\s*Signals$/ });
    await signals.click();
    await expect(page.locator('#section-s5 h2')).toBeInViewport();
    // The link for the part on screen is marked current.
    await expect(signals).toHaveAttribute('aria-current', 'true');
  });

  test('the shown answer is correct for all 293 types, using only the keyboard', async ({ page }) => {
    test.setTimeout(900_000);
    for (const id of [...IDS, ...MIX_IDS, ...PY_IDS]) {
      await test.step(id, async () => {
        await answerCorrectly(page, card(page, id));
        await check(card(page, id), 'Right');
      });
    }
  });

  test('a wrong or missing answer is not marked correct', async ({ page }) => {
    const c = card(page, '3A');
    await check(c, 'Not right');
    const key = (await shownKey(c))[0]!;
    const texts = await c.locator('.choice-label').allTextContents();
    await c.getByRole('radio', { name: texts.find((t) => t !== key)!, exact: true }).check();
    await check(c, 'Not right');
  });

  test('New values changes the values and the answer together', async ({ page }) => {
    const c = card(page, '3A');
    // Works out the answer from the code alone, not from the answer key.
    const work = async () => {
      const text = (await codeText(c)).join(' ');
      const found = text.match(/Set total to (\d+) Repeat (\d+) times: Repeat (\d+) times: Increment total by: (\d+)/);
      const [start, outer, inner, add] = found!.slice(1).map(Number) as [number, number, number, number];
      return { text, answer: String(start + outer * inner * add) };
    };
    const answers = new Set<string>();
    let now = await work();
    for (let i = 0; i < 6; i++) {
      expect(await shownKey(c)).toEqual([now.answer]);
      await expect(keyOf(c).locator('.explanation')).toContainText(`So the final value of total is ${now.answer}.`);
      answers.add(now.answer);
      await c.getByRole('radio').first().check();
      await button(c, /^New values/).click();
      await expect.poll(async () => (await work()).text).not.toBe(now.text);
      await expect(c.getByRole('radio', { checked: true })).toHaveCount(0);
      now = await work();
    }
    expect(answers.size).toBeGreaterThan(1);
  });

  test('New values changes every type', async ({ page }) => {
    test.setTimeout(450_000);
    for (const id of [...IDS, ...MIX_IDS, ...PY_IDS]) {
      const q = card(page, id).locator('.question');
      const before = await q.innerHTML();
      await button(card(page, id), /^New values/).click();
      await expect.poll(() => q.innerHTML(), { message: id }).not.toBe(before);
    }
  });
});

test.describe('answers', () => {
  test('single: one real radio group, chosen with arrow keys, with clear focus', async ({ page }) => {
    const c = card(page, '4A');
    await expect(c.getByRole('radio')).toHaveCount(4);
    await expect(c.getByRole('radiogroup')).toHaveCount(1);
    await c.getByRole('radio').first().focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await expect(c.getByRole('radio').nth(1)).toBeChecked();
    await expect(c.getByRole('radio', { checked: true })).toHaveCount(1);
    expect(await c.locator('.choice').nth(1).evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('solid');
  });

  test('multiple: real checkboxes, chosen and cleared with Space', async ({ page }) => {
    const box = card(page, '5B').getByRole('checkbox');
    await expect(box).toHaveCount(4);
    await box.nth(0).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(box.nth(0)).toBeChecked();
    await expect(box.nth(1)).toBeChecked();
    await page.keyboard.press('Space');
    await expect(box.nth(1)).not.toBeChecked();
  });

  test('order: Move buttons keep focus on the item and announce the move', async ({ page }) => {
    const c = card(page, '1A');
    const before = await orderTexts(c);
    const moved = before[1]!;
    await c.locator('.order-item').nth(1).getByRole('button', { name: /^Move up/ }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => orderTexts(c)).toEqual([before[1], before[0], ...before.slice(2)]);
    // It is now first, so Move up is aria-disabled and focus goes to the item's other button.
    const down = button(c, new RegExp(`^Move down: ${moved}$`));
    await expect(down).toBeFocused();
    await expect(button(c, new RegExp(`^Move up: ${moved}$`))).toHaveAttribute('aria-disabled', 'true');
    const status = c.locator('.order-status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(status).toContainText(`${moved} is now 1 of ${before.length}.`);
    await page.keyboard.press('Enter');
    await expect.poll(() => orderTexts(c)).toEqual(before);
    await expect(down).toBeFocused();
  });

  test('order: Use this order records the shown order', async ({ page }) => {
    const c = card(page, '1C');
    const shown = await orderTexts(c);
    // The results toggle says whether the results view is on.
    await expect(button(c, 'Show results view')).toHaveAttribute('aria-pressed', 'false');
    await button(c, 'Show results view').click();
    await expect(button(c, 'Show question')).toHaveAttribute('aria-pressed', 'true');
    await expect(c.locator('.your-answer')).toContainText('No answer');
    await button(c, 'Show question').click();
    await expect(button(c, 'Show results view')).toHaveAttribute('aria-pressed', 'false');
    await button(c, 'Use this order').click();
    await expect(c.getByText('This order is your answer.').first()).toBeVisible();
    await button(c, 'Show results view').click();
    // The recorded order is shown back: in Your answer, or in Correct answer when it was right.
    const verdict = await c.locator('.verdict').textContent();
    const box = verdict === 'Right' ? '.correct-answer' : '.your-answer';
    expect(await c.locator(`${box} .shown-value`).allTextContents()).toEqual(shown);
  });

  test('order: dragging works with a mouse', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'a phone has no mouse');
    const c = card(page, '1A');
    const before = await orderTexts(c);
    await c.locator('.order-item').nth(1).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const from = (await c.locator('.order-item').first().locator('.drag-handle').boundingBox())!;
    const to = (await c.locator('.order-item').nth(2).boundingBox())!;
    const x = from.x + from.width / 2;
    await page.mouse.move(x, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, to.y + to.height * 0.8, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => orderTexts(c)).toEqual([before[1], before[2], before[0], ...before.slice(3)]);
    await expect(c.locator('.order-status')).toContainText(`${before[0]} is now 3 of ${before.length}.`);
    await expect(c.locator('.order-item').nth(2).locator('button:focus')).toHaveCount(1);
  });

  test('order: dragging works with touch and does not scroll the page', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'touch is tested on the phone screen');
    const c = card(page, '1A');
    const before = await orderTexts(c);
    await c.locator('.order-item').nth(1).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const from = (await c.locator('.order-item').nth(2).locator('.drag-handle').boundingBox())!;
    const to = (await c.locator('.order-item').first().boundingBox())!;
    const x = from.x + from.width / 2;
    const y0 = from.y + from.height / 2;
    const y1 = to.y + to.height * 0.2;
    const scroll = await page.evaluate(() => scrollY);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 8 }] });
    }
    expect(await page.evaluate(() => scrollY)).toBe(scroll);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => orderTexts(c)).toEqual([before[2], before[0], before[1], ...before.slice(3)]);
  });
});

test.describe('review mode', () => {
  test('a blank answer says No answer, and the result does not rely on colour', async ({ page }) => {
    for (const id of ['1A', '2A', '3A', '5A', '7A']) {
      const key = await shownKey(card(page, id));
      await button(card(page, id), 'Show results view').click();
      const q = card(page, id).locator('.question');
      await expect(q.locator('.your-answer')).toContainText('No answer');
      await expect(q.locator('.verdict')).toHaveText('Not right');
      await expect(q.locator('.verdict svg')).toHaveCount(1);
      expect(await q.locator('.correct-answer .shown-value').allTextContents()).toEqual(key);
      expect(await q.locator('.explanation p').count()).toBeGreaterThan(0);
      await expect(q.locator('input:enabled, button:enabled')).toHaveCount(0);
    }
  });

  test('shows the answer the student gave', async ({ page }) => {
    const c = card(page, '7B');
    const key = (await shownKey(c))[0]!;
    await c.getByRole('textbox').fill('   ');
    await button(c, 'Show results view').click();
    await expect(c.locator('.your-answer')).toContainText('No answer');
    await button(c, 'Show question').click();
    await c.getByRole('textbox').fill(` ${key} `);
    await button(c, 'Show results view').click();
    await expect(c.locator('.verdict')).toHaveText('Right');
    // A right answer shows one box: it is the correct answer.
    await expect(c.locator('.correct-answer .shown-value')).toHaveText(key);
  });
});

test.describe('code and drawings', () => {
  test('each code style has one text version, with the nesting', async ({ page }) => {
    const blox = await codeText(card(page, '3B'));
    expect(blox[0]).toBe('When Started');
    expect(blox.filter((l) => /^Repeat \d+ times:$/.test(l))).toHaveLength(2);
    expect(blox.filter((l) => l === 'End repeat')).toHaveLength(2);
    expect(await codeText(card(page, '5C')))
      .toContainEqual(expect.stringMatching(/^If \d+ is less than value of number then:$/));
    expect((await codeText(card(page, '3C'))).join(' ')).toMatch(/Decrement total by: \d/);
    expect((await codeText(card(page, '7A'))).join(' ')).toMatch(
      /^Script 1: When the A key is pressed Repeat \d times: Send the signal sign Wait \d+ seconds End repeat Script 2: When the signal sign is received Turn the motor$/,
    );
    expect((await codeText(card(page, '8A'))).join(' ')).toMatch(
      /Repeat until counter is less than \d: Create clone of: self Decrement counter by: 1 End repeat$/,
    );
    const steps = await codeText(card(page, '6C'));
    expect(steps).toContainEqual(expect.stringMatching(/^Step 3: Repeat while index is less than \d:$/));
    expect(steps).toContain('Step 3.1.1: Add 1 to score');
    expect(steps.slice(-2)).toEqual(['Step 3.2: Add 1 to index', 'End repeat']);

    for (const id of IDS.filter((i) => !i.startsWith('1'))) {
      const code = card(page, id).locator('.question .code');
      await expect(code).toHaveCount(1);
      await expect(code.locator('.code-visual')).toHaveAttribute('aria-hidden', 'true');
      await expect(code.locator('.code-text')).toHaveCount(1);
    }
    const snapshot = await card(page, '3A').locator('.code').ariaSnapshot();
    expect(snapshot.match(/total to/gi)).toHaveLength(1);
  });

  test('blocks keep their exact text, with light pills for values', async ({ page }) => {
    const go = card(page, '4C').locator('.blk', { hasText: 'go to X:' });
    expect(await go.textContent()).toMatch(/^go to X: -?\d+ Y: -?\d+$/);
    await expect(go.locator('.slot')).toHaveCount(2);
    const change = card(page, '4C').locator('.blk', { hasText: 'increment X position by:' });
    expect(await change.textContent()).toMatch(/^increment X position by: \d+$/);
    await expect(change.locator('.slot').first()).toHaveText('X position');
    const add = card(page, '5B').locator('.blk', { hasText: 'as last' });
    expect(await add.textContent()).toBe('add value of number to myList as last');
    expect(await add.locator('.slot').allTextContents()).toEqual(['number', 'myList']);
    expect(await card(page, '8A').locator('.blk').first().textContent()).toBe('When Started');
  });

  test('block text wraps inside the code panel, so nothing is cut off (5A, 5C and every block style)', async ({ page }) => {
    // The owner saw "as last" cut off on the right of 5A and 5C on a narrow screen.
    const overflow = (panel: Locator) => panel.evaluate((el) => {
      const out: string[] = [];
      if (el.scrollWidth > el.clientWidth) out.push(`panel scrolls: ${el.scrollWidth} > ${el.clientWidth}`);
      const right = el.getBoundingClientRect().right;
      for (const b of el.querySelectorAll<HTMLElement>('.blk')) {
        if (b.scrollWidth > b.clientWidth) out.push(`block text overflows: ${b.textContent}`);
        if (b.getBoundingClientRect().right > right + 0.5) out.push(`block passes the panel edge: ${b.textContent}`);
      }
      return out;
    });
    for (const id of ['5A', '5C']) {
      const panel = card(page, id).locator('.code');
      await expect(panel.locator('.blk', { hasText: 'as last' })).toBeVisible();
      expect(await overflow(panel), id).toEqual([]);
    }
    for (const panel of await page.locator('.code-blox, .code-scratch').all()) {
      expect(await overflow(panel), await panel.locator('.code-text').textContent() ?? '').toEqual([]);
    }
  });

  test('LEGO-style icons follow the script position', async ({ page }) => {
    // The loop icon is under the blocks inside the loop, next to the round count.
    const icons = (id: string) =>
      card(page, id).locator('.lego-script').evaluateAll((rows) =>
        rows.map((r) => [...r.querySelectorAll('[data-icon]')].map((i) => i.getAttribute('data-icon'))));
    expect(await icons('7A')).toEqual([['key', 'send', 'hourglass', 'loop'], ['receive', 'motor']]);
    expect(await icons('7C')).toEqual([['key', 'hourglass', 'send', 'hourglass', 'loop'], ['receive', 'motor']]);
  });

  test('drawing choices share one scale, show the start and have neutral descriptions', async ({ page }) => {
    for (const id of ['2A', '2B', '2C']) {
      const c = card(page, id);
      const drawings = c.locator('.choice svg.drawing');
      await expect(drawings).toHaveCount(4);
      const data = await drawings.evaluateAll((els) => els.map((e) => ({
        box: e.getAttribute('viewBox')!,
        role: e.getAttribute('role'),
        label: e.getAttribute('aria-label')!,
        dot: [...e.querySelectorAll('.start-dot')].map((d) => [d.getAttribute('cx'), d.getAttribute('cy')]),
        points: [...e.querySelectorAll('.pen-line')].flatMap((l) => {
          const n = (name: string) => Number(l.getAttribute(name));
          return [[n('x1'), n('y1')], [n('x2'), n('y2')]];
        }),
      })));
      expect(new Set(data.map((d) => d.box)).size).toBe(1);
      expect(new Set(data.map((d) => d.label)).size).toBe(4);
      const [x, y, w, h] = data[0]!.box.split(' ').map(Number) as [number, number, number, number];
      for (const d of data) {
        expect(d.role).toBe('img');
        expect(d.dot).toEqual([['0', '0']]);
        expect(d.label).toMatch(/^\d+ lines?\. Line 1 joins \(/);
        expect(d.label).not.toMatch(/correct|answer|stairs|square|dashed/i);
        for (const [px, py] of d.points) {
          expect(px! > x && px! < x + w && py! > y && py! < y + h).toBe(true);
        }
      }
      expect(await c.locator('.choice-label').allTextContents()).toEqual([1, 2, 3, 4].map((n) => `Drawing ${n}`));
      if (id === '2C') {
        // 2C draws straight up from the start. Up is a smaller y in SVG.
        const ys = data.flatMap((d) => d.points.map((p) => p[1]!));
        expect(Math.min(...ys)).toBeLessThan(0);
        expect(Math.max(...ys)).toBe(0);
      }
    }
    await expect(card(page, '1B').locator('.target svg.drawing'))
      .toHaveAttribute('aria-label', /^Target drawing\. 3 lines\. Line 1 joins/);
  });

  test('text has enough contrast', async ({ page }) => {
    await button(card(page, '3A'), 'Show results view').click();
    const bad = await page.evaluate(() => {
      type Rgb = [number, number, number, number];
      const rgba = (s: string): Rgb => {
        const m = s.match(/[\d.]+/g)!.map(Number);
        return [m[0]!, m[1]!, m[2]!, m[3] ?? 1];
      };
      const light = (c: Rgb) => {
        const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      };
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('#app *')) {
        const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
        if (!own || el.closest('svg, .visually-hidden, :disabled') || !el.getClientRects().length) continue;
        let holder: HTMLElement | null = el;
        while (holder && rgba(getComputedStyle(holder).backgroundColor)[3] < 1) holder = holder.parentElement;
        if (!holder) { out.push(`no background: ${el.className}`); continue; }
        const a = light(rgba(getComputedStyle(el).color));
        const b = light(rgba(getComputedStyle(holder).backgroundColor));
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 4.5) out.push(`${ratio.toFixed(2)} ${el.tagName}.${el.className}: ${el.textContent!.slice(0, 30)}`);
      }
      return out;
    });
    expect(bad).toEqual([]);
  });
});

test.describe('teacher text', () => {
  test('Arabic runs right to left, but its code and numbers stay left to right', async ({ page }) => {
    const c = page.locator('#sample-multiple');
    const prompt = c.locator('.prompt');
    const choice = c.locator('.choice-label', { hasText: '-2' }).first();
    await expect(prompt).toContainText('set total to -5');
    for (const el of [prompt, choice]) {
      await expect(el).toHaveAttribute('dir', 'auto');
      expect(await el.evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
    }
    /** Where each visible character of `part` starts, from left to right on the screen. */
    const lefts = (el: Locator, part: string) =>
      el.evaluate((root, text) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const at = n.textContent!.indexOf(text);
          if (at < 0) continue;
          return [...text].map((_, i) => {
            const r = document.createRange();
            r.setStart(n!, at + i);
            r.setEnd(n!, at + i + 1);
            return r.getBoundingClientRect().left;
          });
        }
        return [];
      }, part);
    for (const xs of [await lefts(prompt, '-5'), await lefts(choice, '-2')]) {
      expect(xs).toHaveLength(2);
      expect(xs[0]!).toBeLessThan(xs[1]!);
    }
  });

  test('code stays left to right inside a right-to-left page', async ({ page }) => {
    await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    for (const id of ['3A', '7A', '8A', '9B']) {
      expect(await card(page, id).locator('.code').evaluate((e) => getComputedStyle(e).direction), id).toBe('ltr');
    }
  });

  test('a 200-character choice without spaces stays inside the page', async ({ page }) => {
    const label = page.locator('#sample-single .choice-label').filter({ hasText: /^\S{200}$/ });
    await expect(label).toHaveCount(1);
    const size = await label.evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const text = r.getBoundingClientRect();
      const box = e.closest('.choice')!.getBoundingClientRect();
      return { text: [text.left, text.right], box: [box.left, box.right] };
    });
    expect(size.box[0]!).toBeGreaterThanOrEqual(0);
    expect(size.box[1]!).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(size.text[0]!).toBeGreaterThanOrEqual(size.box[0]!);
    expect(size.text[1]!).toBeLessThanOrEqual(size.box[1]!);
  });

  test('has an example of all four fixed types, and they work with the keyboard', async ({ page }) => {
    await expect(page.locator('.sample-card')).toHaveCount(4);
    for (const type of ['single', 'multiple', 'text', 'order']) {
      await answerCorrectly(page, page.locator(`#sample-${type}`));
      await check(page.locator(`#sample-${type}`), 'Right');
    }
  });

  test('a picture that cannot load shows its description and a message', async ({ page }) => {
    const c = page.locator('#sample-text');
    await c.scrollIntoViewIfNeeded();
    await expect(c.getByText('This picture could not be loaded.')).toBeVisible();
    await expect(c.getByText('A rocket flies past 3 stars')).toBeVisible();
    await expect(c.locator('img')).toHaveCount(0);
  });

  test('a picture that loads is shown with its description', async ({ page }) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600"><rect width="1200" height="600" fill="teal"/></svg>';
    await page.route('**/images/*', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
    await page.reload();
    const image = page.locator('#sample-text').getByRole('img', { name: /A rocket flies past 3 stars/ });
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1200);
    const box = (await image.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await expect(page.getByText('This picture could not be loaded.')).toHaveCount(0);
  });
});

test.describe('look and shared parts', () => {
  test('Poppins loads from the site and no other websites are contacted', async ({ page, baseURL }) => {
    test.slow(); // opens six pages
    const urls: string[] = [];
    const errors: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      const url = m.location().url;
      // Chrome sometimes asks for a site icon. There is none yet.
      if (['error', 'warning'].includes(m.type()) && !url.endsWith('/favicon.ico')) errors.push(`${m.text()} ${url}`);
    });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByText(NOTICE, { exact: true })).toHaveCount(0);
      await expect(page.getByText('MyLogiBoard', { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      const loaded = await page.evaluate(async () => {
        const out: string[] = [];
        for (const weight of [400, 500, 600, 700]) {
          for (const text of ['a', 'ő']) {
            const faces = await document.fonts.load(`${weight} 16px Poppins`, text);
            out.push(`${weight} ${faces.map((f) => f.status).join()}`);
          }
        }
        return out;
      });
      expect(loaded).toEqual([400, 400, 500, 500, 600, 600, 700, 700].map((w) => `${w} loaded`));
      expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?Poppins/);
    }
    const origin = new URL(baseURL!).origin;
    expect(urls.filter((u) => /^(https?|wss?):/.test(u) && new URL(u).host !== new URL(origin).host)).toEqual([]);
    expect(urls.some((u) => /\/fonts\/poppins-.*\.woff2$/.test(u))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('only code and tables scroll sideways', async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByText(NOTICE, { exact: true })).toHaveCount(0);
      const problems = await page.evaluate(() => {
        const out: string[] = [];
        const width = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth > width) out.push(`page is ${document.documentElement.scrollWidth} wide`);
        for (const el of document.querySelectorAll<HTMLElement>('#app *')) {
          // The section links are one sideways row of chips on narrow screens, so they may scroll too.
          if (el.closest('.code, .table-scroll, .section-nav, .visually-hidden, .skip-link, svg')) continue;
          const box = el.getBoundingClientRect();
          if (box.width && (box.right > width + 1 || box.left < -1)) out.push(`outside: ${el.tagName}.${el.className}`);
          if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll|hidden/.test(getComputedStyle(el).overflowX)) {
            out.push(`scrolls or cuts: ${el.tagName}.${el.className}`);
          }
        }
        return out;
      });
      expect(problems, path).toEqual([]);
    }
  });

  test('layouts have the menu, profile, tabs and a locked item', async ({ page }, info) => {
    await page.goto('/review.html?layout=teacher');
    const menu = page.getByRole('navigation', { name: 'Teacher menu' });
    await expect(menu.locator('[aria-current="page"]')).toHaveText('Quizzes');
    await expect(page.getByRole('navigation', { name: 'Page tabs' }).locator('[aria-current="page"]')).toHaveText('Create link');
    await expect(page.getByText('Sample teacher', { exact: true })).toBeVisible();
    const m = (await menu.boundingBox())!;
    const main = (await page.getByRole('main').boundingBox())!;
    if (info.project.name === 'phone') expect(m.y + m.height).toBeLessThanOrEqual(main.y);
    else expect(m.x + m.width).toBeLessThanOrEqual(main.x);

    await page.goto('/review.html?layout=student');
    await expect(page.getByRole('navigation', { name: 'Student menu' }).getByRole('button', { name: 'Results' })).toHaveAttribute('aria-disabled', 'true');
    // Like the real student menu, the locked item has no extra explaining line.
    await expect(page.getByText('Results appear after you finish')).toHaveCount(0);
    // The sample nickname can be typed in and stays.
    const sample = page.getByLabel('Nickname');
    await sample.fill('Moon9');
    await expect(sample).toHaveValue('Moon9');
  });

  test('the plain layout has no menu, and its first link goes to the content', async ({ page }) => {
    await expect(page.getByRole('navigation', { name: /menu$/ })).toHaveCount(0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
    expect(new URL(page.url()).hash).toBe('');
  });

  test('dialog keeps focus, blocks the page, closes with Escape and returns focus', async ({ page }) => {
    const open = page.getByRole('button', { name: 'Open example dialog' });
    const dialog = page.getByRole('dialog', { name: 'Finish the quiz?' });
    await open.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    const inDialog = () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
    expect(await inDialog()).toBe(true);
    for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      expect(await inDialog(), key).toBe(true);
    }
    await expect(page.locator('#type-1A').getByRole('button', { name: 'Check my answer' })
      .click({ timeout: 500 })).rejects.toThrow();
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(open).toBeFocused();
      await expect(page.getByText('You chose: Cancel')).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(dialog).toBeVisible();
    }
    await dialog.getByRole('button', { name: 'Finish' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
    await expect(page.getByText('You chose: Finish')).toBeVisible();
  });

  test('reduced motion turns off movement', async ({ page }) => {
    const duration = () =>
      button(card(page, '3A'), 'Check my answer').evaluate((e) => getComputedStyle(e).transitionDuration);
    expect(await duration()).not.toBe('0s');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await duration()).toBe('0s');
  });
});
