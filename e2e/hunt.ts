import type { Page } from "@playwright/test";

/** The page first decides where to go, and then loads the hunt. Only after that is there a hunt. */
export const isHunting = (page: Page) =>
  page.waitForFunction(() => "hunt" in window, undefined, { timeout: 60_000 });

export async function openHunt(page: Page, address: string, from?: { referer: string }) {
  await page.goto(address, from);
  await isHunting(page);
}
