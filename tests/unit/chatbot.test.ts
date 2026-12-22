// The chatbot demo answers from a file with plain code. Every answer here is worked out again from the same rows.
import { describe, expect, it } from "vitest";
import { FILES } from "../../src/demos/cha/cha-data.js";
import { ask, open, suggest } from "../../src/demos/cha/cha-engine.js";
import { check, prepare } from "../../src/demos/cha/cha-server.js";

const load = async (text: string, type = "text/csv", name = "f.csv") => open(await prepare({ name, type, bytes: new TextEncoder().encode(text) }), undefined);
const said = (file: any, q: string, before: any = null): string => ask(file, q, before).said;

describe("the sales file", async () => {
  const text = (FILES as any[])[0].text as string;
  const file = await load(text);
  type Row = { month: string; region: string; orders: number; revenue: number; returns: number };
  const rows: Row[] = text.trim().split("\n").slice(1).map((l) => {
    const [month, region, orders, revenue, returns] = l.split(",");
    return { month, region, orders: +orders, revenue: +revenue, returns: +returns };
  });
  const f = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 10 ? 1 : 2 });
  const months = [...new Set(rows.map((r) => r.month))];
  const regions = ["North", "South", "West"];

  describe.each(["orders", "revenue", "returns"] as const)("%s", (col) => {
    const sum = (list: Row[]) => list.reduce((a, r) => a + r[col], 0);
    it.each(months)("in %s", (month) => {
      const own = rows.filter((r) => r.month === month);
      const first = ask(file, `total ${col} in ${month}`, null);
      expect(first.said).toContain(`is ${f(sum(own))}`);
      for (const g of regions) expect(said(file, `and for ${g}?`, first.ctx)).toContain(`is ${f(sum(own.filter((r) => r.region === g)))}`);
      const top = [...own].sort((a, b) => b[col] - a[col])[0];
      expect(said(file, `Which region had the highest ${col} in ${month}?`)).toContain(`${top.region} had`);
      expect(said(file, `average ${col} in ${month}`)).toContain(`is ${f(sum(own) / 3)}`);
    });
    it.each(regions)("in the %s", (region) => {
      const own = rows.filter((r) => r.region === region);
      const low = [...own].sort((a, b) => a[col] - b[col])[0];
      const answer = said(file, `Which month had the fewest ${col} for ${region}?`);
      expect(answer).toContain(`${low.month} had`);
      expect(answer).toContain(f(low[col]));
      for (const other of regions.filter((g) => g > region)) {
        const gap = Math.abs(sum(own) - sum(rows.filter((r) => r.region === other)));
        expect(said(file, `compare ${col} for ${region} and ${other}`)).toContain(`gap is ${f(gap)}`);
      }
      const share = (sum(own) / sum(rows)) * 100;
      expect(said(file, `what share of ${col} came from ${region}`)).toContain(`${share < 10 ? +share.toFixed(1) : Math.round(share)}%`);
    });
    it.each([10, 60, 250, 50_000])("over %d", (k) => {
      const n = rows.filter((r) => r[col] > k).length;
      expect(said(file, `how many rows have ${col} over ${k}`)).toContain(n ? `${n} row` : "No row");
    });
  });
});

describe("other files", () => {
  it("reads a messy table", async () => {
    const t = await load(
      '\uFEFFDate,Product Name,Unit Price (₹),Qty,In stock\n2025-01-05,Desk lamp,"₹1,16,200",2,yes\n2025-01-20,Chair,"₹8,500",,no\n2025-02-11,"Table, oak",n/a,4,yes\n2025-03-02,Desk lamp,"₹1,20,000",1,yes\n',
    );
    for (const [q, want] of [
      ["total qty", "is 7"],
      ["qty in january", "is 2"],
      ["average unit price", "81,567"],
      ["which product name has the most qty?", "Table, oak"],
      ["how many in stock", "3 rows of 4"],
      ["how did qty change by month?", "from 2 in January to 1 in March"],
      ["how many desk lamp", "2 rows of 4"],
      ["total qty for desk lamp", "is 3"],
    ])
      expect(said(t, q), q).toContain(want);
  });
  it("reads JSON, a table without rows and an empty file", async () => {
    const j = await load('{"__proto__":{"x":1},"items":[{"name":"A","price":5},{"name":"B","price":9}],"tags":["red","blue"]}', "application/json", "j.json");
    expect(said(j, "which item has the highest price?")).toContain("B has the highest price: 9");
    expect(said(j, "how many tags?")).toContain("2 items");
    expect(said(await load("name\n"), "how many")).toContain("no rows");
    expect(said(await load(""), "what is in here")).not.toBe("");
    expect(said(await load("year,sales\n2020,10\n2021,30\n2022,-5\n"), "how did sales change by year")).toContain("from 10 in 2020 to -5 in 2022");
  });
  it("refuses a file that is too large or of another type, as the server does", () => {
    expect(check({ name: "a.exe", type: "application/x-msdownload", size: 10 })).toBeTruthy();
    expect(check({ name: "a.csv", type: "text/csv", size: 1e10 })).toBeTruthy();
  });
  it("never throws and never says undefined, on 6,000 random questions", async () => {
    const words = 'total average highest lowest which month region by per and in for west november over under 400 compare how many the that trend share of revenue orders returns top 3 between march what why <b> ( [ * + \\ $ ₹ "" rows not no list when first'.split(" ");
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const files = [await load(""), await load("name\n"), await load("[]", "application/json")];
    for (const x of FILES as any[]) if (x.text) files.push(await load(x.text, x.type, x.name));
    for (let i = 0; i < 3000; i++) {
      const file = files[i % files.length];
      let before = null;
      for (let k = 0; k < 2; k++) {
        const q = Array.from({ length: pick(8) }, () => words[pick(words.length)]).join(" ");
        const r: any = ask(file, q, before);
        expect(r.said, q).not.toMatch(/undefined|NaN|\[object/);
        suggest(file, (before = r.ctx));
      }
    }
  });
});
