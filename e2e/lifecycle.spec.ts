import { expect, test } from "@playwright/test";
import { PHOTO_FILE, openPortalAs } from "./helpers";

test("one shipment travels from the farmer's offer to the public dashboard", async ({
  browser,
}) => {
  // Every person uses their own device, so each gets their own session.
  const newPage = async () => (await browser.newContext()).newPage();
  const farmer = await newPage();
  const cooperative = await newPage();
  const kitchen = await newPage();
  const auditor = await newPage();
  const citizen = await newPage();

  await citizen.goto("/");
  await expect(citizen.getByTestId("kpi-verified-deliveries")).toContainText("2/3");

  await test.step("the farmer offers produce", async () => {
    await openPortalAs(farmer, "/petani", "Petani Lokal");
    await farmer.getByLabel(/^Jumlah/).fill("125");
    await farmer.getByRole("button", { name: "Kirim Tawaran" }).click();
    await expect(farmer.getByText("Menunggu koperasi")).toBeVisible();
  });

  let token = "";
  await test.step("the cooperative buys it and sends it with a QR pass", async () => {
    await openPortalAs(cooperative, "/koperasi", "Pengurus Koperasi");
    await cooperative.getByRole("button", { name: "Isi ke Formulir" }).click();
    await expect(cooperative.getByLabel(/Jumlah Pasokan/)).toHaveValue("125");
    await cooperative.getByRole("button", { name: "Simpan Catatan Pengadaan" }).click();
    await expect(cooperative.getByText(/berhasil dicatat/)).toBeVisible();

    await cooperative.getByRole("button", { name: "Kirim Stok Ini" }).click();
    const issued = cooperative.getByText(/berhasil diterbitkan dengan token/);
    await expect(issued).toBeVisible();
    token = (await issued.textContent())?.match(/mbg_\w+/)?.[0] ?? "";
    expect(token).not.toBe("");
  });

  await test.step("the kitchen inspects it, reports a shortage and signs", async () => {
    await openPortalAs(kitchen, "/sppg", "Petugas Dapur SPPG");
    await expect(kitchen.getByText(token)).toHaveCount(0);
    await kitchen.getByLabel(/Kode Token QR/).fill(token);
    await kitchen.getByRole("button", { name: "Cari Surat Jalan" }).click();
    await kitchen.getByLabel(/Jumlah Diterima/).fill("120");
    await kitchen.getByRole("checkbox", { name: "Periksa Beras Medium" }).check();
    await kitchen.getByLabel("Foto Fisik Komoditas Diterima").setInputFiles(PHOTO_FILE);
    await expect(kitchen.getByText(/Foto siap diunggah/)).toBeVisible();
    await kitchen.getByRole("checkbox", { name: /Saya menyatakan/ }).check();
    await kitchen.getByRole("button", { name: /Sahkan Bukti Terima/ }).click();
    await expect(kitchen.getByText(/Digital Terverifikasi/)).toBeVisible();
  });

  await test.step("the public sees the receipt, the photo and what really arrived", async () => {
    await citizen.reload();
    await expect(citizen.getByTestId("kpi-verified-deliveries")).toContainText("3/4");
    await expect(citizen.getByText("diterima 120 kg", { exact: true })).toBeVisible();
    expect(await citizen.content()).not.toContain(token);

    await citizen.getByRole("button", { name: /Lihat Bukti Terima/ }).first().click();
    const photo = citizen.getByRole("dialog").getByRole("img", { name: /Foto bukti pengiriman/ });
    await expect(photo).toBeVisible();
    await expect
      .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
  });

  await test.step("the farmer disputes the receipt and the auditor sees it", async () => {
    await farmer.reload();
    await farmer.getByRole("button", { name: "Tidak Sesuai" }).first().click();
    await farmer.getByLabel("Apa yang tidak sesuai?").fill("Pembayaran belum saya terima.");
    await farmer.getByRole("button", { name: "Kirim Keberatan" }).click();
    await expect(farmer.getByText(/tidak sesuai: Pembayaran belum/)).toBeVisible();

    await openPortalAs(auditor, "/pengawas", "Pengawas");
    await expect(auditor.getByText("4 catatan transaksi utuh")).toBeVisible();
    await expect(auditor.getByText("Pembayaran belum saya terima.")).toBeVisible();
  });
});

test("a kitchen can refuse a delivery and must say why", async ({ page }) => {
  await openPortalAs(page, "/sppg", "Petugas Dapur SPPG");
  await page
    .getByLabel(/Kode Token QR/)
    .fill("mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e");
  await page.getByRole("button", { name: "Cari Surat Jalan" }).click();
  await page.getByLabel("Foto Fisik Komoditas Diterima").setInputFiles(PHOTO_FILE);
  await expect(page.getByText(/Foto siap diunggah/)).toBeVisible();
  await page.getByRole("checkbox", { name: /Saya menyatakan/ }).check();

  await page.getByRole("button", { name: "Tolak Seluruh Pengiriman" }).click();
  await expect(page.getByText(/Tuliskan alasan penolakan/)).toBeVisible();
  await page.getByLabel(/Catatan Penerimaan/).fill("Ayam berbau, suhu boks 18 derajat.");
  await page.getByRole("button", { name: "Tolak Seluruh Pengiriman" }).click();
  await expect(page.getByText("Berita Acara Penolakan Pengiriman")).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "Ditolak", exact: true }).click();
  await expect(page.getByText("DITOLAK DAPUR SPPG")).toBeVisible();
});
