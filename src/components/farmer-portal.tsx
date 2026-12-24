'use client';

import React, { useState } from 'react';
import { CheckCircle2, MessageSquareWarning, Scale, Sprout } from 'lucide-react';
import type {
  AnswerPurchaseRequest,
  FarmerActionResult,
  FarmerPurchase,
  FarmerWorkspace,
  OfferSupplyRequest,
} from '@/lib/farmer';
import type { DeliveryStatus, SupplyOfferStatus } from '@/db/schema';
import { formatRupiah } from '@/lib/procurement';
import { CONNECTION_LOST_MESSAGE, useDraft } from '@/lib/use-draft';
import { cn } from '@/lib/utils';

/** Props for the FarmerPortal component. */
export interface FarmerPortalProps {
  readonly workspace: FarmerWorkspace;
  /** Today's date in Asia/Jakarta (YYYY-MM-DD). */
  readonly today: string;
  readonly onOfferSupply: (
    request: Omit<OfferSupplyRequest, 'role' | 'farmerId'>,
  ) => Promise<FarmerActionResult>;
  readonly onAnswerPurchase: (
    request: Omit<AnswerPurchaseRequest, 'role' | 'farmerId'>,
  ) => Promise<FarmerActionResult>;
}

const DELIVERY_LABELS: Record<DeliveryStatus, string> = {
  DRAFT: 'disiapkan koperasi',
  DISPATCHED: 'dalam perjalanan ke dapur',
  VERIFIED: 'diterima dapur MBG',
  REJECTED: 'ditolak dapur MBG',
};

const OFFER_LABELS: Record<SupplyOfferStatus, string> = {
  OPEN: 'Menunggu koperasi',
  ACCEPTED: 'Dibeli koperasi',
};

const EMPTY_NOTE = { note: '' };

const FIELD_CLASS =
  'mt-1.5 block min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

/** One purchase receipt with the farmer's one-time answer. */
function PurchaseReceipt({
  purchase,
  onAnswer,
}: {
  readonly purchase: FarmerPurchase;
  readonly onAnswer: FarmerPortalProps['onAnswerPurchase'];
}) {
  const [isDisputing, setIsDisputing] = useState<boolean>(false);
  const [{ note }, updateNote, clearNote] = useDraft(`dispute:${purchase.itemId}`, EMPTY_NOTE);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const answer = async (status: 'CONFIRMED' | 'DISPUTED') => {
    setError(null);
    setIsSaving(true);
    try {
      const result = await onAnswer({ itemId: purchase.itemId, status, note });
      if (!result.success) {
        setError(result.error);
        return;
      }
      clearNote();
    } catch {
      setError(CONNECTION_LOST_MESSAGE);
    } finally {
      setIsSaving(false);
    }
  };

  const isUnderpaid = purchase.evaluation.status === 'BELOW_BENCHMARK';

  return (
    <li className="space-y-3 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold text-stone-900">
            {purchase.commodityName}, {purchase.quantity.toLocaleString('id-ID')} {purchase.unit}
          </p>
          <p className="text-sm text-stone-600">
            {formatRupiah(purchase.unitPrice)} per {purchase.unit}
          </p>
          <p className="text-xs text-stone-500">
            {purchase.scheduledDate}, {DELIVERY_LABELS[purchase.deliveryStatus]}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-lg font-bold text-emerald-800">{formatRupiah(purchase.totalValue)}</p>
          <p className={cn('text-xs font-semibold', isUnderpaid ? 'text-red-700' : 'text-stone-600')}>
            {purchase.evaluation.label}
          </p>
        </div>
      </div>

      {purchase.confirmation ? (
        <div
          className={cn(
            'flex items-start gap-2 text-sm font-semibold',
            purchase.confirmation.status === 'CONFIRMED' ? 'text-emerald-800' : 'text-amber-800',
          )}
        >
          {purchase.confirmation.status === 'CONFIRMED' ? (
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <MessageSquareWarning className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <p>
            {purchase.confirmation.status === 'CONFIRMED'
              ? 'Anda menyatakan nota ini sesuai.'
              : `Anda menyatakan nota ini tidak sesuai: ${purchase.confirmation.note}`}
          </p>
        </div>
      ) : isDisputing ? (
        <div>
          <label
            htmlFor={`dispute-${purchase.itemId}`}
            className="block text-sm font-semibold text-stone-800"
          >
            Apa yang tidak sesuai?
          </label>
          <textarea
            id={`dispute-${purchase.itemId}`}
            rows={3}
            value={note}
            onChange={(e) => updateNote({ note: e.target.value })}
            placeholder="Contoh: saya menyetor 120 kg, tetapi tercatat 100 kg"
            className={FIELD_CLASS}
          />
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void answer('DISPUTED')}
              className="min-h-12 rounded-xl bg-amber-700 px-5 text-sm font-bold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              Kirim Keberatan
            </button>
            <button
              type="button"
              onClick={() => setIsDisputing(false)}
              className="min-h-12 rounded-xl border border-stone-300 px-5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              Batal
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void answer('CONFIRMED')}
            className="min-h-12 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            Nota Sesuai
          </button>
          <button
            type="button"
            onClick={() => setIsDisputing(true)}
            className="min-h-12 rounded-xl border border-amber-600 px-5 text-sm font-bold text-amber-800 hover:bg-amber-50"
          >
            Tidak Sesuai
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/** Portal where a farmer offers produce, checks receipts and compares prices. */
export function FarmerPortal({
  workspace,
  today,
  onOfferSupply,
  onAnswerPurchase,
}: FarmerPortalProps) {
  const [initialOffer] = useState(() => ({
    commodityId: workspace.commodities[0]?.id ?? 0,
    quantity: '',
    availableDate: today,
  }));
  const [offer, updateOffer, clearOffer] = useDraft('farmer-offer', initialOffer);
  const [feedback, setFeedback] = useState<{
    readonly type: 'success' | 'error';
    readonly message: string;
  } | null>(null);
  const [isSending, setIsSending] = useState<boolean>(false);

  const selectedCommodity = workspace.commodities.find((c) => c.id === offer.commodityId);
  const unanswered = workspace.purchases.filter((p) => p.confirmation === null).length;

  const handleOffer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    setIsSending(true);
    try {
      const result = await onOfferSupply({ ...offer, quantity: Number(offer.quantity) });
      if (!result.success) {
        setFeedback({ type: 'error', message: result.error });
        return;
      }
      clearOffer();
      setFeedback({ type: 'success', message: 'Tawaran panen sudah masuk ke koperasi.' });
    } catch {
      setFeedback({ type: 'error', message: CONNECTION_LOST_MESSAGE });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-8">
      <header className="rounded-2xl bg-emerald-900 p-6 text-white sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Halo, {workspace.farmerName}
        </h1>
        <p className="mt-1 text-sm text-emerald-100">
          {workspace.village}, anggota {workspace.cooperativeName}
        </p>
        <p className="mt-4 text-base font-semibold text-amber-300">
          {unanswered > 0
            ? `${unanswered} nota pembelian menunggu Anda periksa`
            : 'Semua nota pembelian sudah Anda periksa'}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs lg:col-span-2">
          <h2 className="text-lg font-bold text-stone-900">Nota Pembelian Koperasi</h2>
          <p className="text-sm text-stone-600">
            Cocokkan jumlah dan harga dengan hasil panen yang Anda setor.
          </p>
          {workspace.purchases.length > 0 ? (
            <ul className="mt-2 divide-y divide-stone-200">
              {workspace.purchases.map((purchase) => (
                <PurchaseReceipt
                  key={purchase.itemId}
                  purchase={purchase}
                  onAnswer={onAnswerPurchase}
                />
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-sm text-stone-600">
              Belum ada pembelian. Tawarkan panen Anda lewat formulir di halaman ini.
            </p>
          )}
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
            <h2 className="flex items-center gap-2 text-lg font-bold text-stone-900">
              <Sprout className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              Tawarkan Hasil Panen
            </h2>
            <form onSubmit={handleOffer} className="mt-4 space-y-4">
              <div>
                <label htmlFor="offer-commodity" className="block text-sm font-semibold text-stone-800">
                  Hasil Panen
                </label>
                <select
                  id="offer-commodity"
                  value={offer.commodityId}
                  onChange={(e) => updateOffer({ commodityId: Number(e.target.value) })}
                  className={FIELD_CLASS}
                >
                  {workspace.commodities.map((commodity) => (
                    <option key={commodity.id} value={commodity.id}>
                      {commodity.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="offer-quantity" className="block text-sm font-semibold text-stone-800">
                  Jumlah ({selectedCommodity?.unit ?? 'kg'})
                </label>
                <input
                  id="offer-quantity"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="any"
                  required
                  value={offer.quantity}
                  onChange={(e) => updateOffer({ quantity: e.target.value })}
                  className={FIELD_CLASS}
                />
              </div>
              <div>
                <label htmlFor="offer-date" className="block text-sm font-semibold text-stone-800">
                  Siap Diambil Tanggal
                </label>
                <input
                  id="offer-date"
                  type="date"
                  min={today}
                  required
                  value={offer.availableDate}
                  onChange={(e) => updateOffer({ availableDate: e.target.value })}
                  className={FIELD_CLASS}
                />
              </div>
              {feedback ? (
                <p
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={cn(
                    'text-sm font-semibold',
                    feedback.type === 'error' ? 'text-red-700' : 'text-emerald-800',
                  )}
                >
                  {feedback.message}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={isSending}
                className="min-h-12 w-full rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {isSending ? 'Mengirim...' : 'Kirim Tawaran'}
              </button>
            </form>

            {workspace.offers.length > 0 ? (
              <ul className="mt-5 divide-y divide-stone-100 border-t border-stone-200">
                {workspace.offers.map((entry) => (
                  <li key={entry.id} className="flex justify-between gap-3 py-3 text-sm">
                    <span className="text-stone-800">
                      {entry.commodityName}, {entry.quantity.toLocaleString('id-ID')} {entry.unit}
                      <span className="block text-xs text-stone-500">{entry.availableDate}</span>
                    </span>
                    <span className="shrink-0 font-semibold text-stone-700">
                      {OFFER_LABELS[entry.status]}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
            <h2 className="flex items-center gap-2 text-lg font-bold text-stone-900">
              <Scale className="h-5 w-5 text-amber-600" aria-hidden="true" />
              Harga Acuan Daerah
            </h2>
            <ul className="mt-2 divide-y divide-stone-100">
              {workspace.commodities.map((commodity) => (
                <li key={commodity.id} className="flex justify-between gap-3 py-3 text-sm">
                  <span className="text-stone-800">{commodity.name}</span>
                  <span className="shrink-0 font-bold text-stone-900">
                    {formatRupiah(commodity.benchmarkPrice)}/{commodity.unit}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
