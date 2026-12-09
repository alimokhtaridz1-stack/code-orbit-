import { describe, expect, it } from 'vitest';
import { withNewSections } from '../../functions/src/starterCourses';

const code = [{ id: 'm1', title: 'One' }, { id: 'm2', title: 'Two' }, { id: 'm3', title: 'Three' }];

describe('withNewSections (sections new in the code, added to a saved starter course)', () => {
  it('adds only the missing IDs, at the end, and keeps the owner titles, order and own sections', () => {
    expect(withNewSections([{ id: 'm2', title: 'Mine' }, { id: 'x', title: 'Own' }, { id: 'm1', title: 'One' }], code))
      .toEqual([{ id: 'm2', title: 'Mine' }, { id: 'x', title: 'Own' }, { id: 'm1', title: 'One' }, { id: 'm3', title: 'Three' }]);
  });
  it('null when nothing is missing, when sections are not a list, or when it would pass 20 sections', () => {
    expect(withNewSections(code.map((c) => ({ ...c, title: 'Renamed' })), code)).toBeNull();
    expect(withNewSections('nope', code)).toBeNull();
    const many = Array.from({ length: 19 }, (_, i) => ({ id: `o${i}`, title: `O${i}` }));
    expect(withNewSections(many, code)).toBeNull();
    expect(withNewSections(many.slice(0, 17), code)).toHaveLength(20);
  });
});
