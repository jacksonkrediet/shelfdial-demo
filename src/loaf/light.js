// Which light the loaf gets. The arrival hour is the only thing this ever depends on.
const anchors = [[8, 'morning'], [12, 'midday'], [16, 'afternoon'], [19, 'evening']];

// The hour whose light the page's still picture shows.
export const stillHour = hour => hour < 11 ? 8 : hour < 15 ? 12 : hour < 18 ? 16 : 19;

// Blend the numbers of the two nearest approved lights. Before 8 AM and after 7 PM, hold the nearest.
export function lightAt(lights, match, hour) {
  const at = Math.min(19, Math.max(8, hour));
  const next = Math.max(1, anchors.findIndex(([h]) => at <= h));
  const [[h0, from], [h1, to]] = [anchors[next - 1], anchors[next]];
  const part = (at - h0) / (h1 - h0);
  const mix = (a, b) => a + (b - a) * part;
  const mixAll = (a, b) => a.map((value, i) => mix(value, b[i]));
  const a = lights[from], b = lights[to];
  return {
    direction: mix(a.direction_degrees_from_camera, b.direction_degrees_from_camera),
    height: mix(a.height_degrees, b.height_degrees),
    sun: mix(a.sun_strength, b.sun_strength),
    surround: mix(a.surrounding_strength, b.surrounding_strength),
    color: mixAll(a.color_linear_rgb, b.color_linear_rgb),
    match: mixAll(match[from], match[to]),
  };
}
