const rowDurationMs = 500;
const letterDurationMs = 220;
type Bounds = { left: number; right: number };

// Keep the original letter spacing on both sides. A wide incoming letter
// waits until the last outgoing letter it covers (e.g. W covers K and I).
// Unmatched positions have a blank side. Return along the exact same path.
export function planFlips<T extends Bounds>(archive: T[], workplace: T[], entering: boolean) {
  const pairs: { front?: T; back?: T }[] = [];
  let a = 0, w = 0;
  while (a < archive.length || w < workplace.length) {
    const front = archive[a];
    const back = workplace[w];
    if (!front || (back && back.right <= front.left)) {
      pairs.push({back});
      w++;
    } else if (!back || (archive[a+1] && back.right > archive[a+1].left)) {
      pairs.push({front});
      a++;
    } else {
      pairs.push({front,back});
      a++;
      w++;
    }
  }
  if (!entering) pairs.reverse();
  // Spread the starts across the row. Neighbours are at different heights
  // during the roll, with the last letter settling at the same time on both sides.
  const duration = pairs.length === 1 ? rowDurationMs : letterDurationMs;
  const stagger = (rowDurationMs - duration) / Math.max(1, pairs.length - 1);
  return pairs.map((pair, i) => ({...pair, delay:Math.round(i * stagger), duration}));
}
