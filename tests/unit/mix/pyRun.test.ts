import { describe, expect, it } from 'vitest';
import { pyRun } from './pyRun';

// The test interpreter must agree with the official Mix practice exam answers before it can check our questions.
describe('pyRun (test interpreter) agrees with the Mix practice exam', () => {
  it('Q2: nested if/else gives 10', () => {
    const r = pyRun([
      'when started:',
      '    a = 5',
      '    b = 3',
      '    c = 3',
      '    if b < c and a > b:',
      '        c = a + b',
      '    else:',
      '        if a < b:',
      '            a = b + 1',
      '        else:',
      '            c = a - b',
      '    say(a + b + c)',
    ]);
    expect(r.said).toEqual(['10']);
  });

  it('Q3: conditional sum of values under 6 gives 9', () => {
    const r = pyRun([
      'when started:',
      '    myList = [10, 3, 5, 1, 9]',
      '    sum1 = 0',
      '    for i in range(0, len(myList)):',
      '        if myList[i] < 6:',
      '            sum1 += myList[i]',
      '    say(sum1)',
    ]);
    expect(r.said).toEqual(['9']);
  });

  it('Q4: minimum with while gives 2', () => {
    const r = pyRun([
      'when started:',
      '    list1 = [55, 39, 2, 73, 5]',
      '    num1 = list1[0]',
      '    i = 1',
      '    while i < len(list1):',
      '        if num1 > list1[i]:',
      '            num1 = list1[i]',
      '        i += 1',
    ]);
    expect(r.vars.get('num1')).toBe(2);
  });

  it('Q5: text plus number joins as text', () => {
    const r = pyRun(['when started:', '    text1 = "Logiscool"', '    for i in range(3):', '        text1 = text1 + i', '    say(text1)']);
    expect(r.said).toEqual(['Logiscool012']);
  });

  it('Q7 and Q9: swap sorts with a Swap function on a global list', () => {
    const swap = ['def Swap(a, b):', '    temp = list1[a]', '    list1[a] = list1[b]', '    list1[b] = temp', '    count += 1'];
    const bubble = pyRun([
      'list1 = [9, 5, 3, 7]',
      'count = 0',
      ...swap,
      'when started:',
      '    n = len(list1)',
      '    for i in range(n - 1):',
      '        for j in range(n - i - 1):',
      '            if list1[j] > list1[j + 1]:',
      '                Swap(j, j + 1)',
      '    say(list1)',
    ]);
    expect(bubble.said).toEqual(['[3, 5, 7, 9]']);
    expect(bubble.vars.get('count')).toBe(4);
  });

  it('Q8: function with return gives 16', () => {
    const r = pyRun([
      'def myMath(a, b, c):',
      '    if c < a:',
      '        c = a + 1',
      '    return a * b + c',
      'when started:',
      '    say(myMath(3, 4, 1))',
    ]);
    expect(r.said).toEqual(['16']);
  });

  it('Q10: append then pop gives [0, 1, 2, 3]', () => {
    const r = pyRun(['when started:', '    myList = []', '    for i in range(5):', '        myList.append(i)', '    myList.pop()', '    say(myList)']);
    expect(r.said).toEqual(['[0, 1, 2, 3]']);
  });

  it('lesson style: showVariable(ref x) and while with parens', () => {
    const r = pyRun(['when stage.started:', '    num = 0', '    while (num < 10):', '        num += 3', '    showVariable(ref num)']);
    expect(r.said).toEqual(['12']);
  });

  it('refuses code it does not know, so a template cannot pass by accident', () => {
    expect(() => pyRun(['when started:', '    sum++'])).toThrow();
  });
});
