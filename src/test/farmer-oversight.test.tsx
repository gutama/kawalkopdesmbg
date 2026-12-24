import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FarmerPortal } from '@/components/farmer-portal';
import { OversightPortal } from '@/components/oversight-portal';
import type { AppDatabase } from '@/db/client';
import { seedDatabase } from '@/db/seed';
import { todayInJakarta } from '@/lib/dates';
import { answerPurchase, getFarmerWorkspace, offerSupply } from '@/lib/farmer';
import { getOversightReport, type OversightReport } from '@/lib/oversight';
import {
  getCooperativeProcurementWorkspace,
  recordFarmerProcurement,
} from '@/lib/procurement-service';
import { createTestDatabase } from './helpers/db';

const FARMER = { role: 'FARMER', farmerId: 1 } as const;

describe('Farmer and oversight portals', () => {
  let db: AppDatabase;
  beforeEach(() => {
    db = createTestDatabase();
    seedDatabase(db);
  });
  afterEach(() => {
    db.$client.close();
  });

  it('shows a farmer only their own receipts', () => {
    const { purchases, cooperativeName } = getFarmerWorkspace(db, 1);
    expect(purchases.map((purchase) => purchase.itemId)).toEqual([7, 3, 1]);
    expect(cooperativeName).toBe('Koperasi Desa Merah Putih Cibogo');
    expect(() => getFarmerWorkspace(db, 999)).toThrow(/not found/i);
  });

  it('validates supply offers', () => {
    const offer = { ...FARMER, commodityId: 1, quantity: 50, availableDate: todayInJakarta() };
    expect(offerSupply(db, { ...offer, role: 'PUBLIC_OBSERVER' }).success).toBe(false);
    expect(offerSupply(db, { ...offer, quantity: 0 }).success).toBe(false);
    expect(offerSupply(db, { ...offer, availableDate: '2020-01-01' }).success).toBe(false);
    expect(offerSupply(db, { ...offer, commodityId: 99 }).success).toBe(false);
    expect(offerSupply(db, offer).success).toBe(true);
    expect(getFarmerWorkspace(db, 1).offers).toMatchObject([{ quantity: 50, status: 'OPEN' }]);
    expect(getCooperativeProcurementWorkspace(db, 1).openOffers).toHaveLength(1);
    expect(getCooperativeProcurementWorkspace(db, 2).openOffers).toHaveLength(0);
  });

  it('marks an offer as bought only for the farmer who made it', () => {
    offerSupply(db, { ...FARMER, commodityId: 1, quantity: 50, availableDate: todayInJakarta() });
    const [{ id: offerId }] = getCooperativeProcurementWorkspace(db, 1).openOffers;
    const purchase = {
      role: 'KOPERASI_ADMIN',
      cooperativeId: 1,
      farmerId: 1,
      commodityId: 1,
      quantity: 50,
      unitPrice: 13500,
      offerId,
    } as const;
    expect(recordFarmerProcurement(db, { ...purchase, farmerId: 2 }).success).toBe(false);
    expect(recordFarmerProcurement(db, purchase).success).toBe(true);
    expect(getFarmerWorkspace(db, 1).offers[0].status).toBe('ACCEPTED');
    expect(recordFarmerProcurement(db, purchase).success).toBe(false);
  });

  it('accepts one answer per receipt, from its own farmer', () => {
    const answer = { ...FARMER, itemId: 1, status: 'CONFIRMED' } as const;
    expect(answerPurchase(db, { ...answer, role: 'KOPERASI_ADMIN' }).success).toBe(false);
    expect(answerPurchase(db, { ...answer, farmerId: 2 }).success).toBe(false);
    expect(answerPurchase(db, { ...answer, status: 'DISPUTED', note: 'kurang' }).success).toBe(false);
    expect(answerPurchase(db, answer).success).toBe(true);
    expect(answerPurchase(db, answer).success).toBe(false);
  });

  it('lets a farmer send an offer, confirm one receipt and dispute another', async () => {
    const Portal = () => (
      <FarmerPortal
        workspace={getFarmerWorkspace(db, 1)}
        today={todayInJakarta()}
        onOfferSupply={async (request) => offerSupply(db, { ...request, ...FARMER })}
        onAnswerPurchase={async (request) => answerPurchase(db, { ...request, ...FARMER })}
      />
    );
    const { rerender } = render(<Portal />);
    expect(screen.getByText(/3 nota pembelian menunggu/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Jumlah/), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Tawaran' }));
    expect(await screen.findByText(/sudah masuk ke koperasi/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Jumlah/)).toHaveValue(null);

    fireEvent.click(screen.getAllByRole('button', { name: 'Nota Sesuai' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Tidak Sesuai' })[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Keberatan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/minimal 10 karakter/i);
    fireEvent.change(screen.getByLabelText(/Apa yang tidak sesuai/i), {
      target: { value: 'Saya menyetor 200 ikat, bukan 180.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Keberatan' }));
    await screen.findByRole('button', { name: 'Kirim Keberatan' });

    rerender(<Portal />);
    expect(screen.getByText(/1 nota pembelian menunggu/i)).toBeInTheDocument();
    expect(screen.getByText(/menyatakan nota ini sesuai/i)).toBeInTheDocument();
    expect(screen.getByText(/200 ikat, bukan 180/i)).toBeInTheDocument();
    expect(screen.getByText('Menunggu koperasi')).toBeInTheDocument();
  });

  it('reports compliance per cooperative, disputes and an intact log', () => {
    answerPurchase(db, {
      ...FARMER,
      itemId: 1,
      status: 'DISPUTED',
      note: 'Timbangan saya mencatat 260 kg.',
    });
    recordFarmerProcurement(db, {
      role: 'KOPERASI_ADMIN',
      cooperativeId: 1,
      farmerId: 1,
      commodityId: 1,
      quantity: 10,
      unitPrice: 9000,
    });

    const report = getOversightReport(db);
    expect(report.compliance[0]).toMatchObject({
      verifiedDeliveries: 1,
      inTransitDeliveries: 1,
      dispatchedValue: 6_482_000 + 5_580_000,
      acceptedValue: 6_482_000,
      belowBenchmarkLines: 1,
      disputedPurchases: 1,
      unresolvedReports: 1,
    });

    render(<OversightPortal report={report} />);
    expect(screen.getByText('2 catatan transaksi utuh')).toBeInTheDocument();
    expect(screen.getByText(/Timbangan saya mencatat 260 kg/)).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /Koperasi Desa Merah Putih Cibogo/ });
    expect(within(row).getByText('Rp 6.482.000')).toBeInTheDocument();
  });

  it('names the broken entry when the log was changed', () => {
    const report: OversightReport = {
      ...getOversightReport(db),
      chain: { valid: false, eventCount: 4, brokenEventId: 2, reason: 'Isi catatan telah diubah.' },
    };
    render(<OversightPortal report={report} />);
    expect(screen.getByText('Catatan #2 tidak cocok')).toBeInTheDocument();
    expect(screen.getByText('Isi catatan telah diubah.')).toBeInTheDocument();
    expect(screen.getByText('Belum ada keberatan dari petani.')).toBeInTheDocument();
  });
});
