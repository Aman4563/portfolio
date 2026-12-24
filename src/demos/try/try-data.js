// Written by try-gen.cjs. Change the programs there, not here.
export const TASKS = [
  {
    k: "bill",
    name: "Split a bill",
    short: "Split bill",
    ask: "splitBill(100, 3) loses a coin. The shares must add up to the total, and differ by at most one.",
    call: "splitBill",
    seen: [
      [
        [100, 3],
        [34, 33, 33],
      ],
      [
        [90, 3],
        [30, 30, 30],
      ],
    ],
    hidden: [
      [
        [11, 4],
        [3, 3, 3, 2],
      ],
      [
        [7, 5],
        [2, 2, 1, 1, 1],
      ],
      [
        [0, 2],
        [0, 0],
      ],
    ],
    code: {
      fix: {
        src: "function splitBill(total, n) {\n  const base = Math.floor(total / n);\n  const extra = total % n;\n  return Array.from({ length: n },\n    (_, i) => base + (i < extra ? 1 : 0));\n}",
        fn: function splitBill(total, n) {
          const base = Math.floor(total / n);
          const extra = total % n;
          return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
        },
      },
      good: {
        src: "function splitBill(total, n) {\n  const shares = [];\n  for (let left = n; left > 0; left--) {\n    const share = Math.ceil(total / left);\n    shares.push(share);\n    total -= share;\n  }\n  return shares;\n}",
        fn: function splitBill(total, n) {
          const shares = [];
          for (let left = n; left > 0; left--) {
            const share = Math.ceil(total / left);
            shares.push(share);
            total -= share;
          }
          return shares;
        },
      },
      slip: {
        src: "function splitBill(total, n) {\n  const base = Math.floor(total / n);\n  const shares = Array(n).fill(base);\n  shares[0] += total - base * n;\n  return shares;\n}",
        fn: function splitBill(total, n) {
          const base = Math.floor(total / n);
          const shares = Array(n).fill(base);
          shares[0] += total - base * n;
          return shares;
        },
      },
      miss: {
        src: "function splitBill(total, n) {\n  const share = Math.round(total / n);\n  return Array(n).fill(share);\n}",
        fn: function splitBill(total, n) {
          const share = Math.round(total / n);
          return Array(n).fill(share);
        },
      },
    },
  },
  {
    k: "time",
    name: "Read a duration",
    short: "Read time",
    ask: 'minutes("1h 30m") returns 1. It must return 90.',
    call: "minutes",
    seen: [
      [["1h 30m"], 90],
      [["2h 5m"], 125],
    ],
    hidden: [
      [["45m"], 45],
      [["3h"], 180],
      [["1h30m"], 90],
    ],
    code: {
      fix: {
        src: "function minutes(text) {\n  const h = /(\\d+)\\s*h/.exec(text);\n  const m = /(\\d+)\\s*m/.exec(text);\n  return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0);\n}",
        fn: function minutes(text) {
          const h = /(\d+)\s*h/.exec(text);
          const m = /(\d+)\s*m/.exec(text);
          return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0);
        },
      },
      good: {
        src: "function minutes(text) {\n  let total = 0;\n  for (const [, n, unit] of text.matchAll(/(\\d+)\\s*([hm])/g)) {\n    total += unit === 'h' ? n * 60 : +n;\n  }\n  return total;\n}",
        fn: function minutes(text) {
          let total = 0;
          for (const [, n, unit] of text.matchAll(/(\d+)\s*([hm])/g)) {
            total += unit === "h" ? n * 60 : +n;
          }
          return total;
        },
      },
      slip: {
        src: "function minutes(text) {\n  const [h, m] = text.split(' ');\n  return parseInt(h) * 60 + parseInt(m);\n}",
        fn: function minutes(text) {
          const [h, m] = text.split(" ");
          return parseInt(h) * 60 + parseInt(m);
        },
      },
      miss: {
        src: "function minutes(text) {\n  return parseInt(text) * 60;\n}",
        fn: function minutes(text) {
          return parseInt(text) * 60;
        },
      },
    },
  },
  {
    k: "page",
    name: "Count the pages",
    short: "Count pages",
    ask: "pageCount(20, 10) returns 3. Twenty items fit on two pages.",
    call: "pageCount",
    seen: [
      [[20, 10], 2],
      [[21, 10], 3],
    ],
    hidden: [
      [[0, 10], 1],
      [[1, 10], 1],
      [[100, 25], 4],
    ],
    code: {
      fix: {
        src: "function pageCount(items, size) {\n  return Math.max(1, Math.ceil(items / size));\n}",
        fn: function pageCount(items, size) {
          return Math.max(1, Math.ceil(items / size));
        },
      },
      good: {
        src: "function pageCount(items, size) {\n  if (items === 0) return 1;\n  const full = Math.floor(items / size);\n  return items % size ? full + 1 : full;\n}",
        fn: function pageCount(items, size) {
          if (items === 0) return 1;
          const full = Math.floor(items / size);
          return items % size ? full + 1 : full;
        },
      },
      slip: {
        src: "function pageCount(items, size) {\n  return Math.ceil(items / size);\n}",
        fn: function pageCount(items, size) {
          return Math.ceil(items / size);
        },
      },
      miss: {
        src: "function pageCount(items, size) {\n  return Math.floor(items / size);\n}",
        fn: function pageCount(items, size) {
          return Math.floor(items / size);
        },
      },
    },
  },
  {
    k: "slug",
    name: "Make a web address",
    short: "Web address",
    ask: 'slug("Hello, World") returns "hello,-world". Only letters, digits and single dashes are allowed.',
    call: "slug",
    seen: [
      [["Hello, World"], "hello-world"],
      [["Tax Rules 2025"], "tax-rules-2025"],
    ],
    hidden: [
      [["What now?"], "what-now"],
      [["  Two  spaces "], "two-spaces"],
      [["A & B"], "a-b"],
    ],
    code: {
      fix: {
        src: "function slug(title) {\n  return title.toLowerCase()\n    .replace(/[^a-z0-9]+/g, '-')\n    .replace(/^-|-$/g, '');\n}",
        fn: function slug(title) {
          return title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
        },
      },
      good: {
        src: "function slug(title) {\n  const words = title.toLowerCase().match(/[a-z0-9]+/g);\n  return (words || []).join('-');\n}",
        fn: function slug(title) {
          const words = title.toLowerCase().match(/[a-z0-9]+/g);
          return (words || []).join("-");
        },
      },
      slip: {
        src: "function slug(title) {\n  return title.toLowerCase()\n    .replace(/[^a-z0-9]+/g, '-');\n}",
        fn: function slug(title) {
          return title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        },
      },
      miss: {
        src: "function slug(title) {\n  return title.toLowerCase().replace(' ', '-');\n}",
        fn: function slug(title) {
          return title.toLowerCase().replace(" ", "-");
        },
      },
    },
  },
  {
    k: "book",
    name: "Merge bookings",
    short: "Merge slots",
    ask: "merge([[1, 3], [2, 5]]) returns two bookings. Overlapping ones must become one.",
    call: "merge",
    seen: [
      [
        [
          [
            [1, 3],
            [2, 5],
          ],
        ],
        [[1, 5]],
      ],
      [
        [
          [
            [1, 2],
            [4, 6],
          ],
        ],
        [
          [1, 2],
          [4, 6],
        ],
      ],
    ],
    hidden: [
      [
        [
          [
            [4, 6],
            [1, 5],
          ],
        ],
        [[1, 6]],
      ],
      [
        [
          [
            [1, 9],
            [2, 3],
          ],
        ],
        [[1, 9]],
      ],
      [[[]], []],
    ],
    code: {
      fix: {
        src: "function merge(list) {\n  const out = [];\n  for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) {\n    const last = out[out.length - 1];\n    if (last && a <= last[1]) last[1] = Math.max(last[1], b);\n    else out.push([a, b]);\n  }\n  return out;\n}",
        fn: function merge(list) {
          const out = [];
          for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) {
            const last = out[out.length - 1];
            if (last && a <= last[1]) last[1] = Math.max(last[1], b);
            else out.push([a, b]);
          }
          return out;
        },
      },
      good: {
        src: "function merge(list) {\n  const rest = list.map(x => [...x]).sort((x, y) => x[0] - y[0]);\n  for (let i = 1; i < rest.length;) {\n    const [p, q] = [rest[i - 1], rest[i]];\n    if (q[0] > p[1]) { i++; continue; }\n    p[1] = Math.max(p[1], q[1]);\n    rest.splice(i, 1);\n  }\n  return rest;\n}",
        fn: function merge(list) {
          const rest = list.map((x) => [...x]).sort((x, y) => x[0] - y[0]);
          for (let i = 1; i < rest.length;) {
            const [p, q] = [rest[i - 1], rest[i]];
            if (q[0] > p[1]) {
              i++;
              continue;
            }
            p[1] = Math.max(p[1], q[1]);
            rest.splice(i, 1);
          }
          return rest;
        },
      },
      slip: {
        src: "function merge(list) {\n  const out = [];\n  for (const [a, b] of list) {\n    const last = out[out.length - 1];\n    if (last && a <= last[1]) last[1] = b;\n    else out.push([a, b]);\n  }\n  return out;\n}",
        fn: function merge(list) {
          const out = [];
          for (const [a, b] of list) {
            const last = out[out.length - 1];
            if (last && a <= last[1]) last[1] = b;
            else out.push([a, b]);
          }
          return out;
        },
      },
      miss: {
        src: "function merge(list) {\n  return [...list].sort((x, y) => x[0] - y[0]);\n}",
        fn: function merge(list) {
          return [...list].sort((x, y) => x[0] - y[0]);
        },
      },
    },
  },
];
