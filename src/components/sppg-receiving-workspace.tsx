'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChefHat,
  ClipboardCheck,
  FileCheck2,
  Lock,
  QrCode,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { EvidencePhoto } from '@/components/evidence-photo';
import { useSession } from '@/components/session-provider';
import type { DeliveryPassView } from '@/lib/dispatch';
import { formatRupiah } from '@/lib/procurement';
import { compressPhoto, dataUrlSizeKb } from '@/lib/photo-compress';
import type {
  CompleteDeliveryVerificationRequest,
  CompleteDeliveryVerificationResult,
  DeliveryLookupResult,
} from '@/lib/receiving';
import { evaluateItemInspection, type ItemInspectionInput } from '@/lib/receiving-checklist';
import { CONNECTION_LOST_MESSAGE, useDraft } from '@/lib/use-draft';
import { cn } from '@/lib/utils';

/** Props for the SppgReceivingWorkspace component. */
export interface SppgReceivingWorkspaceProps {
  readonly initialDeliveries: readonly DeliveryPassView[];
  readonly onLookupToken?: (rawInput: string) => Promise<DeliveryLookupResult>;
  readonly onVerifyDelivery?: (
    request: CompleteDeliveryVerificationRequest,
  ) => Promise<CompleteDeliveryVerificationResult>;
}

interface ItemInspectionState {
  readonly checked: boolean;
  readonly receivedQuantity: string;
}

/** Everything typed during an inspection. The photo is too large to keep as a draft. */
interface InspectionDraft {
  readonly items: Readonly<Record<number, ItemInspectionState>>;
  readonly receiverName: string | null;
  readonly signOffNote: string;
}

const EMPTY_INSPECTION: InspectionDraft = { items: {}, receiverName: null, signOffNote: '' };

const STATUS_LABEL: Record<DeliveryPassView['status'], string> = {
  DRAFT: 'Disiapkan',
  DISPATCHED: 'Dalam Pengiriman',
  VERIFIED: 'Terverifikasi',
  REJECTED: 'Ditolak',
};

/**
 * Mobile-first SPPG Central Kitchen receiving screen featuring an in-browser
 * camera QR code scanner, manual token fallback, interactive item inspection
 * checklist, client-side compressed Proof-of-Delivery photo capture, receiver
 * digital sign-off, and immutable delivery confirmation receipt.
 */
export function SppgReceivingWorkspace({
  initialDeliveries,
  onLookupToken,
  onVerifyDelivery,
}: SppgReceivingWorkspaceProps) {
  const { role, persona } = useSession();

  const [deliveries, setDeliveries] = useState<readonly DeliveryPassView[]>(
    initialDeliveries,
  );
  const [activeDelivery, setActiveDelivery] = useState<DeliveryPassView | null>(null);
  const [tokenInput, setTokenInput] = useState<string>('');
  const [queueHint, setQueueHint] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  const [draft, updateDraft, clearDraft] = useDraft<InspectionDraft>(
    `inspection:${activeDelivery?.id ?? 'none'}`,
    EMPTY_INSPECTION,
  );
  const receiverName = draft.receiverName ?? `${persona.name} (${persona.organization})`;

  const [photoData, setPhotoData] = useState<string>('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [digitalSignatureConfirmed, setDigitalSignatureConfirmed] =
    useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    readonly type: 'success' | 'error';
    readonly message: string;
  } | null>(null);

  const tokenInputRef = useRef<HTMLInputElement | null>(null);
  const scannerRegionId = 'sppg-qr-reader-region';
  const scannerRef = useRef<{ stop?: () => Promise<void> } | null>(null);

  const getItemState = (item: DeliveryPassView['items'][number]): ItemInspectionState => {
    if (activeDelivery?.status !== 'DISPATCHED') {
      return { checked: true, receivedQuantity: String(item.receivedQuantity ?? item.quantity) };
    }
    return draft.items[item.id] ?? { checked: false, receivedQuantity: String(item.quantity) };
  };

  const openDelivery = (delivery: DeliveryPassView | null) => {
    setActiveDelivery(delivery);
    setQueueHint(null);
    setLookupError(null);
    setVerifyFeedback(null);
    setPhotoData('');
    setPhotoError(null);
    setDigitalSignatureConfirmed(false);
  };

  const lookupToken = async (rawToken: string) => {
    if (!onLookupToken) {
      return;
    }
    setLookupError(null);
    setIsSearching(true);
    try {
      const response = await onLookupToken(rawToken);
      if (response.success) {
        openDelivery(response.delivery);
        setTokenInput(response.delivery.qrToken);
      } else {
        setLookupError(response.error);
      }
    } catch {
      setLookupError(CONNECTION_LOST_MESSAGE);
    } finally {
      setIsSearching(false);
    }
  };
  // The scanner keeps its first callback, so give it a ref to the latest one.
  const lookupTokenRef = useRef(lookupToken);
  useEffect(() => {
    lookupTokenRef.current = lookupToken;
  });

  useEffect(() => {
    if (!cameraOpen) {
      return;
    }

    let cancelled = false;
    async function startScanner() {
      try {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== 'function'
        ) {
          setCameraNotice(
            'Kamera perangkat tidak terdeteksi di peramban ini. Gunakan kolom input token manual di bawah.',
          );
          return;
        }

        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;
        const scanner = new Html5Qrcode(scannerRegionId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            setTokenInput(decodedText);
            setCameraOpen(false);
            void lookupTokenRef.current(decodedText);
          },
          () => {
            // Ignore frame scan misses
          },
        );
      } catch {
        if (!cancelled) {
          setCameraNotice(
            'Izin kamera belum tersedia. Gunakan kolom input token manual di bawah untuk memuat Surat Jalan.',
          );
        }
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      if (scannerRef.current?.stop) {
        void scannerRef.current.stop().catch(() => {});
      }
    };
  }, [cameraOpen]);

  const handleManualLookup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void lookupToken(tokenInput);
  };

  const handleSelectDelivery = (delivery: DeliveryPassView) => {
    if (delivery.status !== 'DISPATCHED') {
      openDelivery(delivery);
      setTokenInput('');
      return;
    }
    if (activeDelivery?.id !== delivery.id) {
      openDelivery(null);
      setTokenInput('');
      setQueueHint(
        `Pengiriman #${delivery.id}: pindai QR atau masukkan token dari Surat Jalan yang dibawa pengemudi untuk mulai memeriksa.`,
      );
    }
    tokenInputRef.current?.focus();
  };

  const updateItem = (
    item: DeliveryPassView['items'][number],
    changes: Partial<ItemInspectionState>,
  ) => {
    updateDraft({ items: { ...draft.items, [item.id]: { ...getItemState(item), ...changes } } });
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    try {
      setPhotoData(await compressPhoto(file));
    } catch {
      setPhotoData('');
      setPhotoError('Foto tidak terbaca. Yuk ambil ulang fotonya sekali lagi.');
    }
  };

  const checklistItems: readonly ItemInspectionInput[] = (activeDelivery?.items ?? []).map(
    (item) => {
      const state = getItemState(item);
      return {
        itemId: item.id,
        commodityName: item.commodityName,
        unit: item.unit,
        dispatchedQuantity: item.quantity,
        receivedQuantity:
          state.receivedQuantity.trim() === '' ? Number.NaN : Number(state.receivedQuantity),
        checked: state.checked,
      };
    },
  );

  const submitInspection = async (decision: 'ACCEPT' | 'REJECT') => {
    setVerifyFeedback(null);

    if (!activeDelivery || !onVerifyDelivery) {
      return;
    }

    if (!digitalSignatureConfirmed) {
      setVerifyFeedback({
        type: 'error',
        message:
          'Harap centang pernyataan tanda tangan digital penerimaan sebelum mengesahkan.',
      });
      return;
    }

    setIsVerifying(true);
    try {
      const result = await onVerifyDelivery({
        role,
        kitchenId: activeDelivery.kitchenId,
        deliveryId: activeDelivery.id,
        qrToken: activeDelivery.qrToken,
        decision,
        receiverName,
        signOffNote: draft.signOffNote,
        photoData,
        inspectionItems: checklistItems.map(({ itemId, receivedQuantity, checked }) => ({
          itemId,
          receivedQuantity,
          checked,
        })),
      });

      if (!result.success) {
        setVerifyFeedback({ type: 'error', message: result.error });
        return;
      }

      clearDraft();
      setActiveDelivery(result.delivery);
      setDeliveries((prev) =>
        prev.map((d) => (d.id === result.delivery.id ? result.delivery : d)),
      );
    } catch {
      setVerifyFeedback({ type: 'error', message: CONNECTION_LOST_MESSAGE });
    } finally {
      setIsVerifying(false);
    }
  };

  const checkedCount = checklistItems.filter((item) => item.checked).length;
  const isRejected = activeDelivery?.status === 'REJECTED';

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-950 p-6 text-white shadow-sm sm:p-8">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-700/70 px-3 py-1 text-xs font-semibold text-amber-300 ring-1 ring-inset ring-amber-400/30">
            <ChefHat className="h-4 w-4" aria-hidden="true" />
            Portal Penerimaan &amp; Verifikasi Dua Arah Dapur SPPG
          </span>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Pindai QR Surat Jalan &amp; Periksa Pasokan Pangan Desa
          </h1>
          <p className="max-w-2xl text-sm text-emerald-100">
            Pastikan setiap komoditas yang tiba di Dapur SPPG dipindai kode QR-nya, diperiksa
            timbangan serta kesegarannya, lalu dikonfirmasi secara transparan.
          </p>
        </div>
      </section>

          {/* QR Camera Scanner & Manual Token Fallback Section */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                    <QrCode className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-stone-900">
                      Pemindai QR &amp; Pencarian Surat Jalan
                    </h2>
                    <p className="text-xs text-stone-600">
                      Gunakan kamera ponsel atau masukkan token keamanan Surat Jalan secara
                      manual.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCameraNotice(null);
                    setCameraOpen((prev) => !prev);
                  }}
                  className={cn(
                    'inline-flex min-h-12 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors',
                    cameraOpen
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-emerald-700 text-white hover:bg-emerald-800',
                  )}
                >
                  {cameraOpen ? (
                    <>
                      <CameraOff className="h-4 w-4" aria-hidden="true" />
                      <span>Tutup Kamera QR</span>
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      <span>Buka Kamera Pemindai QR</span>
                    </>
                  )}
                </button>
              </div>

              {cameraOpen ? (
                <div className="mt-4 rounded-2xl border-2 border-dashed border-emerald-500/50 bg-stone-950 p-4 text-center text-white">
                  <div id={scannerRegionId} className="mx-auto max-w-xs overflow-hidden rounded-xl" />
                  {cameraNotice ? (
                    <p className="mt-2 text-xs text-amber-300">{cameraNotice}</p>
                  ) : (
                    <p className="mt-2 text-xs text-emerald-200">
                      Arahkan kamera ke kode QR pada Surat Jalan Digital pengemudi koperasi...
                    </p>
                  )}
                </div>
              ) : null}

              <form onSubmit={handleManualLookup} className="mt-5 space-y-3">
                <label
                  htmlFor="sppg-token-input"
                  className="block text-sm font-semibold text-stone-800"
                >
                  Kode Token QR Surat Jalan (Input Manual / Pemindai)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="sppg-token-input"
                    ref={tokenInputRef}
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Contoh: mbg_coop1_20261224_..."
                    className="block min-h-12 flex-1 rounded-xl border border-stone-300 bg-white px-4 py-2.5 font-mono text-xs text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={isSearching}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-stone-950 shadow-xs transition-colors hover:bg-amber-400 disabled:opacity-60"
                  >
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span>{isSearching ? 'Mencari...' : 'Cari Surat Jalan'}</span>
                  </button>
                </div>

                {queueHint ? (
                  <p role="status" className="text-xs font-semibold text-amber-800">
                    {queueHint}
                  </p>
                ) : null}

                {lookupError ? (
                  <p role="alert" className="text-xs font-semibold text-red-700">
                    {lookupError}
                  </p>
                ) : null}
              </form>
            </div>

            {/* Quick Queue of Incoming Deliveries */}
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
              <div className="flex items-center gap-2">
                <Truck className="h-5 w-5 text-amber-600" aria-hidden="true" />
                <h3 className="text-base font-bold text-stone-900">
                  Antrean Pengiriman Masuk
                </h3>
              </div>
              <p className="mt-1 text-xs text-stone-600">
                Pengiriman dibuka dengan QR pengemudi. Ketuk yang sudah selesai untuk melihat tanda terima.
              </p>

              <div className="mt-4 max-h-96 space-y-2.5 overflow-y-auto">
                {deliveries.length === 0 ? (
                  <p className="text-xs text-stone-500">Belum ada pengiriman masuk.</p>
                ) : null}
                {deliveries.map((delivery) => {
                  const isSelected = activeDelivery?.id === delivery.id;
                  return (
                    <button
                      key={delivery.id}
                      type="button"
                      onClick={() => handleSelectDelivery(delivery)}
                      className={cn(
                        'flex min-h-12 w-full flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-all',
                        isSelected
                          ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600/30'
                          : 'border-stone-200 bg-stone-50/60 hover:bg-stone-100',
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-bold text-stone-900">
                          #{delivery.id} • {delivery.scheduledDate}
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-bold',
                            delivery.status === 'DISPATCHED'
                              ? 'bg-amber-100 text-amber-900'
                              : delivery.status === 'REJECTED'
                                ? 'bg-red-100 text-red-900'
                                : 'bg-emerald-100 text-emerald-900',
                          )}
                        >
                          {STATUS_LABEL[delivery.status]}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-stone-700">
                        {delivery.cooperativeName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {delivery.items.length} komoditas • {formatRupiah(delivery.totalValue)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Item Inspection Checklist & Quantity Verification */}
          {activeDelivery ? (
            <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
              <div className="flex flex-col gap-3 border-b border-stone-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                    <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-stone-900">
                      Checklist Pemeriksaan Fisik &amp; Kuantitas Komoditas
                    </h2>
                    <p className="text-xs text-stone-600">
                      Pengirim:{' '}
                      <span className="font-semibold">{activeDelivery.cooperativeName}</span> •
                      Tujuan:{' '}
                      <span className="font-semibold">{activeDelivery.kitchenName}</span>
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 ring-1 ring-inset ring-emerald-600/20">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>
                    {checkedCount} dari {checklistItems.length} komoditas telah diperiksa
                  </span>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                {activeDelivery.items.map((item) => {
                  const state = getItemState(item);
                  const numericReceived = Number(state.receivedQuantity);
                  const inspectionEval = evaluateItemInspection(
                    item.quantity,
                    Number.isFinite(numericReceived) ? numericReceived : 0,
                  );

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        'grid grid-cols-1 gap-4 rounded-2xl border p-4 transition-colors sm:grid-cols-12 sm:items-center',
                        state.checked
                          ? 'border-emerald-300 bg-emerald-50/40'
                          : 'border-stone-200 bg-stone-50/50',
                      )}
                    >
                      <div className="flex items-start gap-3 sm:col-span-5">
                        <input
                          id={`inspect-check-${item.id}`}
                          type="checkbox"
                          disabled={activeDelivery.status !== 'DISPATCHED'}
                          checked={state.checked}
                          onChange={(e) =>
                            updateItem(item, { checked: e.target.checked })
                          }
                          aria-label={`Periksa ${item.commodityName}`}
                          className="mt-1 h-5 w-5 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        <label
                          htmlFor={`inspect-check-${item.id}`}
                          className="cursor-pointer space-y-0.5"
                        >
                          <p className="text-sm font-bold text-stone-900">
                            {item.commodityName}
                          </p>
                          <p className="text-xs text-stone-600">
                            Petani: {item.farmerName} • Nilai:{' '}
                            {formatRupiah(item.totalValue)}
                          </p>
                          <p className="text-xs font-semibold text-emerald-800">
                            Muatan Surat Jalan: {item.quantity} {item.unit}
                          </p>
                        </label>
                      </div>

                      <div className="sm:col-span-4">
                        <label
                          htmlFor={`inspect-qty-${item.id}`}
                          className="block text-xs font-semibold text-stone-700"
                        >
                          Jumlah Diterima ({item.unit})
                        </label>
                        <input
                          id={`inspect-qty-${item.id}`}
                          type="number"
                          min="0"
                          step="any"
                          disabled={activeDelivery.status !== 'DISPATCHED'}
                          value={state.receivedQuantity}
                          onChange={(e) =>
                            updateItem(item, { receivedQuantity: e.target.value })
                          }
                          className="mt-1 block min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-900 disabled:bg-stone-100"
                        />
                      </div>

                      <div className="flex items-center justify-end sm:col-span-3">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold',
                            inspectionEval.hasDiscrepancy
                              ? 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-500/30'
                              : 'bg-emerald-100 text-emerald-900 ring-1 ring-inset ring-emerald-500/30',
                          )}
                        >
                          {inspectionEval.hasDiscrepancy ? (
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {inspectionEval.status === 'MATCH'
                              ? 'Sesuai Surat Jalan'
                              : `${
                                  inspectionEval.status === 'SHORTAGE'
                                    ? 'Selisih Kurang'
                                    : 'Selisih Lebih'
                                } (${
                                  inspectionEval.deviation > 0
                                    ? `+${inspectionEval.deviation}`
                                    : inspectionEval.deviation
                                } ${item.unit})`}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Proof-of-Delivery Photo Capture & Digital Sign-Off OR Immutable Confirmation Receipt */}
              {activeDelivery.status !== 'DISPATCHED' ? (
                <div
                  role="region"
                  aria-label={isRejected ? 'Berita Acara Penolakan' : 'Berita Acara Serah Terima'}
                  className={cn(
                    'mt-6 rounded-2xl border-2 p-6',
                    isRejected
                      ? 'border-red-600/40 bg-red-50/70'
                      : 'border-emerald-600/40 bg-emerald-50/70',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-950">
                      {isRejected ? (
                        <XCircle className="h-6 w-6 text-red-700" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="h-6 w-6 text-emerald-700" aria-hidden="true" />
                      )}
                      <h3 className="text-lg font-bold">
                        {isRejected
                          ? 'Berita Acara Penolakan Pengiriman'
                          : 'Berita Acara Serah Terima Digital Terverifikasi'}
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-800 px-3 py-1 text-xs font-bold text-white">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      TERCATAT PERMANEN
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl bg-white p-3.5 ring-1 ring-emerald-900/10">
                      <p className="text-xs font-medium text-stone-500">
                        Petugas Penerima SPPG
                      </p>
                      <p className="mt-1 text-sm font-bold text-stone-900">
                        {activeDelivery.receiverName}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white p-3.5 ring-1 ring-emerald-900/10">
                      <p className="text-xs font-medium text-stone-500">
                        Total Nilai Diterima
                      </p>
                      <p className="mt-1 text-base font-bold text-emerald-800">
                        {formatRupiah(activeDelivery.receivedValue ?? 0)}
                      </p>
                    </div>
                  </div>

                  {activeDelivery.signOffNote ? (
                    <div className="mt-4 rounded-xl bg-white p-3.5 text-xs text-stone-700 ring-1 ring-emerald-900/10">
                      <span className="font-bold text-stone-900">
                        Catatan Pemeriksaan &amp; Tanda Terima:
                      </span>{' '}
                      {activeDelivery.signOffNote}
                    </div>
                  ) : null}

                  {activeDelivery.photoPath ? (
                    <div className="mt-4">
                      <EvidencePhoto
                        src={activeDelivery.photoPath}
                        alt={`Foto bukti pengiriman #${activeDelivery.id}`}
                      />
                    </div>
                  ) : null}
                </div>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitInspection('ACCEPT');
                  }}
                  className="mt-6 space-y-5 border-t border-stone-200 pt-6"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                      <FileCheck2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-stone-900">
                        Unggah Foto Bukti Terima (PoD) &amp; Tanda Tangan Digital
                      </h3>
                      <p className="text-xs text-stone-600">
                        Foto otomatis dikompresi agar hemat kuota dan cepat terunggah di
                        jaringan pedesaan.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
                      <label
                        htmlFor="pod-photo-upload"
                        className="block text-xs font-bold uppercase tracking-wider text-stone-700"
                      >
                        Foto Fisik Komoditas Diterima
                      </label>
                      <div>
                        <input
                          id="pod-photo-upload"
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleFileUpload}
                          className="block w-full text-xs text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-100 file:px-3 file:py-2 file:text-xs file:font-bold file:text-emerald-900 hover:file:bg-emerald-200"
                        />
                      </div>
                      {photoError ? (
                        <p role="alert" className="text-xs font-semibold text-red-700">
                          {photoError}
                        </p>
                      ) : null}
                      {photoData ? (
                        <>
                          <EvidencePhoto src={photoData} alt="Pratinjau foto bukti terima" />
                          <p className="text-xs font-semibold text-emerald-800">
                            Foto siap diunggah ({dataUrlSizeKb(photoData)} KB setelah dikompresi)
                          </p>
                        </>
                      ) : null}
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="pod-receiver-name"
                          className="block text-xs font-semibold text-stone-800"
                        >
                          Nama &amp; Jabatan Petugas Penerima
                        </label>
                        <input
                          id="pod-receiver-name"
                          type="text"
                          required
                          value={receiverName}
                          onChange={(e) => updateDraft({ receiverName: e.target.value })}
                          className="mt-1 block min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pod-signoff-note"
                          className="block text-xs font-semibold text-stone-800"
                        >
                          Catatan Penerimaan &amp; Kualitas Pangan
                        </label>
                        <input
                          id="pod-signoff-note"
                          type="text"
                          value={draft.signOffNote}
                          placeholder="Contoh: segar dan sesuai timbangan. Wajib diisi jika ditolak."
                          onChange={(e) => updateDraft({ signOffNote: e.target.value })}
                          className="mt-1 block min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                    <input
                      id="pod-digital-signature"
                      type="checkbox"
                      checked={digitalSignatureConfirmed}
                      onChange={(e) => setDigitalSignatureConfirmed(e.target.checked)}
                      className="mt-0.5 h-5 w-5 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <label
                      htmlFor="pod-digital-signature"
                      className="cursor-pointer text-xs leading-relaxed font-medium text-stone-800"
                    >
                      Saya menyatakan komoditas telah diperiksa secara fisik, foto bukti
                      penerimaan adalah benar, dan tanda terima digital ini mengikat secara
                      transparan.
                    </label>
                  </div>

                  {verifyFeedback ? (
                    <div
                      role="status"
                      className={cn(
                        'flex items-center gap-2 rounded-xl border p-4 text-sm font-medium',
                        verifyFeedback.type === 'success'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-red-300 bg-red-50 text-red-900',
                      )}
                    >
                      {verifyFeedback.type === 'success' ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                      ) : (
                        <AlertCircle className="h-5 w-5 shrink-0 text-red-700" />
                      )}
                      <span>{verifyFeedback.message}</span>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      disabled={isVerifying}
                      onClick={() => void submitInspection('REJECT')}
                      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-6 py-3 text-sm font-bold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60 sm:w-auto"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Tolak Seluruh Pengiriman</span>
                    </button>
                    <button
                      type="submit"
                      disabled={isVerifying}
                      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-800 disabled:opacity-60 sm:w-auto"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isVerifying
                          ? 'Mengesahkan...'
                          : 'Sahkan Bukti Terima (PoD) & Verifikasi Pengiriman'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          ) : null}
    </div>
  );
}
