import {
  BillingMode,
  DailyChargeEntry,
  DailySubscription,
  SubscriptionFrequency,
  SubscriptionItem,
  SubscriptionStatus,
} from '@/types';

/** Format a local Date object to YYYY-MM-DD without UTC shifting bugs. */
export function formatDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parse YYYY-MM-DD into a local Date object at midnight. */
export function parseDateISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Add days to a YYYY-MM-DD string. */
export function addDaysISO(iso: string, days: number): string {
  const date = parseDateISO(iso);
  date.setDate(date.getDate() + days);
  return formatDateISO(date);
}

/** Tomorrow's date in YYYY-MM-DD (early morning delivery starts next morning). */
export function getTomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatDateISO(d);
}

/** Return inclusive range length in days between two YYYY-MM-DD strings. */
export function getRangeDays(startISO: string, endISO: string): number {
  const start = parseDateISO(startISO);
  const end = parseDateISO(endISO);
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff + 1);
}

/** Pretty format like "Thu, 31 Dec". */
export function formatShortDate(iso: string): string {
  const d = parseDateISO(iso);
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function getDayParts(iso: string) {
  const d = parseDateISO(iso);
  return {
    weekday: d.toLocaleDateString('en-IN', { weekday: 'short' }),
    day: d.getDate(),
    month: d.toLocaleDateString('en-IN', { month: 'short' }),
    isWeekend: d.getDay() === 0 || d.getDay() === 6,
    isSunday: d.getDay() === 0,
  };
}

/** Compute every date inside [startISO, endISO] matching frequency. */
export function generateScheduledDates(
  startISO: string,
  endISO: string,
  frequency: SubscriptionFrequency
): string[] {
  const start = parseDateISO(startISO);
  const end = parseDateISO(endISO);
  if (end < start) return [];

  const result: string[] = [];
  const cursor = new Date(start);
  let index = 0;

  while (cursor <= end && index < 90) {
    const dow = cursor.getDay(); // 0=Sun, 6=Sat
    let include = true;

    if (frequency === 'alternate') {
      include = index % 2 === 0;
    } else if (frequency === 'weekdays') {
      include = dow >= 1 && dow <= 5;
    } else if (frequency === 'weekends') {
      include = dow === 0 || dow === 6;
    }

    if (include) {
      result.push(formatDateISO(cursor));
    }

    cursor.setDate(cursor.getDate() + 1);
    index += 1;
  }

  return result;
}

/** Compute the daily item subtotal. Early-morning delivery is ₹0 for subscribers. */
export function computeDailyAmount(items: SubscriptionItem[]): number {
  return items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
}

/** Build the daily payment ledger entries reflecting active, skipped, paused, and paid days. */
export function buildDailyLedger(params: {
  scheduledDates: string[];
  skippedDates: string[];
  dailyAmount: number;
  billingMode: BillingMode;
  status: SubscriptionStatus;
  existingLedger?: DailyChargeEntry[];
  initialTxnId?: string;
}): DailyChargeEntry[] {
  const {
    scheduledDates,
    skippedDates,
    dailyAmount,
    billingMode,
    status,
    existingLedger = [],
    initialTxnId,
  } = params;

  const skippedSet = new Set(skippedDates);
  const existingMap = new Map(existingLedger.map((entry) => [entry.date, entry]));

  return scheduledDates.map((date, idx) => {
    const prev = existingMap.get(date);
    if (skippedSet.has(date)) {
      if (prev && prev.status === 'paid') {
        return {
          ...prev,
          amount: 0,
          status: 'refunded',
        };
      }
      return {
        date,
        amount: 0,
        status: 'skipped',
      };
    }

    if (status === 'paused' || status === 'cancelled') {
      return {
        date,
        amount: 0,
        status: 'paused',
      };
    }

    if (prev && prev.status === 'paid') {
      return {
        ...prev,
        amount: dailyAmount,
      };
    }

    if (billingMode === 'prepaid') {
      return {
        date,
        amount: dailyAmount,
        status: 'paid',
        transactionId: prev?.transactionId || initialTxnId,
        paidAt: prev?.paidAt || new Date().toISOString(),
      };
    }

    // Daily basis mode: Day 1 is charged upon activation, remaining active mornings auto-debit daily at 4:00 AM
    if (idx === 0 && initialTxnId) {
      return {
        date,
        amount: dailyAmount,
        status: 'paid',
        transactionId: initialTxnId,
        paidAt: new Date().toISOString(),
      };
    }

    return {
      date,
      amount: dailyAmount,
      status: 'scheduled',
    };
  });
}

/** Recalculate summary totals on a subscription after any edit (skip/resume/items/pause). */
export function recalculateSubscription(sub: DailySubscription): DailySubscription {
  const dailyAmount = computeDailyAmount(sub.items);
  const skippedSet = new Set(sub.skippedDates);
  const activeDates = sub.scheduledDates.filter((d) => !skippedSet.has(d));
  const activeDaysCount = activeDates.length;
  const totalEstimatedAmount = activeDaysCount * dailyAmount;

  const dailyLedger = buildDailyLedger({
    scheduledDates: sub.scheduledDates,
    skippedDates: sub.skippedDates,
    dailyAmount,
    billingMode: sub.billingMode,
    status: sub.status,
    existingLedger: sub.dailyLedger,
  });

  const amountPaidSoFar = dailyLedger
    .filter((e) => e.status === 'paid')
    .reduce((sum, e) => sum + e.amount, 0);

  return {
    ...sub,
    dailyAmount,
    activeDaysCount,
    totalEstimatedAmount,
    amountPaidSoFar,
    dailyLedger,
  };
}

/** Generate a realistic mock transaction reference ID. */
export function generateMockTxnId(prefix = 'TXN_BLK'): string {
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}_${Date.now().toString().slice(-6)}_${rand}`;
}

export const FREQUENCY_LABELS: Record<SubscriptionFrequency, { label: string; hint: string }> = {
  daily: { label: 'Every Day', hint: 'Mon – Sun' },
  alternate: { label: 'Alternate Days', hint: 'Every 2nd morning' },
  weekdays: { label: 'Weekdays Only', hint: 'Mon – Fri' },
  weekends: { label: 'Weekends Only', hint: 'Sat & Sun' },
};

export const DROP_LABELS: Record<string, { label: string; desc: string }> = {
  silent_drop: {
    label: 'Silent Doorstep Drop',
    desc: 'Leave inside bag at door — no doorbell before 7 AM',
  },
  ring_bell: {
    label: 'Ring Bell Once',
    desc: 'Gentle single bell ring on arrival',
  },
  hand_over: {
    label: 'Hand Over Directly',
    desc: 'Deliver only to household member',
  },
};
