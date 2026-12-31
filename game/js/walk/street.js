// The street as a walk sees it: time of day, what grows where, lamp posts and doors.

const NATURE = new Set(['park', 'pond', 'hill', 'beach', 'garden']);

export function timeOfDay(now) {
  const h = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  if (h >= 6 && h < 10.5) return 'morning';
  if (h >= 10.5 && h < 17) return 'day';
  if (h >= 17 && h < 20.5) return 'evening';
  return 'night';
}

// street = { total, landmarks: [{ x, theme, name }] }
export function themeAt(street, x) {
  let best = null, bd = 1e9;
  for (const l of street.landmarks) {
    const zone = NATURE.has(l.theme) ? 430 : 210;
    const d = Math.abs(l.x - x);
    if (d < zone && d < bd) { bd = d; best = l; }
  }
  return best ? best.theme : 'houses';
}

// World x of the lamp posts between x0 and x1.
export function lampXs(street, x0, x1) {
  const out = [];
  for (let k = Math.floor((x0 - 230) / 480); k <= Math.ceil((x1 - 230) / 480); k++) {
    const wx = k * 480 + 230;
    if (wx < x0 || wx > x1 || NATURE.has(themeAt(street, wx)) || street.landmarks.some(l => Math.abs(l.x - wx) < 170)) continue;
    out.push(wx);
  }
  return out;
}
// Where the shopkeeper / baker stands to toss a treat (offset from the landmark x).
export const DOOR_X = { bakery: 66, shop: -30 };
