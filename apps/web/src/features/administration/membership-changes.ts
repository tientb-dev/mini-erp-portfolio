import type { Membership } from './users-api';

export type MembershipField = 'jobTitle' | 'manager' | 'isPrimary';
export interface FieldChange { field: MembershipField; before: Membership; after: Membership }
export interface MembershipChanges {
  added: Membership[];
  /** Same unit, at least one of job title, direct manager or primary flag differs. */
  changed: { before: Membership; after: Membership; fields: MembershipField[] }[];
  ended: Membership[];
  kept: Membership[];
}

const same = (a: Membership, b: Membership, field: MembershipField) => field === 'jobTitle' ? a.jobTitle.id === b.jobTitle.id
  : field === 'manager' ? (a.manager?.id ?? null) === (b.manager?.id ?? null) : a.isPrimary === b.isPrimary;

/**
 * F14/FIX04 (OA5.3): saved vs draft memberships, keyed by unit (one membership per unit, MEMBERSHIP_DUPLICATE_UNIT).
 * A unit dropped from the draft is ended on save (history kept); nothing here predicts effective access.
 */
export function membershipChanges(before: Membership[], after: Membership[]): MembershipChanges {
  const result: MembershipChanges = { added: [], changed: [], ended: [], kept: [] };
  for (const next of after) {
    const previous = before.find(m => m.orgUnit.id === next.orgUnit.id);
    if (!previous) { result.added.push(next); continue; }
    const fields = (['jobTitle', 'manager', 'isPrimary'] as const).filter(field => !same(previous, next, field));
    if (fields.length) result.changed.push({ before: previous, after: next, fields }); else result.kept.push(next);
  }
  result.ended = before.filter(m => !after.some(next => next.orgUnit.id === m.orgUnit.id));
  return result;
}
