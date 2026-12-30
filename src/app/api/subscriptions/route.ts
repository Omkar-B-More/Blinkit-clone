import { NextResponse } from 'next/server';
import {
  getRedisUser,
  getUserSubscriptions,
  saveRedisSubscription,
} from '@/lib/redis';
import {
  buildDailyLedger,
  computeDailyAmount,
  generateMockTxnId,
  generateScheduledDates,
  getRangeDays,
} from '@/lib/subscriptions';
import {
  Address,
  BillingMode,
  DailySubscription,
  DeliverySlot,
  DropPreference,
  PaymentMethodType,
  PaymentRecord,
  SubscriptionFrequency,
  SubscriptionItem,
} from '@/types';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId');

  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 });
  }

  const subscriptions = await getUserSubscriptions(userId);
  return NextResponse.json({ subscriptions });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      userId,
      planName,
      items,
      startDate,
      endDate,
      frequency = 'daily',
      skippedDates = [],
      deliverySlot = '6:00 AM – 7:00 AM',
      dropPreference = 'silent_drop',
      deliveryAddress,
      billingMode = 'daily',
      paymentMethod = 'upi',
      paymentMethodLabel = 'UPI AutoPay',
    }: {
      userId: string;
      planName?: string;
      items: SubscriptionItem[];
      startDate: string;
      endDate: string;
      frequency?: SubscriptionFrequency;
      skippedDates?: string[];
      deliverySlot?: DeliverySlot;
      dropPreference?: DropPreference;
      deliveryAddress: Address;
      billingMode?: BillingMode;
      paymentMethod?: PaymentMethodType;
      paymentMethodLabel?: string;
    } = body;

    if (!userId || !items || items.length === 0 || !startDate || !endDate || !deliveryAddress) {
      return NextResponse.json(
        { error: 'Missing required subscription details' },
        { status: 400 }
      );
    }

    const user = await getRedisUser(userId);
    if (!user) {
      return NextResponse.json(
        { error: 'Please login with your phone number before activating a daily plan' },
        { status: 404 }
      );
    }

    const scheduledDates = generateScheduledDates(startDate, endDate, frequency);
    if (scheduledDates.length === 0) {
      return NextResponse.json(
        { error: 'Selected date range has no delivery dates matching frequency' },
        { status: 400 }
      );
    }

    const validSkipped = skippedDates.filter((d) => scheduledDates.includes(d));
    const skippedSet = new Set(validSkipped);
    const activeDates = scheduledDates.filter((d) => !skippedSet.has(d));

    if (activeDates.length === 0) {
      return NextResponse.json(
        { error: 'At least one delivery date must remain active' },
        { status: 400 }
      );
    }

    const dailyAmount = computeDailyAmount(items);
    const totalEstimatedAmount = activeDates.length * dailyAmount;
    const initialTxnId = generateMockTxnId('TXN_DAILY');
    const amountChargedNow =
      billingMode === 'prepaid' ? totalEstimatedAmount : dailyAmount;

    const initialPayment: PaymentRecord = {
      id: `pay_${Date.now()}`,
      transactionId: initialTxnId,
      amount: amountChargedNow,
      method: paymentMethod,
      methodLabel: paymentMethodLabel,
      billingMode,
      status: billingMode === 'daily' ? 'mandate_active' : 'success',
      timestamp: new Date().toISOString(),
      note:
        billingMode === 'daily'
          ? `Day 1 charged (₹${dailyAmount}). Remaining ${activeDates.length - 1} active mornings billed daily at 4:00 AM.`
          : `Prepaid for ${activeDates.length} active morning deliveries (Free early-morning delivery).`,
    };

    const dailyLedger = buildDailyLedger({
      scheduledDates,
      skippedDates: validSkipped,
      dailyAmount,
      billingMode,
      status: 'active',
      initialTxnId,
    });

    const amountPaidSoFar = dailyLedger
      .filter((entry) => entry.status === 'paid')
      .reduce((sum, entry) => sum + entry.amount, 0);

    const subId = `sub_${Date.now().toString().slice(-6)}_${Math.floor(
      100 + Math.random() * 900
    )}`;

    const subscription: DailySubscription = {
      id: subId,
      userId,
      planName:
        planName?.trim() ||
        `Morning Essentials (${items.length} ${items.length === 1 ? 'item' : 'items'})`,
      items,
      startDate,
      endDate,
      totalRangeDays: getRangeDays(startDate, endDate),
      frequency,
      scheduledDates,
      skippedDates: validSkipped,
      deliverySlot,
      dropPreference,
      deliveryAddress,
      billingMode,
      dailyAmount,
      activeDaysCount: activeDates.length,
      totalEstimatedAmount,
      amountPaidSoFar,
      paymentMethod,
      paymentMethodLabel,
      autopayEnabled: billingMode === 'daily',
      status: 'active',
      payments: [initialPayment],
      dailyLedger,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveRedisSubscription(subscription);

    return NextResponse.json({
      success: true,
      subscription,
      transaction: initialPayment,
      message: 'Daily Morning subscription activated and synced with Redis',
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to create subscription' },
      { status: 500 }
    );
  }
}
