import { describe, expect, it } from 'vitest';
import { opensInText } from '../../src/student/opensIn';

// Local times, so "tomorrow" means the next calendar day on the student's clock.
const at = (day: number, hour: number, minute = 0, second = 0) => new Date(2026, 0, day, hour, minute, second);

describe('opensInText', () => {
  it.each([
    ['already open', at(15, 10), at(15, 10), 'Opens in less than a minute.'],
    ['30 seconds away', at(15, 10), at(15, 10, 0, 30), 'Opens in less than a minute.'],
    ['59 seconds away', at(15, 10), at(15, 10, 0, 59), 'Opens in less than a minute.'],
    ['1 minute away', at(15, 10), at(15, 10, 1), 'Opens in about 1 minute.'],
    ['5 minutes away', at(15, 10), at(15, 10, 5), 'Opens in about 5 minutes.'],
    ['59 minutes away', at(15, 10), at(15, 10, 59), 'Opens in about 59 minutes.'],
    ['1 hour away', at(15, 10), at(15, 11), 'Opens in about 1 hour.'],
    ['2 hours away', at(15, 10), at(15, 12), 'Opens in about 2 hours.'],
    ['later today', at(15, 10), at(15, 22, 30), 'Opens in about 13 hours.'],
    ['tomorrow morning', at(15, 22), at(16, 9), 'Opens tomorrow.'],
    ['just after midnight', at(15, 23, 30), at(16, 0, 30), 'Opens tomorrow.'],
    ['2 days away', at(15, 10), at(17, 10), 'Opens in about 2 days.'],
    ['3 days away', at(15, 10), at(18, 10), 'Opens in about 3 days.'],
    ['a week away', at(15, 10), at(22, 10), 'Opens in about 7 days.'],
  ])('%s', (_name, now, opensAt, expected) => {
    expect(opensInText(opensAt, now)).toBe(expected);
  });
});
