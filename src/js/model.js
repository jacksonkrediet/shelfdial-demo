// Reads the frozen forecast and puts it into words. It calculates no forecast of its own.
// Nothing here touches the page, so every displayed figure can be tested.
import forecast from './forecast.js';
import { products, stores } from './data.js';

export const HIGH_FROM = 0.85;
export const MEDIUM_FROM = 0.6;
export const MIN_IMPROVEMENT = 0.05; // how much better an hour must be to be worth suggesting

export const RECORD_GAP = 0.1; // how far a store's record must be from the forecast to call it better or worse

export const hours = forecast.hours;

const sourceOf = (list, id) => list.find((item) => item.id === id).source;

// Judged before rounding, as the forecast was tested.
export function ratingFor(chance) {
  if (chance >= HIGH_FROM) return 'High';
  if (chance >= MEDIUM_FROM) return 'Medium';
  return 'Low';
}

// Chances round down, so 84.6% shows as 84% and never contradicts its rating.
export const shownPercent = (chance) => Math.floor(chance * 100);

export const clock = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;

export function predict({ product, store, hour }) {
  const at = hours.indexOf(hour);
  const p = sourceOf(products, product);
  const s = sourceOf(stores, store);
  const chance = forecast.chances[s][p][at];
  const record = [...forecast.records[s][p][at]].map((digit, i) => ({
    date: forecast.recordDates[i], inStock: digit === '1',
  }));
  return {
    chance,
    percent: shownPercent(chance),
    rating: ratingFor(chance),
    storeCount: forecast.products[p].stores,
    productInStock: forecast.products[p].inStock[at],
    allInStock: forecast.allProductsInStock[at],
    record,
    daysInStock: record.filter((day) => day.inStock).length,
  };
}

export function evidence({ chance, daysInStock, record, storeCount, productInStock }, hour) {
  const gap = daysInStock / record.length - chance;
  const different = Math.abs(gap) >= RECORD_GAP;
  const comparison = different ? (gap > 0 ? ' did better' : ' did worse') : '';
  const context = different ? ' The forecast leans on ' + storeCount + ' locations.' : '';
  const share = shownPercent(productInStock) + '%';
  return {
    share,
    locations: `At ${clock(hour)}, ${storeCount} locations had this item ${share} of the time over two weeks.`,
    summary: `This store${comparison}: ${daysInStock} of ${record.length} days.${context}`,
  };
}

// The closest hour with a chance at least 5 points better, compared before rounding.
// If one before and one after are equally close, the better of the two.
export function betterHour(selection, start = hours[0]) {
  const now = predict(selection).chance;
  return hours
    .filter((hour) => hour >= start)
    .map((hour) => ({ hour, away: Math.abs(hour - selection.hour), prediction: predict({ ...selection, hour }) }))
    .filter(({ prediction }) => prediction.chance - now >= MIN_IMPROVEMENT)
    .sort((a, b) => a.away - b.away || b.prediction.chance - a.prediction.chance)[0] ?? null;
}

export function startingHour(date) {
  const hour = date.getHours() + Number(Boolean(date.getMinutes() || date.getSeconds() || date.getMilliseconds()));
  return hours.includes(hour) ? hour : hours[0];
}

export function dayFact(selection, start) {
  const { hour } = selection;
  if (hour < start) return '';
  const better = betterHour(selection, start);
  if (better) {
    const prefix = better.hour > hour ? 'It goes up to' : 'Earlier is better:';
    return `${prefix} ${better.prediction.percent}% at ${clock(better.hour)}.`;
  }
  const last = hours.at(-1);
  if (hour === last) return "That's the last hour we have.";
  const end = predict({ ...selection, hour: last });
  return predict(selection).chance - end.chance >= MIN_IMPROVEMENT
    ? `It drops to ${end.percent}% by ${clock(last)}.`
    : `It stays about the same until ${clock(last)}.`;
}
