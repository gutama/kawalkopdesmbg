import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from './helpers/db';
import { seedDatabase } from '@/db/seed';
import type { AppDatabase } from '@/db/client';
import {
  completeDeliveryVerification,
  listKitchenDeliveries,
  lookupDeliveryByQrToken,
} from '@/lib/receiving';
import { SppgReceivingWorkspace } from '@/components/sppg-receiving-workspace';
import { SessionProvider } from '@/components/session-provider';

describe('SPPG Mobile Receiving, QR Scanner & Item Inspection UI', () => {
  let db: AppDatabase;

  beforeEach(() => {
    db = createTestDatabase();
    seedDatabase(db);
  });

  it('supports manual QR token lookup, camera fallback, and item inspection checklist', async () => {
    const initialDeliveries = await listKitchenDeliveries(db, 1);

    render(
      <SessionProvider initialRole="SPPG_STAFF">
        <SppgReceivingWorkspace
          initialDeliveries={initialDeliveries}
          onLookupToken={async (raw) => lookupDeliveryByQrToken(db, raw)}
        />
      </SessionProvider>,
    );

    // Toggle camera scanner in test environment and verify graceful fallback message
    fireEvent.click(screen.getByRole('button', { name: /Buka Kamera Pemindai QR/i }));
    await waitFor(() => {
      expect(screen.getByText(/Gunakan kolom input token manual/i)).toBeInTheDocument();
    });

    // Enter the dispatched Subang QR token manually and load delivery
    const tokenInput = screen.getByLabelText(/Kode Token QR Surat Jalan/i);
    fireEvent.change(tokenInput, {
      target: { value: 'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Cari Surat Jalan/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Cari Surat Jalan/i }),
      ).not.toBeDisabled();
    });

    // Verify both line items (Beras Medium 200 kg & Daging Ayam Ras 80 kg) appear
    expect(screen.getByText('Beras Medium')).toBeInTheDocument();
    expect(screen.getByText('Daging Ayam Ras')).toBeInTheDocument();

    // Adjust received quantity for Daging Ayam Ras to 78 kg to trigger a shortage badge
    const receivedInputs = screen.getAllByLabelText(/Jumlah Diterima/i);
    fireEvent.change(receivedInputs[1], { target: { value: '78' } });

    expect(screen.getByText(/Selisih Kurang \(-2 kg\)/i)).toBeInTheDocument();

    // Check both inspection checkboxes
    const checkboxes = screen.getAllByRole('checkbox');
    for (const checkbox of checkboxes) {
      if (!(checkbox as HTMLInputElement).checked) {
        fireEvent.click(checkbox);
      }
    }

    expect(
      screen.getByText(/2 dari 2 komoditas telah diperiksa/i),
    ).toBeInTheDocument();

    // Test lookup failure alert with an unknown token
    fireEvent.change(tokenInput, {
      target: { value: 'mbg_token_salah_999' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Cari Surat Jalan/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/tidak ditemukan/i);
    });

    // Finished deliveries open straight from the queue
    fireEvent.click(screen.getByRole('button', { name: /Terverifikasi/i }));
    expect(screen.getByText('Sayur Bayam Segar')).toBeInTheDocument();
  });

  async function openDispatchedDelivery() {
    render(
      <SessionProvider initialRole="SPPG_STAFF">
        <SppgReceivingWorkspace
          initialDeliveries={await listKitchenDeliveries(db, 1)}
          onLookupToken={async (raw) => lookupDeliveryByQrToken(db, raw)}
          onVerifyDelivery={async (req) => completeDeliveryVerification(db, req)}
        />
      </SessionProvider>,
    );
    fireEvent.change(screen.getByLabelText(/Kode Token QR Surat Jalan/i), {
      target: { value: 'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Cari Surat Jalan/i }));
    await screen.findByLabelText(/Foto Fisik Komoditas Diterima/i);
  }

  async function attachPhotoAndSign() {
    fireEvent.change(screen.getByLabelText(/Foto Fisik Komoditas Diterima/i), {
      target: { files: [new File(['foto'], 'beras.jpg', { type: 'image/jpeg' })] },
    });
    await screen.findByText(/Foto siap diunggah/i);
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Saya menyatakan komoditas telah diperiksa/i }),
    );
  }

  it('does not start an inspection from the queue without the QR token', async () => {
    render(
      <SessionProvider initialRole="SPPG_STAFF">
        <SppgReceivingWorkspace initialDeliveries={await listKitchenDeliveries(db, 1)} />
      </SessionProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Dalam Pengiriman/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/pindai QR atau masukkan token/i);
    expect(screen.queryByText(/Checklist Pemeriksaan/i)).not.toBeInTheDocument();
  });

  it('signs the receipt with a real photo and shows the permanent record', async () => {
    await openDispatchedDelivery();
    for (const checkbox of screen.getAllByRole('checkbox', { name: /^Periksa /i })) {
      fireEvent.click(checkbox);
    }
    fireEvent.change(screen.getByLabelText(/Catatan Penerimaan & Kualitas Pangan/i), {
      target: { value: 'Seluruh bahan pangan tiba segar.' },
    });
    await attachPhotoAndSign();
    fireEvent.click(screen.getByRole('button', { name: /Sahkan Bukti Terima/i }));

    expect(
      await screen.findByText(/Berita Acara Serah Terima Digital Terverifikasi/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Seluruh bahan pangan tiba segar/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Foto bukti pengiriman/i })).toHaveAttribute(
      'src',
      expect.stringMatching(/^\/uploads\/pod\//),
    );
  });

  it('asks for a reason before a delivery can be rejected', async () => {
    await openDispatchedDelivery();
    await attachPhotoAndSign();
    fireEvent.click(screen.getByRole('button', { name: /Tolak Seluruh Pengiriman/i }));
    expect(await screen.findByText(/Tuliskan alasan penolakan/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Catatan Penerimaan & Kualitas Pangan/i), {
      target: { value: 'Ayam berbau dan suhu boks terlalu tinggi.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Tolak Seluruh Pengiriman/i }));
    expect(await screen.findByText(/Berita Acara Penolakan Pengiriman/i)).toBeInTheDocument();
  });

  it('keeps the inspection when the connection drops and the page is reopened', async () => {
    const deliveries = await listKitchenDeliveries(db, 1);
    const lookup = async (raw: string) => lookupDeliveryByQrToken(db, raw);
    const open = async () => {
      const view = render(
        <SessionProvider initialRole="SPPG_STAFF">
          <SppgReceivingWorkspace
            initialDeliveries={deliveries}
            onLookupToken={lookup}
            onVerifyDelivery={async () => {
              throw new Error('offline');
            }}
          />
        </SessionProvider>,
      );
      fireEvent.change(screen.getByLabelText(/Kode Token QR Surat Jalan/i), {
        target: { value: 'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Cari Surat Jalan/i }));
      await screen.findByLabelText(/Foto Fisik Komoditas Diterima/i);
      return view;
    };

    const view = await open();
    fireEvent.change(screen.getAllByLabelText(/Jumlah Diterima/i)[1], { target: { value: '78' } });
    await attachPhotoAndSign();
    fireEvent.click(screen.getByRole('button', { name: /Sahkan Bukti Terima/i }));
    expect(await screen.findByText(/Sinyal terputus/i)).toBeInTheDocument();

    view.unmount();
    await open();
    expect(screen.getAllByLabelText(/Jumlah Diterima/i)[1]).toHaveValue(78);
  });
});
