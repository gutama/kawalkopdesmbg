import type { Page } from "@playwright/test";
import { TEST_PHOTO } from "../src/test/helpers/photo";

/** Photo file as a phone camera would hand it to the page. */
export const PHOTO_FILE = {
  name: "bukti.jpg",
  mimeType: "image/jpeg",
  buffer: Buffer.from(TEST_PHOTO.split(",")[1], "base64"),
};

/** Opens a portal and takes on the role it asks for. */
export async function openPortalAs(page: Page, path: string, roleLabel: string): Promise<void> {
  await page.goto(path);
  await page
    .getByRole("main")
    .getByRole("button", { name: `Beralih ke Peran ${roleLabel}` })
    .click();
  await page.getByRole("main").getByRole("heading", { level: 1 }).waitFor();
}
