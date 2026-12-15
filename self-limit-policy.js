// Independent self-management policy; the authenticated child ID must come from a trusted membership record.
const MINUTE = 60000;
export const SELF_LIMIT_MODES = Object.freeze(['parent-only', 'tighten-only', 'bounded']);
const childIds = ['older', 'younger'];
const validLimit = n => Number.isInteger(n) && n >= 1 && n <= 1440;
const validParentLimit = n => Number.isInteger(n) && n >= 0 && n <= 1440;
const validOptionalLimit = n => n === null || validLimit(n);

// Passing null means no child limit; the parent's quota (after penalty) remains authoritative.
export function combinedSelfLimit(parentMinutes, selfMinutes = null) {
  if (!validParentLimit(parentMinutes) || !validOptionalLimit(selfMinutes)) throw new RangeError('invalid limit');
  return selfMinutes === null ? parentMinutes : Math.min(parentMinutes, selfMinutes);
}

// Inputs are for one JST day. Standing plans and date-specific limits are independent.
export function plannedSelfLimit(standingMinutes = null, dayMinutes = null) {
  if (!validOptionalLimit(standingMinutes) || !validOptionalLimit(dayMinutes)) throw new RangeError('invalid self limit');
  if (standingMinutes === null) return dayMinutes;
  if (dayMinutes === null) return standingMinutes;
  return Math.min(standingMinutes, dayMinutes);
}

// The same rules must be enforced by Firestore/authorized backend; this is not access control.
// Only changes to today's or tomorrow's date-specific limit are accepted here.
export function checkSelfLimitChange({ mode, playMode, authenticatedChildId, targetChildId,
  today, day, active, parentMinutes, previousMinutes = null, standingMinutes = null,
  proposedMinutes, usedMs }) {
  if (!childIds.includes(authenticatedChildId) || authenticatedChildId !== targetChildId) return 'identity';
  if (!SELF_LIMIT_MODES.includes(mode) || mode === 'parent-only' || playMode !== 'daily') return 'disabled';
  if (!Number.isSafeInteger(today) || today < 0 || !Number.isSafeInteger(day) || (day !== today && day !== today + 1)) return 'day';
  if (active !== false) return 'active';
  if (!validParentLimit(parentMinutes) || !validOptionalLimit(previousMinutes) || !validOptionalLimit(standingMinutes)
      || !validLimit(proposedMinutes) || !Number.isSafeInteger(usedMs) || usedMs < 0 || (day > today && usedMs !== 0)) return 'invalid';
  if (proposedMinutes > parentMinutes) return 'parent-cap';
  if (day === today && proposedMinutes * MINUTE < usedMs) return 'already-used';
  const oldLimit = plannedSelfLimit(standingMinutes, previousMinutes);
  const nextLimit = plannedSelfLimit(standingMinutes, proposedMinutes);
  if (mode === 'tighten-only' && oldLimit !== null && (proposedMinutes > (previousMinutes ?? oldLimit) || nextLimit > oldLimit)) return 'relax';
  return null;
}
