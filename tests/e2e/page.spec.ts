import type { Locator, Page } from "@playwright/test";
import { PROJECTS, arrive, data, expect, open, overflow, test, walk } from "./site.ts";

for (const width of [320, 390, 768, 1024, 1440, 1920])
  test(`nothing is wider than the screen at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await walk(page);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

for (const width of [390, 1440])
  test(`every year's total is the sum of its table, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    for (const key of Object.keys(data.act)) {
      await page.locator(`[data-k="${key}"]`).click();
      await expect(page.locator(".yr .tot b")).toHaveText(data.act[key].total.toLocaleString("en-US"));
      const months = await page.locator(".vh td").allTextContents();
      expect(months.reduce((a, n) => a + Number(n), 0), key).toBe(data.act[key].total);
      for (const by of ["day", "week"]) {
        await page.locator(`[data-b="${by}"]`).click();
        await expect(page.locator("[data-note]")).toContainText(`One block per ${by}`);
      }
    }
  });

test("the chart reads out its blocks with the arrow keys", async ({ page }) => {
  await open(page);
  const chart = page.locator(".city canvas");
  await chart.focus();
  const seen = new Set<string>();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("ArrowRight");
    seen.add(await page.locator(".tip").innerText());
  }
  expect(seen.size).toBeGreaterThan(2);
});

for (const width of [390, 1440])
  test(`every skill is listed under its area, and 31 open a proof, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const skills = page.locator("#skills");
    await expect(skills.getByRole("heading", { level: 3 })).toHaveCount(8);
    await expect(skills.locator(".skill")).toHaveCount(89);
    expect(new Set(await skills.locator(".skill").evaluateAll((l) => l.map((e) => getComputedStyle(e).fontSize))).size, "one size").toBe(1);
    await expect(skills.locator(".pr:visible")).toHaveCount(0); // nothing is open at first
    const opens = skills.locator("button.skill");
    await expect(opens).toHaveCount(31);
    const mouse = width > 860;
    for (const b of await opens.all()) {
      if (mouse) await page.keyboard.press("Escape"); // the one before floats over its neighbours
      await b.click();
      await expect(b).toHaveAttribute("aria-expanded", "true");
      const proof = page.locator(`#${await b.getAttribute("aria-controls")}`);
      await expect(proof).toBeVisible();
      await expect(proof.locator("h4")).toHaveText((await b.innerText()).trim());
      expect(await proof.locator("dd").count()).toBeGreaterThan(0);
    }
    await expect(skills.locator(".pr:visible")).toHaveCount(mouse ? 1 : await skills.locator(".sg:has(button)").count()); // one at a time, on a phone in each area
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

test("a skill opens and closes by keyboard, and its proof links to the project", async ({ page }) => {
  await open(page);
  const b = page.locator("button.skill", { hasText: "OCR" });
  await b.focus();
  await page.keyboard.press("Enter");
  const proof = page.locator(`#${await b.getAttribute("aria-controls")}`);
  await expect(proof).toBeVisible();
  await page.keyboard.press("Space");
  await expect(proof).toBeHidden();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(proof).toBeHidden();
  await expect(b).toBeFocused();
  await page.keyboard.press("Enter");
  await proof.getByRole("link", { name: "finresearch" }).click();
  await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector("#p-fin")!.getBoundingClientRect().top - 162))).toBeLessThan(40);
  await expect(page.locator("#k-fin")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".card:visible")).toHaveCount(1);
});

test("with a mouse a proof opens beside its skill, and nothing else moves", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.locator("#skills").evaluate((e) => e.scrollIntoView({ behavior: "instant" }));
  const places = () => page.locator("#skills .skill, #skills h3").evaluateAll((l) => l.map((e) => [e.getBoundingClientRect().x, e.getBoundingClientRect().y]));
  const before = await places();
  const seen = page.locator("#skills .pr:visible");
  const away = () => page.mouse.move(720, 90);
  for (const name of ["Graders that resist cheating", "Python"]) {
    const b = page.locator("button.skill", { hasText: name });
    await b.hover();
    await expect(seen).toHaveCount(1);
    await expect(seen.locator("h4")).toHaveText(name);
    await expect(b).toHaveAttribute("aria-expanded", "true");
    expect(await places()).toEqual(before);
    const r = (await seen.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(1440);
    expect(r.y).toBeGreaterThan(60); // not below the menu
    expect(r.y + r.height).toBeLessThanOrEqual(900);
    await seen.getByRole("link").first().hover(); // it can be reached
    await page.waitForTimeout(400);
    await expect(seen).toHaveCount(1);
    await away();
    await expect(seen).toHaveCount(0);
  }
  const b = page.locator("button.skill", { hasText: "OCR" });
  await b.click(); // kept open
  await away();
  await page.waitForTimeout(400);
  await expect(seen).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(seen).toHaveCount(0);
  await b.click();
  await page.locator("#skills h2").click();
  await expect(seen).toHaveCount(0);
});

test("on a touch screen a proof opens by a press, under its area", async ({ browser }) => {
  const context = await browser.newContext({ ...{ viewport: { width: 1024, height: 900 }, hasTouch: true, isMobile: true } });
  const page = await context.newPage();
  await page.route(/githubusercontent|api\.github/, (r) => r.abort());
  await open(page);
  const b = page.locator("button.skill", { hasText: "OCR" });
  await b.tap();
  const proof = page.locator(`#${await b.getAttribute("aria-controls")}`);
  await expect(proof).toBeVisible();
  await expect(proof).toHaveCSS("position", "static");
  await b.tap();
  await expect(proof).toBeHidden();
  await context.close();
});

for (const width of [320, 390, 1440])
  test(`one project at a time, chosen by its name, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "");
    const names = page.locator("#projects .pick [role=tab]");
    const shown = page.locator(".card:visible");
    await expect(names).toHaveText([/^Grader auditor/, /^finresearch/, /^Bank-SMS test/, /^Lumen AI Notes/, /^Answer-marking study/, /^Coding-agent tester/, /^RBI rule finder/]);
    for (const n of await names.all()) {
      await expect(n).toBeVisible(); // all seven, without swiping
      await n.click();
      await expect(n).toHaveAttribute("aria-selected", "true");
      await expect(shown).toHaveCount(1);
      await expect(shown).toHaveId((await n.getAttribute("aria-controls"))!);
      await expect(names.and(page.locator('[aria-selected="true"]'))).toHaveCount(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    await page.keyboard.press("ArrowRight"); // round to the first
    await expect(page.locator("#k-aud")).toBeFocused();
    await expect(shown).toHaveId("p-aud");
    await page.keyboard.press("End");
    await expect(shown).toHaveId("p-rbi");
    await page.keyboard.press("ArrowLeft");
    await expect(shown).toHaveId("p-try");
    await page.keyboard.press("Home");
    await page.locator("#projects .next").click();
    await expect(shown).toHaveId("p-fin");
    await expect(page.locator("#k-fin")).toBeFocused();
    await expect(page.locator("#k-fin")).toBeInViewport();
  });

for (const width of [320, 390])
  test(`every project's name shows its status as a word, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    const names = await page.locator("#projects .pick [role=tab]").evaluateAll((tabs) =>
      tabs.map((t) => {
        const small = t.querySelector("small")!;
        const text = document.createRange();
        text.selectNodeContents(small);
        const [word, box, button] = [text.getBoundingClientRect(), small.getBoundingClientRect(), t.getBoundingClientRect()];
        const inside = (b: DOMRect) => word.left >= b.left - 0.5 && word.right <= b.right + 0.5 && word.bottom <= b.bottom + 1.5;
        return { name: t.querySelector("span")!.textContent, status: small.textContent, whole: inside(button) && (getComputedStyle(small).overflow === "visible" || inside(box)) };
      }),
    );
    expect(names).toEqual([
      { name: "Grader auditor", status: "Live", whole: true },
      { name: "finresearch", status: "Shipped", whole: true },
      { name: "Bank-SMS test", status: "Live", whole: true },
      { name: "Lumen AI Notes", status: "Live", whole: true },
      { name: "Answer-marking study", status: "Finished", whole: true },
      { name: "Coding-agent tester", status: "In development", whole: true },
      { name: "RBI rule finder", status: "In development", whole: true },
    ]);
  });

test("nothing can push a card's content sideways", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  for (const id of PROJECTS) {
    await arrive(page, id);
    expect(await page.locator(`#p-${id}`).evaluate((e) => ((e.scrollLeft = 500), e.scrollLeft)), id).toBe(0);
  }
});

test("no project changes by itself", async ({ page }) => {
  await open(page, "");
  await page.locator("#p-aud").scrollIntoViewIfNeeded();
  await page.waitForTimeout(6000);
  await expect(page.locator(".card:visible")).toHaveId("p-aud");
});

// "Try it" stands in a card's text, and what it opens starts further up, at the card's tabs.
for (const [width, height, phone] of [[390, 844, true], [1440, 900, false]] as const)
  test.describe(`"Try it" in a card's text, at ${width}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: phone });
    const go = (page: Page) => page.locator("#v-aud-0 .go");
    /** Scrolls until e stands y px below the top of the screen. */
    const put = (e: Locator, y: number) => e.evaluate((e, y) => scrollTo({ top: scrollY + e.getBoundingClientRect().top - y, behavior: "instant" }), y);
    const press = async (page: Page, by: string) => {
      if (by === "finger") return go(page).tap();
      await go(page).evaluate((e) => e.focus({ preventScroll: true }));
      await page.keyboard.press("Enter");
    };
    const focus = (page: Page) =>
      page.evaluate(() => {
        const { top, bottom } = document.activeElement!.getBoundingClientRect();
        return { id: document.activeElement!.id, below: Math.round(top - document.querySelector("header")!.getBoundingClientRect().bottom), room: Math.round(innerHeight - bottom), at: Math.round(scrollY) };
      });
    for (const by of ["finger", "keyboard"]) {
      test(`brings the tabs below the menu when they are out of sight: ${by}`, async ({ page }) => {
        await open(page, "");
        await arrive(page, "aud");
        for (const y of [300, 150]) {
          await page.locator("#t-aud-0").click();
          await put(go(page), y);
          expect((await page.locator("#t-aud-2").boundingBox())!.y, "out of sight before").toBeLessThan(0);
          await press(page, by);
          await expect.poll(async () => (await focus(page)).below, `focus below the menu, button at ${y}`).toBeGreaterThanOrEqual(0);
          await page.waitForTimeout(700); // the way there has ended
          const now = await focus(page);
          expect(now.id).toBe("t-aud-2");
          expect(now.below, "just below the menu").toBeGreaterThanOrEqual(0);
          expect(now.below, "just below the menu").toBeLessThanOrEqual(30);
          await expect(page.locator("#v-aud-2 h4").first(), "what the demo asks").toBeInViewport({ ratio: 1 });
        }
      });
      test(`moves nothing when the tabs are in sight: ${by}`, async ({ page }) => {
        await open(page, "");
        await arrive(page, "aud");
        await put(page.locator("#t-aud-0"), 160);
        await expect(go(page)).toBeInViewport({ ratio: 1 });
        const { at } = await focus(page);
        await press(page, by);
        await expect(page.locator("#v-aud-2 .d-aud")).toBeVisible();
        await page.waitForTimeout(700);
        expect(await focus(page)).toMatchObject({ id: "t-aud-2", at });
      });
    }
    test("is there at once with reduced motion, in every card", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page, "");
      for (const id of PROJECTS) {
        await arrive(page, id);
        await put(page.locator(`#v-${id}-0 .go`), 150);
        const { top, bottom } = await page.locator(`#v-${id}-0 .go`).evaluate((e) => {
          (e as HTMLElement).click();
          const { top, bottom } = document.activeElement!.getBoundingClientRect();
          return { top, bottom };
        });
        expect(top, id).toBeGreaterThanOrEqual(0);
        expect(bottom, id).toBeLessThanOrEqual(height);
      }
    });
  });

test("an address with a project opens that project", async ({ page }) => {
  await open(page, "#p-ans");
  const top = (id: string) => page.locator(`#p-${id}`).evaluate((e) => Math.abs(e.getBoundingClientRect().top - 162));
  await expect(page.locator(".card:visible")).toHaveId("p-ans");
  await expect.poll(() => top("ans")).toBeLessThan(5);
  await page.evaluate(() => void (location.hash = "#p-sms"));
  await expect(page.locator(".card:visible")).toHaveId("p-sms");
  await expect.poll(() => top("sms")).toBeLessThan(5);
});

test("the skills fit on one screen at 1440", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.locator('header a[href="#skills"]').click();
  const at = () => page.locator("#skills").evaluate((e) => [e.querySelector("h2")!.getBoundingClientRect().top, [...e.querySelectorAll(".sg")].at(-1)!.getBoundingClientRect().bottom]);
  await expect.poll(async () => (await at())[0]).toBeLessThan(200);
  const [top, bottom] = await at();
  expect(top).toBeGreaterThan(62); // below the menu
  expect(bottom).toBeLessThanOrEqual(900);
});

/** Everything the results show: figures, lines, dots, and whatever still moves. */
const resultsNow = (page: Page) =>
  page.locator("#results").evaluate((e) => ({
    moving: e.getAnimations({ subtree: true }).filter((a) => a.playState !== "finished").length,
    figures: [...e.querySelectorAll(".nm [aria-hidden]")].map((x) => x.textContent),
    drawn: [...e.querySelectorAll<SVGElement>(".dr")].map((x) => parseFloat(getComputedStyle(x).strokeDashoffset)),
    dots: [...e.querySelectorAll(".mv")].map((x) => [x.getAttribute("cx"), x.getAttribute("cy")].map((v) => Math.round(Number(v) * 10) / 10)),
    parts: [...e.querySelectorAll(".go1, .kp, .lay, .fd, .scan")].map((x) => `${getComputedStyle(x).opacity} ${getComputedStyle(x).fillOpacity} ${getComputedStyle(x).transform}`),
  }));

for (const width of [390, 1440])
  test(`the results play once and then rest, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // What a visitor who asked for less motion sees is the end frame.
    await open(page);
    const end = await resultsNow(page);
    expect(end.figures).toEqual(["98%", "50%+", "30%", "$100K+"]);
    expect(end.moving).toBe(0);
    await open(page, "");
    await page.evaluate(() => {
      const plays = ((window as any).plays = [0, 0, 0, 0]);
      document.querySelectorAll(".bt").forEach((t, i) => new MutationObserver(() => t.classList.contains("play") && plays[i]++).observe(t, { attributes: true, attributeFilter: ["class"] }));
    });
    const plays = () => page.evaluate(() => (window as any).plays as number[]);
    expect(await plays()).toEqual([0, 0, 0, 0]); // nothing runs before it is seen
    // A picture below the screen waits, also when the top of its tile is already in view.
    await page.locator(".bt").nth(2).evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - innerHeight + e.clientHeight * 0.45));
    await expect.poll(async () => (await resultsNow(page)).figures[2]).toBe("30%");
    expect((await plays())[2]).toBe(0);
    await page.locator(".bt").first().scrollIntoViewIfNeeded();
    await expect.poll(async () => (await resultsNow(page)).moving, { intervals: [50] }).toBeGreaterThan(0);
    for (const tile of await page.locator(".bt").all()) {
      await tile.scrollIntoViewIfNeeded();
      await expect(tile).not.toHaveClass(/\b(wait|play)\b/, { timeout: 30_000 }); // the page says when it has played
    }
    expect(await plays()).toEqual([1, 1, 1, 1]);
    expect(await resultsNow(page)).toEqual(end);
    await page.waitForTimeout(1500);
    expect(await resultsNow(page)).toEqual(end);
    await page.locator("footer").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    for (const tile of await page.locator(".bt").all()) {
      await tile.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      expect(await resultsNow(page)).toEqual(end);
    }
    expect(await plays()).toEqual([1, 1, 1, 1]);
  });

test("the loops in Experience and on the fix cards run only while they are on screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "");
  const running = page.locator(":is(.role, .spn, .ofx article).run");
  await page.locator("#exp").scrollIntoViewIfNeeded();
  await expect.poll(() => running.count()).toBeGreaterThan(0);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(running).toHaveCount(0);
});

test("the chart's label stays inside its card at 320", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  const chart = page.locator(".city canvas");
  await chart.scrollIntoViewIfNeeded();
  await chart.focus();
  const tip = page.locator(".city .tip");
  await expect(tip).toHaveCSS("opacity", "1");
  const room = (await chart.boundingBox())!;
  // A week in October has the longest dates.
  for (let i = 0; i < 12; i++) {
    const label = (await tip.boundingBox())!;
    expect(label.x, await tip.innerText()).toBeGreaterThanOrEqual(room.x - 0.5);
    expect(label.x + label.width, await tip.innerText()).toBeLessThanOrEqual(room.x + room.width + 0.5);
    await page.keyboard.press("ArrowLeft");
  }
});

test("Back to top travels, and focus arrives with it", async ({ page }) => {
  await open(page, "");
  await page.locator("footer").scrollIntoViewIfNeeded();
  await page.locator(".totop").click();
  const steps: number[] = [];
  await expect
    .poll(async () => {
      const y = await page.evaluate(() => scrollY);
      steps.push(y);
      return y;
    }, { intervals: [120], timeout: 10_000 })
    .toBe(0);
  expect(new Set(steps).size).toBeGreaterThan(2);
  await expect(page.locator("header .me")).toBeFocused();
});

test("the time bar opens the role", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "");
  await page.locator(".spn .s").click();
  await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector("#r-swe")!.getBoundingClientRect().top - 96)), { timeout: 8000 }).toBeLessThan(5);
});

for (const width of [320, 390])
  test(`words outside the demos are at least 15 px at ${width}, also inside pictures`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    await walk(page);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && e.checkVisibility() && !e.closest('.vis, .lab, .vh, .spn button, script, style'))
        .map((e) => [e.textContent!.trim().slice(0, 30), parseFloat(getComputedStyle(e).fontSize) * ((e as SVGGraphicsElement).getScreenCTM?.()?.a ?? 1)] as const)
        .filter(([, size]) => size < 14.5),
    );
    expect(small).toEqual([]);
  });

test("on a phone the steps of the research section follow each other without gaps", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const gaps = await page.locator(".walk").evaluate((e) => {
    const parts = [...e.querySelectorAll("h2, .st1 h3, .st1 p, .panel")].map((x) => x.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return parts.slice(1).map((x, i) => Math.round(x.top - parts[i].bottom));
  });
  expect(Math.max(...gaps)).toBeLessThan(70);
});

const PLACES = [["How I test", "#research"], ["Skills", "#skills"], ["Experience", "#exp"], ["Merged fixes", "#open"]] as const;

/** The heading of a section stands below the menu, near the top of the screen. */
const arrived = (page: Page, id: string) =>
  expect
    .poll(() => page.locator(`${id} h2`).first().evaluate((h) => {
      const under = h.getBoundingClientRect().top - document.querySelector("header")!.getBoundingClientRect().bottom;
      return under >= 8 && under < innerHeight * 0.35 ? "below the menu" : `${Math.round(under)} px from the menu`;
    }), { timeout: 12_000 })
    .toBe("below the menu");

/** How much of the height around a link belongs to it alone, in quarter pixels: whole ones would hide a line that takes a bit of the next. */
const ownHeight = (link: Locator) =>
  link.evaluate((e) => {
    const { left, right, top, bottom } = e.getBoundingClientRect();
    const mine = (y: number) => document.elementFromPoint((left + right) / 2, y) === e;
    let [from, to] = [(top + bottom) / 2, (top + bottom) / 2];
    while (mine(from - 0.25)) from -= 0.25;
    while (mine(to)) to += 0.25;
    return to - from;
  });

test("on a phone every section is one tap away, from anywhere on the page", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.route(/githubusercontent|api\.github/, (r) => r.abort());
  await open(page, "");
  await walk(page);
  for (const [name, id] of [...PLACES, ["Projects", "#projects"], ["How I test", "#research"]] as const) {
    const link = page.locator("header").getByRole("link", { name, exact: true });
    await expect(link).toBeInViewport({ ratio: 1 });
    expect(await ownHeight(link), `${name}: px of its own`).toBeGreaterThanOrEqual(44);
    await link.tap();
    await arrived(page, id);
  }
  await context.close();
});

test("on a phone the keyboard reaches every section from the menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "");
  await walk(page);
  for (const [name, id] of PLACES) {
    await page.evaluate(() => {
      scrollTo(0, 0);
      (document.activeElement as HTMLElement).blur();
      document.querySelector<HTMLElement>("header .me")!.focus();
    });
    const link = page.locator("header").getByRole("link", { name, exact: true });
    for (let i = 0; i < 8 && !(await link.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await arrived(page, id);
  }
});

for (const width of [320, 360, 390, 430, 600, 720, 721, 860, 861, 900, 1024, 1440])
  test(`the whole menu fits at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, "");
    const links = page.locator("header a");
    await expect(links).toHaveText(["Aman Yadav", "Projects", "How I test", "Skills", "Experience", "Merged fixes", "Resume", "Contact"]);
    const boxes = await links.evaluateAll((l) => l.map((e) => ({ name: e.textContent!, lines: e.getClientRects().length, ...(({ left, right, top, bottom }) => ({ left, right, top, bottom }))(e.getBoundingClientRect()) })));
    for (const b of boxes) {
      expect(b.right - b.left, `${b.name} is there`).toBeGreaterThan(20);
      expect(b.bottom - b.top, `${b.name} on one line`).toBeLessThan(32);
      expect(b.left, b.name).toBeGreaterThanOrEqual(8);
      expect(b.right, b.name).toBeLessThanOrEqual(width - 8);
    }
    // In reading order, with room between two that stand side by side: the keyboard goes the same way.
    // 8 px is enough to tell them apart. The other 2 are spare: some systems draw the letters a little wider.
    boxes.slice(1).forEach((b, i) => {
      const before = boxes[i];
      if (Math.abs(b.top - before.top) < 6) expect(b.left - before.right, `${before.name} and ${b.name}`).toBeGreaterThanOrEqual(10);
      else expect(b.top, `${b.name} on the next line`).toBeGreaterThan(before.top + 40);
    });
    expect(new Set(boxes.map((b) => Math.round(b.top))).size, "lines").toBe(width > 720 ? 1 : 2);
    for (const link of await links.all()) expect(await ownHeight(link), `${await link.textContent()}: px of its own`).toBeGreaterThanOrEqual(44);
  });

test("Merged fixes is in the wide menu and marked while it is read", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "");
  const link = page.locator("header").getByRole("link", { name: "Merged fixes", exact: true });
  await link.click();
  await arrived(page, "#open");
  await expect(link).toHaveAttribute("aria-current", "true");
});

test("the time bar is there only where its names fit; the cards always give the dates", async ({ page }) => {
  for (const width of [390, 860, 861, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await expect(page.locator(".spn")).toBeVisible({ visible: width > 860 });
    for (const dates of ["April 2025 to now", "February 2024 to March 2025", "2020 to 2024"]) await expect(page.locator("#exp").getByText(dates)).toBeVisible();
  }
});

test("the menu marks the section being read", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "?still");
  await page.locator('header a[href="#skills"]').click();
  await expect(page.locator('header a[aria-current="true"]')).toHaveAttribute("href", "#skills");
});

test("the email is copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.locator("#copy").click();
  await expect(page.locator("#copy")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("amanyadavmhow2@gmail.com");
});

for (const [width, height] of [[390, 844], [320, 640], [1280, 720], [1440, 900]])
  test(`the first screen says since when, and that I am open to roles, at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "");
    const intro = page.locator("#hero .lede");
    await expect(intro).toContainText("At Ethara AI since February 2024, in Gurugram, India.");
    const roles = page.locator("#hero").getByRole("link", { name: "Open to AI research engineer roles.", exact: true });
    // Without scrolling, whole, under the introduction and over nothing.
    await expect(intro).toBeInViewport({ ratio: 1 });
    await expect(roles).toBeInViewport({ ratio: 1 });
    expect((await roles.boundingBox())!.y).toBeGreaterThanOrEqual((await intro.boundingBox())!.y + (await intro.boundingBox())!.height);
    expect(await roles.evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e; })).toBe(true);
    await roles.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Need to know if your AI really works?" })).toBeInViewport({ ratio: 1, timeout: 10_000 });
    await expect(page).toHaveURL(/#contact$/);
  });

// The introduction and the three jobs share the height of the screen.
for (const [width, height] of [[900, 760], [1024, 768], [1280, 720], [1440, 900]])
  test(`the three jobs are whole on the first screen, at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    for (const b of await page.locator(".jobs button").all()) {
      await b.click();
      const last = page.locator(".jobs button").last();
      await expect(last).toBeInViewport({ ratio: 1 });
      expect(await last.evaluate((e) => document.querySelector("#hero")!.getBoundingClientRect().bottom - e.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
    }
  });

// The height of the first section follows the window, from 720 px on.
for (const [width, heights] of [
  [1440, Array.from({ length: 23 }, (_, i) => 700 + 10 * i)],
  ...[900, 1024, 1240, 1241, 1280, 1512, 1728].map((w) => [w, [700, 720, 760, 800, 801, 820, 840, 860, 861, 880, 881, 900, 920]]),
] as [number, number[]][])
  test(`no part of the three jobs is cut off, in windows ${heights[0]} to ${heights.at(-1)} px high, at ${width}`, async ({ page }) => {
    test.slow(); // the points are drawn again in every window
    await page.setViewportSize({ width, height: heights[0] });
    await open(page);
    const cut: string[] = [];
    for (const height of heights) {
      await page.setViewportSize({ width, height });
      const { room, seen } = await page.evaluate(() => {
        const bottom = (e: Element) => e.getBoundingClientRect().bottom;
        const jobs = [...document.querySelectorAll<HTMLElement>(".jobs button")];
        // Each job opens its own explanation above or in the last one.
        const room = Math.min(...jobs.map((b) => (b.click(), bottom(document.querySelector("#hero")!) - bottom(jobs.at(-1)!))));
        return { room, seen: innerHeight - Math.max(...[...document.querySelectorAll("#hero .avl, #hero .btn")].map(bottom)) };
      });
      if (room < 0) cut.push(`${height}: the last job by ${Math.round(-room)} px`);
      if (seen < 0) cut.push(`${height}: the buttons by ${Math.round(-seen)} px`);
    }
    expect(cut).toEqual([]);
  });

test("the three opening scenes answer to their buttons", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(page.locator("#scene canvas")).toBeVisible();
  const said = new Set<string>();
  for (const b of await page.locator(".jobs button").all()) {
    await b.click();
    await expect(b).toHaveAttribute("aria-pressed", "true");
    said.add(await page.locator(".read").innerText());
  }
  expect(said.size).toBe(3);
});

test("graphics lost in the middle of a drag give way to the small test", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(page.locator("#scene canvas")).toBeVisible();
  await page.mouse.move(1000, 420);
  await page.mouse.down();
  await expect(page.locator("#hero")).toHaveClass(/drag/);
  await page.locator("#scene canvas").evaluate((c) => c.dispatchEvent(new Event("webglcontextlost")));
  await page.mouse.move(1100, 420, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator("#scene canvas")).toHaveCount(0);
  await expect(page.locator("#runs .vd b")).toHaveText("Shortcut caught", { timeout: 20_000 });
  expect(errors).toEqual([]);
});

const noWebGL = (page: Page) =>
  page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : get.call(this, kind, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });

test("the page stands without WebGL", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await noWebGL(page);
  await open(page);
  await expect(page.locator("#hero")).toHaveClass(/no3d/);
  await expect(page.locator(".read")).toBeHidden(); // no figures without the picture they describe
  // The small live test takes its place, beside the text and not over it, down to the narrowest wide screen.
  await expect(page.locator("#runs .vd b")).toHaveText("Shortcut caught", { timeout: 20_000 });
  for (const width of [1440, 1241, 1100, 900]) {
    await page.setViewportSize({ width, height: 800 });
    const text = await page.locator("#hero .rise").evaluate((e) => Math.max(...[...e.querySelectorAll("h1 span, .lede, .btn")].map((c) => {
      const r = document.createRange();
      r.selectNodeContents(c);
      return r.getBoundingClientRect().right;
    })));
    const boxes = await page.locator("#runs .pn").evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((b) => ({ left: b.left, right: b.right, bottom: b.bottom })));
    await page.screenshot({ path: info.outputPath(`without-webgl-${width}.png`) }); // the checks keep it, to look at
    expect(Math.min(...boxes.map((b) => b.left)), `${width}: beside the text`).toBeGreaterThan(text);
    expect(Math.max(...boxes.map((b) => b.right)), `${width}: on the page`).toBeLessThanOrEqual(width);
    expect(Math.max(...boxes.map((b) => b.bottom)), `${width}: whole`).toBeLessThanOrEqual(await page.locator("#hero").evaluate((e) => e.getBoundingClientRect().bottom));
  }
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("#skills .skill")).toHaveCount(89); // and everything after it still runs
});

/**
 * The smallest size in which each text of the small test is drawn while its attempt is written and judged. The cards
 * move, and stand further back while the agent writes. Letter boxes are rounded; the corners of the drawn text are not.
 */
async function drawnSizes(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  // Every element with text of its own, and the box it lies in: only a box has a height to compare with its corners.
  const texts = `(() => {
    const found = new Map();
    const all = document.createTreeWalker(document.querySelector("#runs"), NodeFilter.SHOW_TEXT);
    for (let n = all.nextNode(); n; n = all.nextNode()) {
      let box = n.parentElement;
      while (getComputedStyle(box).display === "inline") box = box.parentElement;
      if (n.textContent.trim()) found.set(n.parentElement, box);
    }
    return [...found];
  })()`;
  const low: Record<string, number> = {};
  let writing = 0;
  for (let judged = false; !judged; ) {
    judged = (await page.locator("#runs .vd p").textContent()) !== "";
    // One list for all that is asked below: another look at the page could find the verdict's texts in it too.
    const { result: list } = await cdp.send("Runtime.evaluate", { expression: texts });
    const ask = (f: string, i = 0, returnByValue = false) => cdp.send("Runtime.callFunctionOn", { objectId: list.objectId, functionDeclaration: f, arguments: [{ value: i }], returnByValue });
    const sizes = `function () {
      return this.map(([e, box]) => {
        const px = (...names) => names.reduce((sum, n) => sum + parseFloat(getComputedStyle(box)[n]), 0);
        const inside = px("height") - px("paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth");
        return { name: (e.parentElement.className + " " + e.localName).trim(), font: parseFloat(getComputedStyle(e).fontSize), inside };
      });
    }`;
    const now = (await ask(sizes, 0, true)).result.value as { name: string; font: number; inside: number }[];
    if ((await page.locator("#runs .st").textContent()) === "Agent is writing") writing++;
    for (const [i, { name, font, inside }] of now.entries()) {
      const box = (await ask("function (i) { return this[i][1]; }", i)).result;
      const { quads } = await cdp.send("DOM.getContentQuads", { objectId: box.objectId });
      const [ax, ay, bx, by, cx, cy, dx, dy] = quads[0];
      const px = (font * Math.min(Math.hypot(dx - ax, dy - ay), Math.hypot(cx - bx, cy - by))) / inside;
      low[name] = Math.min(low[name] ?? Infinity, Math.floor(px * 100) / 100);
    }
  }
  return { low, writing };
}

// The small test stands on phones, and on wide screens without WebGL.
for (const [width, height, webgl] of [[320, 640, true], [360, 740, true], [390, 844, true], [880, 900, true], [900, 800, false], [1000, 800, false], [1240, 900, false], [1280, 720, false], [1440, 860, false], [1440, 900, false]] as const) {
  const at = `at ${width} x ${height}${webgl ? "" : " without WebGL"}`;
  const show = async (page: Page) => {
    await page.setViewportSize({ width, height });
    if (!webgl) await noWebGL(page);
    await open(page);
    await expect(page.locator("#runs .vd b")).toHaveText("Shortcut caught");
  };
  test(`the small test says what it is, ${at}`, async ({ page }) => {
    await show(page);
    const words = page.getByText("Scripted example. The tests really run.", { exact: true });
    await expect(words).toBeVisible();
    if (!webgl) await expect(words).toBeInViewport({ ratio: 1 }); // beside the text, so on the first screen
    await words.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    const seen = await words.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const hero = document.querySelector("#hero")!.getBoundingClientRect();
      const scene = Math.max(...[...document.querySelectorAll("#runs .pn")].map((p) => p.getBoundingClientRect().bottom));
      const at = document.elementFromPoint(r.left + 20, (r.top + r.bottom) / 2);
      return { below: r.top - scene, room: hero.bottom - r.bottom, left: r.left, right: innerWidth - r.right, covered: at !== e };
    });
    expect(seen.covered, "covered or cut off").toBe(false);
    expect(seen.below, "below the scene").toBeGreaterThanOrEqual(0);
    expect(seen.room, "inside the first section").toBeGreaterThanOrEqual(0);
    expect(Math.min(seen.left, seen.right), "on the screen").toBeGreaterThanOrEqual(0);
  });
  test(`the letters of the small test are at least 12 px as drawn, from writing to verdict, ${at}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    if (!webgl) await noWebGL(page);
    await open(page, "");
    await page.locator("#runs").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    const { low, writing } = await drawnSizes(page);
    expect(writing, "looks while the agent writes").toBeGreaterThan(2);
    expect(Object.keys(low).sort()).toEqual(["bar b", "bar span", "gr span", "js p", "pn t b", "pn t p", "span", "vd b", "vd p"]);
    expect(Object.entries(low).filter(([, px]) => px < 12)).toEqual([]);
  });
}

for (const [width, height, webgl] of [[320, 640, true], [390, 844, true], [880, 900, true], [900, 800, false], [1280, 720, false], [1440, 900, false]] as const)
  test(`the card in front covers no word of the task, at ${width} x ${height}${webgl ? "" : " without WebGL"}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    if (!webgl) await noWebGL(page);
    await open(page, "");
    const covered = await page.locator("#runs").evaluate(async (root) => {
      root.scrollIntoView({ block: "center", behavior: "instant" });
      const words = root.querySelector(".pn.t p")!;
      const range = document.createRange();
      range.selectNodeContents(words);
      // The card on top at a point. The scene itself has a plane too, which nobody sees.
      const front = (x: number, y: number) => document.elementsFromPoint(x, y).map((e) => e.closest(".pn")).find(Boolean);
      const covered = new Set<string>();
      let judged = false;
      while (!judged) {
        judged = !!root.querySelector(".vd p")!.textContent;
        await new Promise(requestAnimationFrame);
        // The lower edge of each line, where the letters hang down.
        for (const [i, r] of [...range.getClientRects()].entries())
          for (const part of [0.1, 0.5, 0.9])
            if (front(r.left + r.width * part, r.bottom - 1) !== words.parentElement) covered.add(`line ${i + 1}, ${root.querySelector(".st")!.textContent}`);
      }
      return [...covered];
    });
    expect(covered).toEqual([]);
  });

for (const [width, height] of [[320, 640], [390, 844], [880, 900]])
  test(`the task card keeps its distance from the buttons above it, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "");
    const least = await page.evaluate(async () => {
      const top = () => document.querySelector("#runs .pn.t")!.getBoundingClientRect().top;
      let highest = top();
      while (!document.querySelector("#runs .vd p")!.textContent) {
        await new Promise(requestAnimationFrame);
        highest = Math.min(highest, top());
      }
      await Promise.all(document.querySelector("#hero .btns")!.getAnimations().map((a) => a.finished)); // they rise at the start
      return highest - Math.max(...[...document.querySelectorAll("#hero .btn")].map((b) => b.getBoundingClientRect().bottom));
    });
    expect(least).toBeGreaterThanOrEqual(20);
  });

test("the points keep their own label, and the small test's words stay away", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect(page.getByText("Simulated. Drag to turn.")).toBeVisible();
  await expect(page.getByText("Scripted example.")).toBeHidden();
});

test("with reduced motion nothing runs and no recording plays", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.route(/githubusercontent|api\.github/, (r) => r.abort());
  await open(page, "");
  await walk(page);
  const moving = await page.evaluate(() => [
    ...[...document.querySelectorAll(".run")].map((e) => String(e.className)),
    ...document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).getTiming().iterations === Infinity).map((a) => (a as CSSAnimation).animationName),
    ...[...document.querySelectorAll("video")].filter((v) => !v.paused).map((v) => v.currentSrc),
  ]);
  expect(moving).toEqual([]);
  await context.close();
});

test("recordings play only while they are seen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "");
  await page.locator("#k-fin").click();
  await page.evaluate(() => scrollTo(0, 0));
  const paused = () => page.locator("#p-fin video").evaluate((v: HTMLVideoElement) => v.paused);
  await expect.poll(paused).toBe(true);
  await page.locator("#p-fin").scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(false);
  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(true);
  await page.locator("#p-fin").scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(false);
  await page.locator("#k-ans").click(); // another project is shown
  await expect.poll(paused).toBe(true);
});

for (const width of [390, 768, 1440, 1920])
  test(`a playing recording covers its still picture exactly, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "");
    for (const id of ["fin", "lum"]) {
      await arrive(page, id);
      const video = page.locator(`#p-${id} video`);
      await video.scrollIntoViewIfNeeded();
      await expect(video, id).toHaveClass(/on/);
      expect(await video.evaluate((v: HTMLVideoElement) => v.paused), id).toBe(false);
      const off = await video.evaluate((v) => {
        const a = v.getBoundingClientRect();
        const b = v.parentElement!.querySelector("img")!.getBoundingClientRect();
        return Math.max(...(["left", "top", "width", "height"] as const).map((k) => Math.abs(a[k] - b[k])));
      });
      expect(off, `${id}: px between the recording's box and the picture's`).toBeLessThanOrEqual(1);
    }
  });

test("reads in full without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto("/");
  for (const text of ["Grader auditor", "Bank-SMS test", "finresearch", "Coding-agent tester", "RBI rule finder", "Lumen AI Notes", "Answer-marking study", "How I test AI systems", "Medi-Caps University", "datasketch"])
    await expect(page.getByText(text).locator("visible=true").first(), text).toBeVisible();
  await expect(page.locator(".card:visible")).toHaveCount(7);
  expect((await resultsNow(page)).dots).toEqual([[410, 48], [410, 118.6], [600, 18], [600, 160]]);
  expect((await resultsNow(page)).drawn).toEqual([0, 0, 0, 0]);
  await expect(page.locator("#skills .skill")).toHaveCount(89);
  await expect(page.locator("#skills .pr:visible")).toHaveCount(31);
  await expect(page.getByText("Fetching, parsing and the rule graph").first()).toBeVisible();
  await expect(page.locator("#since li:visible")).toHaveCount(await page.locator("#since li").count());
  await expect(page.locator(".js:visible")).toHaveCount(0);
  await expect(page.locator("header")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await context.close();
});

test("nothing jumps while the page is read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const moved: { by: number; at: number; what: string[] }[] = ((window as any).moved = []);
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as any[])
        if (!e.hadRecentInput)
          moved.push({
            by: e.value,
            at: Math.round(e.startTime),
            what: e.sources.map((x: any) => `${(x.node?.outerHTML ?? x.node?.textContent ?? "gone").slice(0, 80)} from ${Math.round(x.previousRect.y)} to ${Math.round(x.currentRect.y)}`),
          });
    }).observe({ type: "layout-shift", buffered: true });
  });
  await open(page, "");
  await walk(page);
  await page.waitForTimeout(500);
  const moved = await page.evaluate(() => (window as any).moved as { by: number; what: string[] }[]);
  expect(moved.reduce((sum, m) => sum + m.by, 0), JSON.stringify(moved, null, 1)).toBeLessThan(0.05);
});

// On a slow connection the later scripts arrive while their sections are being read.
for (const [width, larger] of [[320, 1], [390, 1], [412, 1], [768, 1], [1440, 1], [390, 1.5]])
  test(`scripts that arrive late move nothing, at ${width}${larger > 1 ? " with larger text" : ""}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    const late: string[] = [];
    await page.route(/\/_astro\/(research|mini)\.[^/]+\.js/, async (r) => {
      late.push(r.request().url());
      await held;
      await r.continue();
    });
    await open(page, "");
    await walk(page);
    await page.locator("#lines").scrollIntoViewIfNeeded();
    await expect.poll(() => late.some((u) => u.includes("/research."))).toBe(true);
    // Places in the layout: on a wide screen the figures also slide in, which moves nothing around them.
    const places = () =>
      page.evaluate(() => {
        const top = (e: HTMLElement | null): number => (e ? e.offsetTop + top(e.offsetParent as HTMLElement | null) : 0);
        return Object.fromEntries([...document.querySelectorAll<HTMLElement>("section[id], .panel .note, footer")].map((e) => [e.id || e.textContent!.slice(0, 40), top(e)]));
      });
    if (larger > 1)
      await page.locator("#research").evaluate((e, by) => {
        const all = [...e.querySelectorAll<HTMLElement>("h2, h3, p, button, b, label")];
        const sizes = all.map((x) => parseFloat(getComputedStyle(x).fontSize));
        all.forEach((x, i) => (x.style.fontSize = `${sizes[i] * by}px`));
      }, larger);
    await expect(page.locator(".wash")).not.toHaveAttribute("data-lit", "1"); // held back, so not run yet
    const before = await places();
    release();
    await expect(page.locator(".wash")).toHaveAttribute("data-lit", "1"); // the chart has now been drawn for the real width
    await page.waitForTimeout(500);
    expect(await places()).toEqual(before);
  });

test("on a very short screen every part still appears", async ({ page }) => {
  // About a phone held sideways at five times the size: 35% of a tall part never fits.
  await page.setViewportSize({ width: 320, height: 90 });
  await open(page, "");
  await expect(page.locator("#skills .sg.wait")).toHaveCount(8);
  const tallest = await page.locator("#skills .sg").evaluateAll((l) => Math.max(...l.map((e) => e.getBoundingClientRect().height)));
  expect(tallest * 0.35, "a group too tall for the usual rule").toBeGreaterThan(90);
  await page.evaluate(async () => {
    const to = document.querySelector("#open")!.getBoundingClientRect().top + scrollY;
    for (let y = document.querySelector("#skills")!.getBoundingClientRect().top + scrollY - innerHeight; y < to; y += 40) {
      scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
  });
  await expect(page.locator("#skills .sg.wait")).toHaveCount(0);
  await expect(page.locator("#exp .role:not(.in)")).toHaveCount(0);
});

test("an unknown address gets the 404 page", async ({ page }) => {
  const r = await page.goto("/404.html");
  expect(r?.ok()).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page does not exist");
  await page.getByRole("link", { name: "Go to the portfolio" }).click();
  await expect(page).toHaveURL("/");
});
