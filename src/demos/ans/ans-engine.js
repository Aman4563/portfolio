// The sums behind the study's demo. No model runs here: its marks are the published ones.

/** The place of each value, highest first. Equal values share the place between them. */
export function places(values) {
  return values.map((v) => values.filter((x) => x > v).length + (values.filter((x) => x === v).length + 1) / 2);
}

/** How many pairs an order (strongest first) puts the same way round as the grades, and how many there are. */
export function pairs(order, grades) {
  let same = 0,
    all = 0;
  order.forEach((a, i) =>
    order.slice(i + 1).forEach((b) => {
      all++;
      if (grades[a] > grades[b]) same++;
    }),
  );
  return [same, all];
}

/** The answers' numbers, sorted by grade (0), words (1) or mark (2), highest first. Equal ones keep their order. */
export function arrange(all, by) {
  return all.map((_, i) => i).sort((a, b) => all[b][by] - all[a][by] || a - b);
}

/** The colour of a grade: orange for nothing, grey for half, blue for full marks. */
const STOPS = [
  [255, 106, 61],
  [214, 220, 234],
  [110, 147, 255],
];
export function colour(grade) {
  const [a, b] = grade < 0.5 ? [STOPS[0], STOPS[1]] : [STOPS[1], STOPS[2]],
    t = grade < 0.5 ? grade * 2 : grade * 2 - 1;
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
}
export const share = (x) => Math.round(x * 100) + "%";
