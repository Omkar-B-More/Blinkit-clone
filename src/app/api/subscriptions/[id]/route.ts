import { NextResponse } from 'next/server';
import {
  getRedisSubscription,
  updateRedisSubscription,
} from '@/lib/redis';
import {
  generateMockTxnId,
  recalculateSubscription,
} from '@/lib/subscriptions';
import {
  DeliverySlot,
  DropPreference,
  PaymentMethodType,
  SubscriptionStatus,
} from '@/types';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const subscription = await getRedisSubscription(id);

  if (!subscription) {
    return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
  }

  return NextResponse.json({ subscription });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const subscription = await getRedisSubscription(id);

    if (!subscription) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
    }

    const body = await request.json();
    const {
      action,
      date,
      dates,
      deliverySlot,
      dropPreference,
      status,
      paymentMethod,
      paymentMethodLabel,
    }: {
      action?:
        | 'toggle_skip_date'
        | 'skip_dates'
        | 'resume_all_dates'
        | 'set_status'
        | 'update_preferences'
        | 'pay_day'
        | 'toggle_autopay';
      date?: string;
      dates?: string[];
      deliverySlot?: DeliverySlot;
      dropPreference?: DropPreference;
      status?: SubscriptionStatus;
      paymentMethod?: PaymentMethodType;
      paymentMethodLabel?: string;
    } = body;

    let updated = { ...subscription };

    if (action === 'toggle_skip_date' && date) {
      const skipped = new Set(updated.skippedDates);
      const wasPaid = updated.dailyLedger.some(
        (e) => e.date === date && e.status === 'paid'
      );

      if (skipped.has(date)) {
        skipped.delete(date);
      } else {
        skipped.add(date);
        // If that day was already prepaid/paid, log a mock instant refund record
        if (wasPaid) {
          updated.payments = [
            {
              id: `pay_ref_${Date.now()}`,
              transactionId: generateMockTxnId('REF_BLK'),
              amount: updated.dailyAmount,
              method: updated.paymentMethod,
              methodLabel: updated.paymentMethodLabel,
              billingMode: updated.billingMode,
              status: 'refunded',
              timestamp: new Date().toISOString(),
              note: `Instant mock refund for cancelled morning delivery on ${date}.`,
            },
            ...updated.payments,
          ];
        }
      }
      updated.skippedDates = Array.from(skipped).sort();
    } else if (action === 'skip_dates' && Array.isArray(dates)) {
      const skipped = new Set(updated.skippedDates);
      for (const d of dates) {
        if (updated.scheduledDates.includes(d)) {
          skipped.add(d);
        }
      }
      updated.skippedDates = Array.from(skipped).sort();
    } else if (action === 'resume_all_dates') {
      updated.skippedDates = [];
      if (updated.status === 'paused') {
        updated.status = 'active';
      }
    } else if (action === 'set_status' && status) {
      updated.status = status;
    } else if (action === 'toggle_autopay') {
      updated.autopayEnabled = !updated.autopayEnabled;
    } else if (action === 'update_preferences') {
      if (deliverySlot) updated.deliverySlot = deliverySlot;
      if (dropPreference) updated.dropPreference = dropPreference;
      if (paymentMethod) updated.paymentMethod = paymentMethod;
      if (paymentMethodLabel) updated.paymentMethodLabel = paymentMethodLabel;
    } else if (action === 'pay_day' && date) {
      const txnId = generateMockTxnId('TXN_DAY');
      const targetEntry = updated.dailyLedger.find((e) => e.date === date);
      if (targetEntry && targetEntry.status !== 'paid') {
        updated.dailyLedger = updated.dailyLedger.map((entry) =>
          entry.date === date
            ? {
                ...entry,
                status: 'paid',
                amount: updated.dailyAmount,
                transactionId: txnId,
                paidAt: new Date().toISOString(),
              }
            : entry
        );
        updated.payments = [
          {
            id: `pay_${Date.now()}`,
            transactionId: txnId,
            amount: updated.dailyAmount,
            method: paymentMethod || updated.paymentMethod,
            methodLabel: paymentMethodLabel || updated.paymentMethodLabel,
            billingMode: 'daily',
            status: 'success',
            timestamp: new Date().toISOString(),
            note: `Daily payment settled for morning delivery on ${date}.`,
          },
          ...updated.payments,
        ];
      }
    }

    updated = recalculateSubscription(updated);
    const saved = await updateRedisSubscription(updated);

    return NextResponse.json({
      success: true,
      subscription: saved,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to update subscription' },
      { status: 500 }
    );
  }
}
