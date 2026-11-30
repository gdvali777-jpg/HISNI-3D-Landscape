// One rule for "which apartments does this floor show?"
// The tower highlight and the floor panel both use it, so a green floor cannot open empty.

export function floorNumber(floor) {
  const n = Number(floor);
  return Number.isFinite(n) ? n : null;
}

export function apartmentsOnFloor(apartments, blockId, floor) {
  const n = floorNumber(floor);
  if (!blockId || n == null) return [];
  return apartments.filter((a) => a.block === blockId && floorNumber(a.floor) === n);
}

export function freeOnFloor(apartments, blockId, floor) {
  return apartmentsOnFloor(apartments, blockId, floor).filter((a) => a.status === 'available');
}

// free: at least one თავისუფალი apartment.
// none: the block has inventory, but this floor has nothing free.
// nodata: the block has no apartments yet (Block IV, sales have not started).
export function floorBandState(apartments, blockId, floor) {
  const list = apartments || [];
  if (!list.some((a) => a.block === blockId)) return 'nodata';
  return freeOnFloor(list, blockId, floor).length > 0 ? 'free' : 'none';
}

export function floorIsGreen(apartments, blockId, floor) {
  return floorBandState(apartments, blockId, floor) === 'free';
}

// Green is the header logo fill. public/brand/hisni-dark.png ("HISNI BY BIOGRAPI")
// is #8B9B46 on 75,361 pixels. The same RGB stays at 0.58 so the facade shows through.
// Red is unchanged. Reserved, queue, not-for-sale and sold are not free.
export const FLOOR_BAND_GREEN = 'rgba(139, 155, 70, 0.58)';
export const FLOOR_BAND_RED = 'rgba(210, 42, 36, 0.58)';

export function floorBandFill(apartments, blockId, floor) {
  const state = floorBandState(apartments, blockId, floor);
  if (state === 'nodata') return null;
  return state === 'free' ? FLOOR_BAND_GREEN : FLOOR_BAND_RED;
}

/** What the floor panel lists. An empty status set means every apartment on the floor. */
export function listedOnFloor(apartments, blockId, floor, statuses) {
  const rows = apartmentsOnFloor(apartments, blockId, floor);
  if (!statuses || statuses.size === 0) return rows;
  return rows.filter((a) => statuses.has(a.status));
}
