// Example files. All made up. They go through the same path as a visitor's own file.
const S = {
  // orders, revenue, returns for each month
  North: [
    [212, 48300, 9],
    [198, 45100, 11],
    [241, 55900, 10],
    [236, 54200, 8],
    [259, 60800, 12],
    [248, 57400, 10],
    [231, 52900, 13],
    [225, 51600, 12],
    [262, 61200, 9],
    [288, 68100, 11],
    [341, 82700, 16],
    [367, 90400, 19],
  ],
  South: [
    [184, 39900, 12],
    [176, 38200, 10],
    [190, 41800, 13],
    [205, 45600, 12],
    [221, 49300, 14],
    [234, 52800, 15],
    [246, 55100, 21],
    [251, 56700, 74],
    [214, 47900, 26],
    [226, 50800, 14],
    [279, 64200, 17],
    [295, 68900, 18],
  ],
  West: [
    [96, 24100, 4],
    [104, 26300, 5],
    [121, 31000, 4],
    [138, 35800, 6],
    [157, 41200, 7],
    [173, 46100, 6],
    [192, 51800, 8],
    [214, 58300, 9],
    [239, 65900, 10],
    [268, 74600, 9],
    [322, 91300, 13],
    [351, 101200, 15],
  ],
};
const M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const sales =
  "month,region,orders,revenue,returns\n" + M.flatMap((m, i) => Object.keys(S).map((r) => [m, r, ...S[r][i]].join(","))).join("\n") + "\n";
const library = JSON.stringify(
  {
    library: "Riverside Libraries",
    updated: "2026-11-30",
    opening_hours: { weekdays: "9:00 to 19:00", weekend: "10:00 to 16:00" },
    loan_days: 21,
    branches: [
      { name: "Mill Lane", city: "Leeds", books: 48200, members: 9100, opened: 1964, cafe: true, manager: "Asha Rao" },
      { name: "Harbour", city: "Hull", books: 31750, members: 7400, opened: 1988, cafe: false, manager: "Tom Ellis" },
      { name: "Station Road", city: "York", books: 27900, members: 8800, opened: 2003, cafe: true, manager: "Mei Lin" },
      { name: "Old School", city: "Leeds", books: 15300, members: 2600, opened: 1931, cafe: false, manager: "Sam Okoro" },
      { name: "Park View", city: "York", books: 22400, members: 6900, opened: 2017, cafe: true, manager: "Nina Patel" },
    ],
  },
  null,
  1,
);
const note = `Kitchen refit, notes from Tuesday's call

The fitters start on 14 March and need nine working days. Priya will collect the tiles from the Leeds showroom on Friday. The full quote is 8,450 including the oven. We paid a deposit of 1,200 on 20 February.

The electrician, Tom, can only come on Thursday mornings. He needs the old sockets cleared before he arrives. The sink is out of stock until 2 April, so the fitters will leave a gap for it. The old fridge goes to the recycling centre with the worktops.

Still to decide: the colour of the wall paint. Dan prefers pale blue. The paint takes two days to dry, so we must choose before the fitters start.
`;
export const FILES = [
  {
    id: "csv",
    label: "Sales table",
    name: "sales.csv",
    type: "text/csv",
    text: sales,
    first: "How did revenue change by month?",
    mini: "Which month had the most returns?",
  },
  { id: "img", label: "Picture", name: "harbour.png", type: "image/png", draw: true, mini: "What are the main colours?" },
  {
    id: "json",
    label: "JSON file",
    name: "library.json",
    type: "application/json",
    text: library,
    mini: "Which branch has the most books?",
  },
  {
    id: "txt",
    label: "Text note",
    name: "kitchen-notes.txt",
    type: "text/plain",
    text: note,
    mini: "When do the fitters start?",
    ask: ["When do the fitters start?", "Who is collecting the tiles?", "How much was the deposit?", "What day can Tom come?"],
  },
  {
    id: "bad",
    label: "Bad JSON",
    name: "orders.json",
    type: "application/json",
    text: '{\n  "order": 1042,\n  "items": [\n    { "name": "Desk lamp", "price": 39 },\n    { "name": "Notebook" "price": 6 }\n  ]\n}\n',
  },
];
export function draw(c) {
  // a harbour at dusk, 960 by 640
  c.canvas.width = 960;
  c.canvas.height = 640;
  const g = c.createLinearGradient(0, 0, 0, 400);
  g.addColorStop(0, "#16296B");
  g.addColorStop(0.55, "#3F63C9");
  g.addColorStop(0.82, "#F08A4B");
  g.addColorStop(1, "#FFC27A");
  c.fillStyle = g;
  c.fillRect(0, 0, 960, 400);
  c.fillStyle = "#FFE9B8";
  c.beginPath();
  c.arc(690, 352, 62, 0, 7);
  c.fill();
  const hill = (col, p) => {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(0, 400);
    for (const [x, y] of p) c.lineTo(x, y);
    c.lineTo(960, 400);
    c.fill();
  };
  hill("#2A4391", [
    [0, 300],
    [130, 236],
    [260, 318],
    [380, 270],
    [520, 372],
    [640, 398],
  ]);
  hill("#152657", [
    [0, 352],
    [170, 318],
    [330, 384],
    [420, 398],
  ]);
  const w = c.createLinearGradient(0, 400, 0, 640);
  w.addColorStop(0, "#E5824C");
  w.addColorStop(0.16, "#4A67B8");
  w.addColorStop(1, "#0F1F52");
  c.fillStyle = w;
  c.fillRect(0, 400, 960, 240);
  c.fillStyle = "#FFD79A";
  for (let i = 0; i < 11; i++) c.fillRect(690 - (70 - i * 5) + (i % 3) * 9, 412 + i * 17, 140 - i * 10, 5);
  c.fillStyle = "#0B1536";
  c.beginPath();
  c.moveTo(240, 470);
  c.lineTo(450, 470);
  c.lineTo(418, 512);
  c.lineTo(268, 512);
  c.fill();
  c.fillRect(338, 300, 7, 172);
  c.fillStyle = "#F4F6FF";
  c.beginPath();
  c.moveTo(350, 306);
  c.lineTo(438, 452);
  c.lineTo(350, 452);
  c.fill();
  c.fillStyle = "#D5542A";
  c.beginPath();
  c.moveTo(332, 330);
  c.lineTo(332, 452);
  c.lineTo(262, 452);
  c.fill();
}
