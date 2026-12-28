// Pictures of the last project card, for a look before it is merged.
import { chromium } from "@playwright/test";
const out = process.argv[2], base = "http://localhost:4331";
const b = await chromium.launch({ args: ["--use-angle=swiftshader"] });
const start = async (width, query) => {
  const page = await b.newPage({ viewport: { width, height: 900 } });
  page.on("pageerror", (e) => console.log("ERR", e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load/.test(m.text()) && console.log("console", m.text().slice(0, 200)));
  await page.route(/githubusercontent|api\.github/, (r) => r.abort());
  await page.goto(base + "/" + query);
  await page.waitForSelector("body[data-ready]");
  const card = page.locator("#p-ans"), d = page.locator("#v-ans-2 .d-ans");
  const shot = async (n) => {
    await page.waitForTimeout(150);
    await card.screenshot({ path: `${out}/${n}-${width}.png` });
    console.log(n, width, await card.evaluate((e) => e.offsetHeight), "over", await page.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  };
  return { page, card, d, shot };
};
const order = async (d, list) => { for (const i of list) await d.locator(`[data-c="${i}"]`).click(); };
for (const width of [390, 1440, 1024, 320]) {
  const { page, card, d, shot } = await start(width, "?still");
  await card.scrollIntoViewIfNeeded(); await page.waitForSelector(".d-ans-mini"); await shot("1-overview");
  await page.locator("#t-ans-1").click(); await page.waitForSelector("#v-ans-1 .nd"); await shot("2-how");
  await page.locator("#t-ans-2").click(); await d.waitFor(); await shot("3-start");
  await order(d, [3]); await shot("4-one");
  await order(d, [0, 1]); await shot("5-done");
  await d.locator('[data-s="1"]').click(); await order(d, [0, 1, 2, 3]); await shot("6-q2");
  await d.locator('[data-s="2"]').click(); await order(d, [1, 3, 0]); await d.locator('[data-c="2"]').click(); await page.mouse.move(2, 2); await shot("7-q3");
  await d.locator('[data-s="3"]').click();
  for (const k of [0, 1, 2]) { await d.locator(`[data-by="${k}"]`).click(); await shot(`8-test-${k}`); }
  await page.close();
}
for (const width of [390, 1440]) {
  const { page, card, d, shot } = await start(width, "");
  await page.locator("#p-ans .vis").scrollIntoViewIfNeeded(); await page.waitForSelector(".d-ans-mini");
  for (const n of [1, 2, 3, 4]) { await page.waitForTimeout(1300); await shot(`9-loop-${n}`); }
  await page.locator("#t-ans-2").click(); await d.waitFor(); await order(d, [0, 3, 1]);
  for (const n of [1, 2, 3]) { await page.waitForTimeout(250); await shot(`9-lines-${n}`); }
  console.log("board in view", width, await d.locator(".a-bd").evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight]; }));
  await d.locator('[data-s="3"]').click(); await page.waitForTimeout(1500);
  for (const n of [1, 2, 3]) { await page.waitForTimeout(120); await shot(`9-sort-${n}`); }
  await page.close();
}
{
  // Every phone width: is the room held for the chart at least as high as the chart?
  const { page, card } = await start(320, "?still");
  await card.scrollIntoViewIfNeeded(); await page.waitForSelector(".d-ans-mini");
  let last = "";
  for (let w = 320; w <= 860; w++) {
    await page.setViewportSize({ width: w, height: 900 });
    const [has, held] = await page.evaluate(() => [+document.querySelector(".d-ans-mini").getBoundingClientRect().height.toFixed(2), parseFloat(getComputedStyle(document.querySelector("#p-ans .vis")).minHeight)]);
    if (`${has} ${held}` !== last) console.log("room from", w, "chart", has, "held", held, has > held ? "TOO LITTLE" : "");
    last = `${has} ${held}`;
  }
  await page.close();
}
await b.close();
