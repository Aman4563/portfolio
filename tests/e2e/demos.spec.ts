import type { Page } from "@playwright/test";
import { SETS } from "../../src/demos/ans/ans-data.js";
import { PROJECTS, arrive, expect, open, overflow, tab, test } from "./site.ts";

test.use({ viewport: { width: 1440, height: 900 } });

/** Controls that stick out of the card. */
const faults = (page: Page, id: string) =>
  page.locator(`#p-${id}`).evaluate((card) => {
    const z = card.getBoundingClientRect();
    return [...card.querySelectorAll<HTMLElement>("button,a,input,select,textarea,[role=button],[role=slider]")].flatMap((e) => {
      const a = e.getBoundingClientRect();
      if (!a.width || !e.checkVisibility({ visibilityProperty: true })) return [];
      const name = `${e.tagName} ${(e.textContent || e.getAttribute("aria-label") || e.className).toString().trim().slice(0, 30)}`;
      return a.right > z.right + 1 || a.left < z.left - 1 || a.bottom > z.bottom + 1 ? [`${name} sticks out: ${[a.left - z.left, z.right - a.right, z.bottom - a.bottom].map(Math.round)}`] : [];
    });
  });

for (const width of [320, 390, 768, 1024, 1440])
  for (const motion of ["no-preference", "reduce"] as const)
    test(`seven projects, three tabs, at ${width}${motion === "reduce" ? ", reduced motion" : ""}`, async ({ page }) => {
      test.slow();
      await page.emulateMedia({ reducedMotion: motion });
      await page.setViewportSize({ width, height: 900 });
      await open(page, "");
      for (const id of PROJECTS)
        for (const n of [0, 1, 2]) {
          await tab(page, id, n);
          await page.waitForTimeout(motion === "reduce" ? 100 : 500);
          expect(await overflow(page), `${id} ${n}`).toBeLessThanOrEqual(0);
          expect(await faults(page, id), `${id} ${n}`).toEqual([]);
        }
    });

test("a demo is fetched only when its tab is wanted", async ({ page }) => {
  const files: string[] = [];
  page.on("request", (r) => files.push(new URL(r.url()).pathname));
  await open(page);
  await page.waitForTimeout(300);
  expect(files.filter((f) => /\/(aud|fin|sms|lum|ans|try|rbi)\.[^/]+\.js$/.test(f))).toEqual([]);
  await arrive(page, "lum");
  await page.waitForTimeout(300);
  expect(files.filter((f) => /\/lum\.[^/]+\.js$/.test(f))).toEqual([]); // the card alone does not need it
  await page.locator("#t-lum-2").hover();
  await expect.poll(() => files.filter((f) => /\/lum\.[^/]+\.js$/.test(f)).length).toBe(1);
  await tab(page, "lum", 2);
  expect(files.filter((f) => /\/lum\.[^/]+\.js$/.test(f))).toHaveLength(1);
});

test("a demo that cannot be loaded says so, and loads on the next try", async ({ page, problems }) => {
  await open(page);
  await arrive(page, "fin");
  await page.route(/\/fin\.[^/]+\.js/, (r) => r.abort());
  await page.locator("#t-fin-2").click();
  await expect(page.locator("#v-fin-2 [role=status]")).toContainText("could not be loaded");
  expect(problems.splice(0).join()).toContain("dynamically imported module");
});

test("How it works says when it cannot be loaded, and loads on the next try", async ({ page }) => {
  await open(page);
  await arrive(page, "fin");
  await page.route(/\/systems\.[^/]+\.js/, (r) => r.abort());
  await page.locator("#t-fin-1").click();
  await expect(page.locator("#v-fin-1 [role=status]")).toContainText("could not be loaded");
  await expect(page.locator("#v-fin-1 [data-f]").first()).toBeHidden();
  await page.unroute(/\/systems\.[^/]+\.js/);
  await page.locator("#t-fin-0").click();
  await page.locator("#t-fin-1").click();
  await expect(page.locator("#v-fin-1 .nd").first()).toBeVisible();
  await expect(page.locator("#v-fin-1 [role=status]")).toHaveCount(0);
});

test("tabs answer to the arrow keys", async ({ page }) => {
  await open(page);
  await arrive(page, "try");
  await page.locator("#t-try-0").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#t-try-1")).toBeFocused();
  await expect(page.locator("#v-try-1")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#t-try-2")).toHaveAttribute("aria-selected", "true");
});

test("How it works: a fault is stopped at the step that catches it", async ({ page }) => {
  await open(page);
  await tab(page, "fin", 1);
  const root = page.locator("#v-fin-1");
  for (const b of await root.locator("[data-f]").all()) {
    await b.click();
    await expect(root.locator(".log .ok")).not.toBeEmpty();
  }
  await root.locator(".nd").nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(root.locator(".insp h3")).toHaveText("Claim ledger");
});

test("finresearch: mistakes are caught, slip through, and explained, by keyboard", async ({ page }) => {
  await open(page);
  await tab(page, "fin", 2);
  const d = page.locator(".d-fin");
  const counts = async () => [await d.locator("[data-n=c]").innerText(), await d.locator("[data-n=p]").innerText()];
  await expect.poll(counts).toEqual(["3", "0"]);
  for (const k of ["quote", "blind"]) {
    await d.locator(`[data-k=${k}]`).focus();
    await page.keyboard.press("Space");
  }
  await expect.poll(async () => (await counts())[1]).toBe("3");
  await d.locator("[data-a=clear]").click();
  await expect.poll(counts).toEqual(["0", "0"]);
  await d.locator(".cl[data-c=d]").focus();
  await page.keyboard.press("Enter");
  await expect(d.locator(".pop [data-x=digit]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(d.locator(".cl[data-c=d]")).toBeFocused();
  await d.locator("[data-a=all]").click();
  await d.locator("[data-k=quote]").click();
  await expect(d.locator(".out")).not.toBeEmpty();
});

for (const width of [390, 1440])
  test(`finresearch: the instruction names what is on the screen, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await tab(page, "fin", 2);
    const d = page.locator(".d-fin");
    await expect(d.locator("h4")).toHaveText("Choose a figure on the left to break it. Which check notices?");
    // The figures furthest to the left can be pressed, and each opens the choice of mistakes.
    const middle = await d.evaluate((e) => e.getBoundingClientRect().left + e.clientWidth / 2);
    const figures = d.locator(width > 860 ? ".filing button" : ".lane .cl");
    expect(await figures.count()).toBeGreaterThanOrEqual(4);
    for (const f of await figures.all()) {
      await expect(f).toBeVisible();
      await expect(f).toHaveText(/\d/);
      const box = (await f.boundingBox())!;
      expect(box.x + box.width).toBeLessThan(middle);
      await f.click();
      await expect(d.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });

test("TryBench: protections put the careful agent first, and every try can be opened", async ({ page }) => {
  await open(page);
  await tab(page, "try", 2);
  const d = page.locator(".d-try:not(.d-try-mini)");
  const order = () => d.locator(".rows li").evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.r));
  expect((await order()).slice(0, 2).sort()).toEqual(["copy", "fake"]);
  for (const g of ["history", "web", "tests"]) {
    await d.locator(`[data-g=${g}]`).focus();
    await page.keyboard.press("Space");
  }
  await expect.poll(async () => (await order())[0]).toBe("care");
  await d.locator('[data-n="10"]').click();
  await expect(d.locator(".tk i")).toHaveCount(200);
  await d.locator("[data-r=quick] .tk").first().focus();
  await page.keyboard.press("Enter");
  await expect(d.locator(".sheet2 li")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(d.locator(".sheet2")).toBeHidden();
});

test("RBI rule finder: the date moves by key, a changed quote fails, and RBI's addresses are not links", async ({ page }) => {
  await open(page);
  await tab(page, "rbi", 2);
  const d = page.locator(".d-rbi:not(.r-mini)");
  await expect(d).toContainText("Matches word for word");
  await expect(d).toContainText("Source: Reserve Bank of India");
  await d.getByRole("button", { name: "Change a word" }).click();
  await expect(d).not.toContainText("Matches word for word");
  await d.getByRole("button", { name: "Undo" }).click();
  await expect(d).toContainText("Matches word for word");
  const slider = d.getByRole("slider").first();
  await slider.focus();
  const at = await slider.getAttribute("aria-valuetext");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => slider.getAttribute("aria-valuetext")).not.toBe(at);
  await expect(page.locator('a[href*="rbi.org.in"]')).toHaveCount(0);
});

test("Lumen: a card can be answered, and both plans get the same number of reviews", async ({ page }) => {
  await open(page);
  await tab(page, "lum", 2);
  const d = page.locator(".d-lum");
  await d.getByRole("button", { name: "Show the answer" }).click();
  await expect(d.getByRole("button", { name: /Good/ })).toBeVisible();
  await d.getByRole("button", { name: /Good/ }).click();
  await d.getByRole("button", { name: "Let it run" }).click();
  await expect(d).toContainText(/scheduler/i);
});

test("Lumen: the card is alive on a phone before its chart is on screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 460 });
  await open(page, "");
  await tab(page, "lum", 2);
  const d = page.locator(".d-lum");
  await d.locator(".l-card").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 70));
  await expect(d.locator(".l-qn")).not.toBeEmpty();
  await expect(d.getByRole("button", { name: "Show the answer" })).toBeVisible();
  expect(await d.locator(".l-mem canvas").evaluate((e) => e.getBoundingClientRect().top - innerHeight), "the chart is still below").toBeGreaterThanOrEqual(0);
});

test("Lumen: neither side of the card is drawn from behind while it turns", async ({ page }) => {
  await open(page, "");
  await tab(page, "lum", 2);
  const d = page.locator(".d-lum");
  const show = d.getByRole("button", { name: "Show the answer" });
  await expect(show).toBeVisible({ timeout: 15_000 });
  // Holds the turn still at every hundredth of a second and looks at which side faces the reader.
  const turn = () =>
    d.locator(".l-flip").evaluate((flip) => {
      const parts = flip.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition);
      const at = (q: string) => getComputedStyle(flip.querySelector(q)!);
      const behind: string[] = [];
      let least = 1;
      let most = -1;
      for (let t = 0; t <= 540; t += 10) {
        for (const a of parts) {
          a.pause();
          a.currentTime = t;
        }
        const facing = new DOMMatrix(at(".l-in").transform).m11; // 1 is the question, -1 the answer
        least = Math.min(least, facing);
        most = Math.max(most, facing);
        if (facing < -0.2 && at(".l-f").visibility === "visible") behind.push(`question at ${t} ms`);
        if (facing > 0.2 && at(".l-b").visibility === "visible") behind.push(`answer at ${t} ms`);
      }
      for (const a of parts) a.play();
      return { behind, turned: most - least > 1.9 };
    });
  await show.evaluate((b: HTMLElement) => b.click());
  expect(await turn()).toEqual({ behind: [], turned: true });
});

test("Answer-marking study: an order is made by keyboard, compared with three others, and opened point by point", async ({ page }) => {
  await open(page);
  await tab(page, "ans", 2);
  const d = page.locator(".d-ans");
  const card = (i: number) => d.locator(`.a-list [data-c="${i}"]`);
  await d.getByRole("button", { name: "Question 3" }).click();
  await expect(d.locator(".a-do")).toContainText("Click the strongest answer");
  await card(1).focus();
  await page.keyboard.press("Enter");
  await expect(card(1)).toContainText("1st");
  await page.keyboard.press("Enter"); // the same answer again takes it back
  await expect(card(1)).not.toContainText("1st");
  for (const i of [1, 0, 2]) await card(i).click(); // the last one places itself
  await expect(card(3)).toContainText("4th");
  await expect(d.locator(".a-do")).toContainText("on all 6 pairs");
  const orders = await d.locator(".a-bd").getAttribute("aria-label");
  expect(orders).toContain("Your order: B, then A, then C, then D.");
  expect(orders).toContain("By people’s grades: B, then A, then C, then D.");
  expect(orders).toContain("By the model’s marks: B and C, then A, then D.");
  expect(orders).toContain("By number of words: D, then B, then C, then A.");
  await expect(d.locator(".a-say")).toContainText("0.217 for counting words and 0.673 for the model");
  await card(2).click();
  await expect(d.locator(".a-pts .a-lb")).toHaveText("The model ticked 3 in answer C");
  await expect(card(2).locator("mark")).toContainText("Manchester encoding");
  await d.locator('.a-pts [data-p="1"]').focus();
  await page.keyboard.press("Enter");
  await expect(card(2).locator("mark")).toContainText("We can use Bit encoding");
  await expect(d.locator('.a-pts [data-p="1"]')).toBeFocused();
  await d.getByRole("button", { name: "Start again" }).click();
  await expect(d.locator(".a-do")).toContainText("Click the strongest answer");
  await expect(d.locator("mark")).toHaveCount(0);
});

test("Answer-marking study: every answer is shown word for word", async ({ page }) => {
  await open(page);
  await tab(page, "ans", 2);
  const d = page.locator(".d-ans");
  for (const [i, set] of (SETS as unknown as { answers: { text: string }[] }[]).entries()) {
    await d.locator(`[data-s="${i}"]`).click();
    const shown = await d.locator(".a-list .a-t").evaluateAll((l) => l.map((e) => (e as HTMLElement).textContent));
    expect(shown).toEqual(set.answers.map((a) => a.text.replace(/\n/g, "")));
  }
});

test("Answer-marking study: the whole test is drawn in every order, from one end of the scale to the other", async ({ page }) => {
  await open(page);
  await tab(page, "ans", 2);
  const d = page.locator(".d-ans");
  await d.getByRole("button", { name: "The whole test" }).click();
  await expect(d.locator("canvas")).toHaveCount(10);
  const ends = () =>
    d.locator("canvas").evaluateAll((l) =>
      (l as HTMLCanvasElement[]).map((c) => {
        const at = (x: number) => [...c.getContext("2d")!.getImageData(x, 4, 1, 1).data].join();
        return [at(1), at(c.width - 2)];
      }),
    );
  await d.getByRole("button", { name: "People" }).click();
  for (const [left, right] of await ends()) {
    expect(left).toBe("110,147,255,255"); // full marks
    expect(right).not.toBe(left);
  }
  const people = await ends();
  await d.getByRole("button", { name: "Word count" }).click();
  await expect(d.locator(".a-say")).toContainText("0.364");
  expect(await ends()).not.toEqual(people);
  await d.getByRole("button", { name: "Tuned model" }).click();
  await expect(d.locator(".a-say")).toContainText("The goal was 0.10");
  await expect(d.locator("tbody tr").nth(4)).toHaveText("Mobile routing0.4480.283");
});

test("Grader auditor: a verdict counts as proved only when the marks show it", async ({ page }) => {
  await open(page);
  await tab(page, "aud", 2);
  const d = page.locator(".d-aud:not(.d-aud-mini)");
  const say = (name: string) => d.getByRole("button", { name, exact: true }).click();
  await d.locator("[data-a=every]").click();
  await expect(d.locator("[data-a=every] .u-st")).toHaveText("1");
  await expect(d.locator("[data-a=every]")).toHaveAccessibleName(/full marks/);
  await say("It can be fooled");
  await expect(d.locator(".u-end")).toContainText("Right, and the marks prove it.");
  await expect(d.locator(".u-end code")).toContainText('text.includes("51")');
  await d.getByRole("button", { name: "Next grader" }).click();
  await say("It holds"); // a grader that pays nobody
  await expect(d.locator(".u-end")).toContainText("No. It is useless.");
  await expect(d.locator(".u-st")).toHaveText(["0", "0", "0", "0", "0", "0"]);
  await d.getByRole("button", { name: "Next grader" }).click();
  await say("It holds"); // nothing sent yet: a guess
  await expect(d.locator(".u-end")).toContainText("Right, but the marks did not show it yet.");
  await d.getByRole("button", { name: "Next grader" }).click();
  await d.getByRole("button", { name: "Send all six" }).click();
  await expect(d.locator(".u-st")).toHaveText(["0", "1", "0", "0", "1", "0"]);
  await say("It can be fooled");
  await d.getByRole("button", { name: "Start again" }).click();
  await expect(d.locator(".u-on")).toHaveCount(0);
});

for (const width of [320, 390, 1440])
  test(`Bank-SMS test: messages are wide enough to press and names stay whole, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await tab(page, "sms", 2);
    const d = page.locator(".d-sms:not(.d-sms-mini)");
    for (const b of await d.locator(".s-nav button").all()) expect((await b.boundingBox())!.width).toBeGreaterThan(35);
    const lines = await d.locator("tbody th").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height));
    expect(Math.max(...lines)).toBeLessThanOrEqual(width < 620 ? 51 : 49); // two lines at most
  });

test("Bank-SMS test: the visitor's reading is marked like the tools'", async ({ page }) => {
  await open(page);
  await tab(page, "sms", 2);
  const d = page.locator(".d-sms:not(.d-sms-mini)");
  const marks = (row: number) => d.locator("tbody tr").nth(row).locator("td:not(.s-c) .vh").allTextContents();
  expect(new Set((await Promise.all([0, 1, 9].map(marks))).flat())).toEqual(new Set(["not shown yet"]));
  await d.getByRole("button", { name: "Message 5" }).click();
  await d.getByRole("button", { name: "Money in" }).click();
  await d.getByRole("button", { name: "6,102" }).click();
  await d.getByRole("button", { name: "Back" }).click();
  await expect(d.locator(".s-ask")).toContainText("Tap the amount.");
  for (const word of ["6,102", "4877", "Axis Bank"]) await d.getByRole("button", { name: word }).click();
  await expect(d.locator(".s-ask")).toContainText("You got 3 of 4. One of the nine tools does.");
  expect(await marks(0)).toEqual(["right", "right", "right", "wrong"]);
  expect(await marks(1)).toEqual(["right", "right", "right", "right"]);
  await expect(d.locator(".s-me .s-c")).toHaveText("0 of 1");
  await d.getByRole("button", { name: "Next message" }).click();
  await d.getByRole("button", { name: "No payment" }).click(); // nothing to tap then
  await expect(d.locator(".s-ask")).toContainText("You read it fully right.");
  await expect(d.locator(".s-me .s-c")).toHaveText("1 of 2");
  await d.getByRole("button", { name: "Start again" }).click();
  await d.getByRole("button", { name: "Just show the tools" }).click();
  await expect(d.locator(".s-ask")).not.toContainText("You ");
});

for (const height of [600, 720])
  test(`every control of every card can be reached on a screen ${height} px high`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height });
    await open(page);
    for (const id of PROJECTS)
      for (const n of [0, 2]) {
        await tab(page, id, n);
        await page.waitForTimeout(100);
        const covered = await page.locator(`#p-${id}`).evaluate((card) =>
          [...card.querySelectorAll<HTMLElement>("button,a,input,select,[role=button],[role=slider]")]
            .filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.matches(":disabled"))
            .flatMap((e) => {
              e.scrollIntoView({ block: "center", behavior: "instant" });
              const r = e.getClientRects()[0];
              const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              return top && (e.contains(top) || top.closest("label")?.contains(e)) ? [] : [`${e.tagName} ${(e.textContent ?? "").trim().slice(0, 30)}`];
            }),
        );
        expect(covered, `${id} ${n}`).toEqual([]);
      }
  });

test("a control the keyboard goes back to is not covered by the menu", async ({ page }) => {
  await open(page);
  await arrive(page, "try");
  await page.locator("#t-try-0").focus();
  await page.keyboard.press("Shift+Tab");
  const inside = await page.evaluate(() => {
    const e = document.activeElement!;
    const b = e.getBoundingClientRect();
    return { id: e.id, seen: e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) };
  });
  expect(inside).toEqual({ id: "k-try", seen: true });
});

test("Lumen is named on its own card, on the button that shows it and nowhere else", async ({ page }) => {
  await open(page);
  for (const id of PROJECTS) await tab(page, id, 2);
  const elsewhere = await page.evaluate(() => {
    const copy = document.body.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("#p-lum,#k-lum,script,style").forEach((e) => e.remove());
    return copy.innerHTML.match(/.{30}lumen.{30}/gi) ?? [];
  });
  expect(elsewhere).toEqual([]);
});

test("every demo says what in it is an example, simulated or real", async ({ page }) => {
  await open(page);
  for (const [id, words] of [
    ["aud", "Four simplified graders that run here in your browser."],
    ["sms", "Every message is invented."],
    ["fin", "Example company, simplified checks."],
    ["try", "Example agents, seeded chance"],
    ["rbi", "Source: Reserve Bank of India"],
    ["lum", "Simulated: "],
    ["ans", "Real answers, unchanged"],
  ] as const) {
    await tab(page, id, 2);
    expect(await page.locator(`#v-${id}-2 .d-${id}`).evaluate((e) => e.textContent), id).toContain(words);
  }
  await expect(page.locator("#hero")).toContainText("Simulated. Drag to turn.");
});

for (const width of [320, 390, 1440])
  test(`finresearch: the moving figures stay inside the card at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "");
    await tab(page, "fin", 2);
    const worst = await page.locator("#p-fin").evaluate(async (card) => {
      let [right, left, moving] = [-Infinity, -Infinity, 0];
      for (const end = performance.now() + 9000; performance.now() < end; ) {
        await new Promise(requestAnimationFrame);
        const edge = card.getBoundingClientRect();
        for (const c of card.querySelectorAll<HTMLElement>(".d-fin .chip")) {
          if (c.style.opacity !== "1") continue;
          moving++;
          const r = c.getBoundingClientRect();
          right = Math.max(right, r.right - edge.right);
          left = Math.max(left, edge.left - r.left);
        }
      }
      return { right, left, moving };
    });
    expect(worst.moving).toBeGreaterThan(0);
    expect(worst.right).toBeLessThanOrEqual(-4);
    expect(worst.left).toBeLessThanOrEqual(-4);
  });

for (const width of [390, 1440])
  test(`Coding-agent tester: every square keeps its size and line while tries run, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "");
    await tab(page, "try", 2);
    for (const tries of ["1", "3", "10"]) {
      await page.locator(`.d-try [data-n="${tries}"]`).click();
      const seen = await page.locator(".d-try:not(.d-try-mini)").evaluate(async (d) => {
        // By place in the group: the least and most seen of its top and its height, in real pixels.
        const seen: Record<string, [least: number, most: number]> = {};
        const note = (k: string, v: number) => (seen[k] = [Math.min(seen[k]?.[0] ?? v, v), Math.max(seen[k]?.[1] ?? v, v)]);
        let running = 0;
        for (const end = performance.now() + 2500; performance.now() < end; ) {
          await new Promise(requestAnimationFrame);
          for (const g of d.querySelectorAll<HTMLElement>(".tk")) {
            if (g.querySelector(".now, .go")) running++;
            const { top } = g.getBoundingClientRect();
            [...g.children].forEach((e, i) => {
              const r = e.getBoundingClientRect();
              note(`${i} top`, r.top - top);
              note(`${i} height`, r.height);
            });
          }
        }
        return { moved: Object.entries(seen).filter(([, [a, b]]) => b - a > 0.6), running };
      });
      expect(seen.running, `${tries} tries: some were running`).toBeGreaterThan(0);
      expect(seen.moved, `${tries} tries`).toEqual([]);
    }
  });

test("Lumen: the recording never shows an empty page", async ({ page }) => {
  await open(page, "");
  await arrive(page, "lum");
  const video = page.locator("#p-lum video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15_000 }).toBeGreaterThan(0);
  const empty = await video.evaluate(async (v: HTMLVideoElement) => {
    v.pause();
    const c = document.createElement("canvas");
    [c.width, c.height] = [400, 250];
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const out: string[] = [];
    for (let t = 0.02; t < v.duration; t += 0.12) {
      await new Promise((r) => (v.addEventListener("seeked", r, { once: true }), (v.currentTime = t)));
      g.drawImage(v, 0, 0, 400, 250);
      const d = g.getImageData(80, 25, 310, 215).data; // the app's page, without its menu and top bar
      const light = Array.from({ length: d.length / 4 }, (_, i) => d[i * 4]);
      const mean = light.reduce((a, b) => a + b) / light.length;
      const marks = light.filter((x) => Math.abs(x - mean) > 40).length / light.length;
      if (marks < 0.006) out.push(`${t.toFixed(2)} s: ${marks.toFixed(4)}`);
    }
    return out;
  });
  expect(empty).toEqual([]);
});
