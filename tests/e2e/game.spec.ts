import { test, expect } from "@playwright/test";
import { unlink, readFile } from "node:fs/promises";
import path from "node:path";
import type { PublicGame } from "../../src/lib/game";

const rooms: string[] = [];
function trackDrawChimes() {
  const original = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () {
    const target = window as Window & { drawChimes?: number };
    target.drawChimes = (target.drawChimes ?? 0) + 1;
    return original.call(this);
  };
}
test.afterAll(async () => {
  for (const id of rooms) {
    if (/^[A-F0-9]{8}$/.test(id)) await unlink(path.join(process.cwd(), ".data", `${id}.json`)).catch(() => {});
  }
});

for (const width of [320, 390, 768]) {
  test(`game controls and dialogs fit a ${width}px mobile viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    const expectFits = async (selector: string) => {
      const bounds = await page.locator(selector).evaluateAll(elements => elements.map(element => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width, client: element.clientWidth, scroll: element.scrollWidth };
      }));
      expect(bounds.length).toBeGreaterThan(0);
      for (const bound of bounds) {
        expect(bound.left).toBeGreaterThanOrEqual(0);
        expect(bound.right).toBeLessThanOrEqual(width);
        expect(bound.scroll).toBeLessThanOrEqual(bound.client + 1);
      }
    };

    await page.goto("/");
    await expectFits(".topbar, .header-right, .tabs, .tabs button, .number-cell");
    const help = page.getByRole("button", { name: "How to play" });
    expect((await help.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await help.click();
    await expectFits(".modal, .help-steps");
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "Create a game", exact: true }).click();
    await expect(page).toHaveURL(/\/game\/[A-F0-9]{8}$/);
    rooms.push(page.url().split("/").at(-1)!);
    await page.getByRole("button", { name: "Game settings", exact: true }).click();
    await expectFits(".modal, .form-grid, .form-grid input, .form-grid select");
    if (width <= 520) {
      expect((await page.getByRole("combobox", { name: "Calling mode", exact: true }).boundingBox())!.width).toBeGreaterThan(200);
    }
    await page.getByLabel("Game name", { exact: true }).fill("A".repeat(60));
    await page.getByLabel("Maximum number", { exact: true }).fill("999");
    await page.getByLabel("Price per ticket", { exact: true }).fill("1000");
    await page.getByRole("button", { name: "Save game settings" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectFits(".hero-copy, .number-cell");
    await page.getByRole("tab", { name: /Players/ }).click();
    await page.getByLabel("Player name").fill("P".repeat(60));
    await page.getByLabel("Number of tickets").fill("100");
    await page.getByRole("button", { name: "Add player" }).click();
    await expect(page.locator(".player-row")).toHaveCount(1);
    await expectFits(".inline-form, .player-row, .player-row > *");
    await page.getByRole("tab", { name: "Prizes", exact: true }).click();
    await page.getByLabel("Custom position").fill("Lucky".repeat(12));
    await page.getByRole("button", { name: "Add prize" }).click();
    await expect(page.locator(".prize-row")).toHaveCount(7);
    await expectFits(".prize-row, .prize-row > *, .mini-prizes > div");
    await page.getByRole("button", { name: "Invite players", exact: true }).click();
    await expect(page.getByRole("img", { name: /Scan to join/ })).toBeVisible();
    await expectFits(".modal, .qr-container, .copy-field");
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "New round", exact: true }).click();
    await expectFits(".modal, .modal-actions, .modal-actions .button");
    await page.getByRole("button", { name: "Keep playing", exact: true }).click();
    await page.getByRole("tab", { name: "Number board", exact: true }).click();
    await page.getByRole("button", { name: "Start the game", exact: true }).click();
    await page.getByRole("button", { name: "Draw next number", exact: true }).click();
    await expect(page.locator(".draw-notice")).toBeVisible();
    await expectFits(".draw-notice, .draw-notice > *");
    await page.getByRole("button", { name: "Dismiss number pop-up", exact: true }).click();
    await page.getByRole("tab", { name: "Prizes", exact: true }).click();
    await page.locator(".prize-row").first().getByRole("button", { name: "Award", exact: true }).click();
    await page.getByRole("checkbox", { name: "P".repeat(60), exact: true }).check();
    await expectFits(".modal, .winner-list, .winner-list label");
  });
}

test("host and player stay in sync through configuration, calling, awards and new rounds", async ({ page, browser }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(trackDrawChimes);
  await page.goto("/");
  await page.getByRole("button", { name: "Create a game", exact: true }).click();
  await expect(page).toHaveURL(/\/game\/[A-F0-9]{8}$/);
  const id = page.url().split("/").at(-1)!;
  rooms.push(id);
  await expect(page.getByRole("button", { name: "Start the game", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Game settings" }).click();
  await page.getByLabel("Game name", { exact: true }).fill("Friday friends");
  await page.getByLabel("Maximum number", { exact: true }).fill("12");
  await page.getByLabel("Price per ticket", { exact: true }).fill("100");
  await page.getByRole("button", { name: "Save game settings" }).click();
  await expect(page.getByRole("heading", { name: /Friday friends/ })).toBeVisible();
  await page.getByRole("tab", { name: /Players/ }).click();
  await page.getByLabel("Player name").fill("Priya");
  await page.getByLabel("Number of tickets").fill("2");
  await page.getByRole("button", { name: "Add player" }).click();
  await expect(page.locator(".player-row")).toHaveCount(1);
  await expect(page.locator(".pool-amount")).toContainText("200");
  await page.getByRole("tab", { name: "Prizes", exact: true }).click();
  await page.getByLabel("Custom position").fill("Lucky seven");
  await page.getByLabel("Weight", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Add prize" }).click();
  await expect(page.locator(".prize-row")).toHaveCount(7);
  await page.getByRole("button", { name: "Remove Lucky seven", exact: true }).click();
  await expect(page.locator(".prize-row")).toHaveCount(6);

  const playerContext = await browser.newContext({ baseURL: "http://localhost:3218" });
  await playerContext.addInitScript(trackDrawChimes);
  const player = await playerContext.newPage();
  await player.goto(`/game/${id}`);
  await expect(player.getByText("Waiting for your host", { exact: true })).toBeVisible();
  await player.getByRole("button", { name: "Enable draw sounds", exact: true }).click();
  await expect(player.getByRole("button", { name: "Mute draw sounds", exact: true })).toBeVisible();
  await expect(player.getByRole("button", { name: "Start the game", exact: true })).toHaveCount(0);
  const denied = await player.request.post(`/api/games/${id}`, { data: { type: "draw", version: 3 } });
  expect(denied.status()).toBe(403);
  const publicState = await player.request.get(`/api/games/${id}`);
  expect(await publicState.json()).not.toHaveProperty("managerToken");

  await page.getByRole("tab", { name: "Number board" }).click();
  await page.getByRole("button", { name: "Start the game", exact: true }).click();
  await page.getByRole("button", { name: "Draw next number", exact: true }).click();
  await expect(page.locator(".number-cell.latest")).toHaveCount(1);
  const number = await page.locator(".number-cell.latest").innerText();
  await expect(player.locator(".number-cell.latest")).toHaveText(number);
  await expect(page.locator(".draw-notice .notice-number")).toHaveText(number);
  await expect(player.locator(".draw-notice .notice-number")).toHaveText(number);
  await expect.poll(() => page.evaluate(() => (window as Window & { drawChimes?: number }).drawChimes ?? 0)).toBe(2);
  await expect.poll(() => player.evaluate(() => (window as Window & { drawChimes?: number }).drawChimes ?? 0)).toBe(2);
  await page.reload();
  await expect(page.locator(".number-cell.latest")).toHaveText(number);
  await expect(page.locator(".draw-notice")).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { drawChimes?: number }).drawChimes ?? 0)).toBe(0);
  const saved = JSON.parse(await readFile(path.join(process.cwd(), ".data", `${id}.json`), "utf8"));
  expect(saved.draws).toHaveLength(1);
  await page.getByRole("button", { name: "Pause game", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resume game", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Resume game", exact: true }).click();
  await page.getByRole("button", { name: "Mute draw sounds", exact: true }).click();
  await expect(page.getByRole("button", { name: "Enable draw sounds", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Draw next number", exact: true }).click();
  await expect(page.locator(".draw-notice")).toBeVisible();
  await expect(page.locator(".draw-notice .notice-number")).not.toHaveText(number);
  await expect.poll(() => player.evaluate(() => (window as Window & { drawChimes?: number }).drawChimes ?? 0)).toBe(4);
  expect(await page.evaluate(() => (window as Window & { drawChimes?: number }).drawChimes ?? 0)).toBe(0);
  await page.getByRole("button", { name: "Dismiss number pop-up", exact: true }).click();
  await expect(page.locator(".draw-notice")).toHaveCount(0);
  await expect(player.locator(".draw-notice")).toHaveCount(0, { timeout: 5000 });
  expect(await player.evaluate(() => (window as Window & { drawChimes?: number }).drawChimes ?? 0)).toBe(4);

  await page.getByRole("tab", { name: "Prizes", exact: true }).click();
  await page.locator(".prize-row").first().getByRole("button", { name: "Award", exact: true }).click();
  await page.getByRole("checkbox", { name: "Priya", exact: true }).check();
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
  await page.getByRole("button", { name: "Save verified result", exact: true }).click();
  await expect(page.locator(".prize-row").first()).toContainText("Priya");
  await page.getByRole("button", { name: "Invite players", exact: true }).click();
  await expect(page.getByRole("img", { name: /Scan to join/ })).toBeVisible();
  await expect(page.getByLabel("Player join link")).toHaveValue(`http://localhost:3218/game/${id}`);
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "New round", exact: true }).click();
  await page.getByRole("button", { name: "Start new round", exact: true }).click();
  await page.getByRole("tab", { name: "Number board" }).click();
  await expect(page.locator(".number-cell.drawn")).toHaveCount(0);
  await expect(player.getByText("Waiting for your host", { exact: true })).toBeVisible();
  await expect(player.locator(".number-cell.drawn")).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("button", { name: "Start the game", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  await playerContext.close();
});

test("player registration is locked in started rounds and reopens after reset", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a game", exact: true }).click();
  await expect(page).toHaveURL(/\/game\/[A-F0-9]{8}$/);
  const id = page.url().split("/").at(-1)!;
  rooms.push(id);
  await page.getByRole("button", { name: "Game settings", exact: true }).click();
  await page.getByLabel("Maximum number", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Save game settings" }).click();
  await page.getByRole("tab", { name: /Players/ }).click();
  await page.getByLabel("Player name").fill("Priya");
  await page.getByRole("button", { name: "Add player", exact: true }).click();
  await expect(page.locator(".player-row")).toHaveCount(1);
  const token = await page.evaluate(id => localStorage.getItem(`tambola-manager:${id}`)!, id);
  const expectClosed = async () => {
    await page.getByRole("tab", { name: /Players/ }).click();
    await expect(page.getByRole("button", { name: "Add player", exact: true })).toHaveCount(0);
    await expect(page.getByText("Player registration is closed for this round.", { exact: false })).toBeVisible();
    const state = await (await page.request.get(`/api/games/${id}`)).json();
    const denied = await page.request.post(`/api/games/${id}`, {
      headers: { "x-manager-token": token },
      data: { type: "player-add", name: "Late arrival", tickets: 1, version: state.version },
    });
    expect(denied.status()).toBe(400);
    expect(await denied.json()).toMatchObject({ error: expect.stringContaining("Player registration is closed") });
    const unchanged = await (await page.request.get(`/api/games/${id}`)).json();
    expect(unchanged.players).toEqual(state.players);
    await page.getByRole("tab", { name: "Number board", exact: true }).click();
  };
  await page.getByRole("tab", { name: "Number board", exact: true }).click();
  await page.getByRole("button", { name: "Start the game", exact: true }).click();
  await expect(page.getByRole("button", { name: "Draw next number", exact: true })).toBeVisible();
  await expectClosed();
  await page.getByRole("button", { name: "Pause game", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resume game", exact: true })).toBeVisible();
  await expectClosed();
  await page.getByRole("button", { name: "Resume game", exact: true }).click();
  await page.getByRole("button", { name: "Draw next number", exact: true }).click();
  await expect(page.getByRole("button", { name: "Every number called!", exact: true })).toBeVisible();
  await expectClosed();
  await page.getByRole("button", { name: "New round", exact: true }).click();
  await page.getByRole("button", { name: "Start new round", exact: true }).click();
  await page.getByRole("tab", { name: /Players/ }).click();
  await page.getByLabel("Player name").fill("Alex");
  await page.getByRole("button", { name: "Add player", exact: true }).click();
  await expect(page.locator(".player-row")).toHaveCount(2);
});

test("automatic calling runs once per interval, pauses and finishes without repeats", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a game", exact: true }).click();
  await expect(page).toHaveURL(/\/game\/[A-F0-9]{8}$/);
  rooms.push(page.url().split("/").at(-1)!);
  await page.getByRole("button", { name: "Game settings" }).click();
  await page.getByLabel("Maximum number", { exact: true }).fill("3");
  await page.getByRole("combobox", { name: "Calling mode", exact: true }).selectOption("auto");
  await page.getByLabel("Interval (seconds)").fill("2");
  await page.getByRole("button", { name: "Save game settings" }).click();
  await page.getByRole("button", { name: "Start the game", exact: true }).click();
  await expect(page.locator(".number-cell.drawn")).toHaveCount(1, { timeout: 5000 });
  await page.getByRole("button", { name: "Pause calling", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resume game", exact: true })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.locator(".number-cell.drawn")).toHaveCount(1);
  await page.getByRole("button", { name: "Resume game", exact: true }).click();
  await expect(page.getByRole("button", { name: "Every number called!", exact: true })).toBeVisible({ timeout: 8000 });
  await expect(page.locator(".number-cell.drawn")).toHaveCount(3);
  const state = await page.request.get(`/api/games/${rooms.at(-1)}`);
  const game = await state.json() as PublicGame;
  expect(new Set(game.draws).size).toBe(3);
});

test("simultaneous manager requests cannot overwrite or duplicate a draw", async ({ request }) => {
  const create = await request.post("/api/games");
  const { game, managerToken } = await create.json();
  rooms.push(game.id);
  const headers = { "x-manager-token": managerToken };
  const started = await request.post(`/api/games/${game.id}`, { headers, data: { type: "start", version: 0 } });
  expect(started.status()).toBe(200);
  const [a, b] = await Promise.all([
    request.post(`/api/games/${game.id}`, { headers, data: { type: "draw", version: 1 } }),
    request.post(`/api/games/${game.id}`, { headers, data: { type: "draw", version: 1 } }),
  ]);
  expect([a.status(), b.status()].sort()).toEqual([200, 409]);
  const latest = await request.get(`/api/games/${game.id}`);
  expect((await latest.json()).draws).toHaveLength(1);
});
