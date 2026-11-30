import { expect, it } from 'vitest';
import { membershipChanges } from './membership-changes';
import type { Membership } from './users-api';

const unit = (id: number, code: string) => ({ id, code, name: code });
const m = (unitId: number, jobTitle = 1, manager: number | null = null, isPrimary = false): Membership => ({
  orgUnit: unit(unitId, 'U' + unitId), jobTitle: { id: jobTitle, code: 'J' + jobTitle, name: 'J' + jobTitle },
  manager: manager ? { id: manager, employeeCode: 'E' + manager, fullName: 'P' + manager } : null, isPrimary,
});

it('splits saved vs draft assignments into added, changed (with the changed fields), ended and kept', () => {
  const before = [m(1, 1, null, true), m(2, 1, 5), m(3), m(4)];
  const after = [m(1, 1, null, true), m(2, 2, 6), m(4, 1, null, false), m(9)];
  const result = membershipChanges(before, after);
  expect(result.added.map(x => x.orgUnit.id)).toEqual([9]);
  expect(result.changed.map(x => [x.after.orgUnit.id, x.fields])).toEqual([[2, ['jobTitle', 'manager']]]);
  expect(result.ended.map(x => x.orgUnit.id)).toEqual([3]);
  expect(result.kept.map(x => x.orgUnit.id)).toEqual([1, 4]);
});

it('reports a primary move as two changed assignments and nothing when the draft equals the saved list', () => {
  const moved = membershipChanges([m(1, 1, null, true), m(2)], [m(1), m(2, 1, null, true)]);
  expect(moved.changed.map(x => [x.after.orgUnit.id, x.fields])).toEqual([[1, ['isPrimary']], [2, ['isPrimary']]]);
  const none = membershipChanges([m(1, 1, 5, true)], [m(1, 1, 5, true)]);
  expect([none.added, none.changed, none.ended].every(list => list.length === 0)).toBe(true);
});
