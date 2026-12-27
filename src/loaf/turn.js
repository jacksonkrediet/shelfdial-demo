// Turning, in degrees. The hand moves freely, then meets a soft stop: past 17 degrees the loaf
// slows down, and it reaches 25 without a bump.
export const limit = 25;
const free = 17, handLimit = limit + (limit - free);

export const clampHand = hand => Math.min(handLimit, Math.max(-handLimit, hand));

export function handToLoaf(hand) {
  const size = Math.abs(clampHand(hand)), past = Math.max(0, size - free);
  return Math.sign(hand) * (size - past * past / (4 * (limit - free)));
}

export function loafToHand(turn) {
  const size = Math.min(limit, Math.abs(turn)), soft = limit - free;
  return Math.sign(turn) * (size <= free ? size : free + 2 * soft * (1 - Math.sqrt(1 - (size - free) / soft)));
}
