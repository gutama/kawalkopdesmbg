import { expect, test } from "@playwright/test";
import { PHOTO_FILE, openPortalAs } from "./helpers";

const PORTALS = [
  { path: "/koperasi", role: "Pengurus Koperasi" },
  { path: "/sppg", role: "Petugas Dapur SPPG" },
  { path: "/petani", role: "Petani Lokal" },
  { path: "/pengawas", role: "Pengawas" },
];

test("every page fits a phone screen without sideways scrolling or errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    // Demo deliveries point at photos that do not exist, which the page explains.
    if (message.type() === "error" && !message.location().url.includes("/uploads/")) {
      errors.push(message.text());
    }
  });
  const expectToFit = async () => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, page.url()).toBeLessThanOrEqual(0);
  };

  for (const path of ["/", "/laporan"]) {
    await page.goto(path);
    await expectToFit();
  }
  for (const { path, role } of PORTALS) {
    await openPortalAs(page, path, role);
    await expectToFit();
  }
  expect(errors).toEqual([]);
});

test("a citizen's report survives a lost connection and hides their phone number", async ({
  page,
  context,
}) => {
  await page.goto("/laporan?deliveryId=1");
  await page.getByLabel(/Judul Ringkas Kendala/).fill("Beras tercampur kerikil kecil");
  await page
    .getByLabel(/Kronologi & Detail Lapangan/)
    .fill("Ditemukan kerikil di dua karung beras pagi ini.");
  await page.getByLabel(/Nomor WhatsApp/).fill("081234567890");
  await page.getByLabel(/Foto/).setInputFiles(PHOTO_FILE);
  await expect(page.getByText(/Foto siap dilampirkan/)).toBeVisible();

  await context.setOffline(true);
  await page.getByRole("button", { name: /Kirim Laporan Aman/ }).click();
  await expect(page.getByText(/Sinyal terputus/)).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: /Kirim Laporan Aman/ }).click();
  await expect(page.getByText(/Laporan warga berhasil dikirim/)).toBeVisible();

  await page.goto("/laporan");
  const card = page.getByTestId("wb-report-card").filter({ hasText: "kerikil" });
  await expect(card.getByRole("img", { name: /Foto bukti laporan/ })).toBeVisible();
  expect(await page.content()).not.toContain("081234567890");
});
