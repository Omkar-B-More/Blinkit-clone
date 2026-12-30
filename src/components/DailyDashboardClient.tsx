'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Sunrise,
  Calendar,
  CalendarOff,
  CheckCircle2,
  Clock,
  Plus,
  Minus,
  Pause,
  Play,
  RotateCcw,
  Wallet,
  CreditCard,
  Smartphone,
  Building2,
  ShieldCheck,
  Database,
  User as UserIcon,
  Sparkles,
  VolumeX,
  Bell,
  Hand,
  Plane,
  Lightbulb,
  Receipt,
  Package,
  AlertCircle,
  Check,
  ChevronRight,
} from 'lucide-react';
import { PRODUCTS } from '@/data/products';
import { useAuth } from '@/context/AuthContext';
import AuthModal from '@/components/AuthModal';
import RedisInspector from '@/components/RedisInspector';
import DailyPaymentModal from '@/components/DailyPaymentModal';
import {
  BillingMode,
  DailySubscription,
  DeliverySlot,
  DropPreference,
  PaymentMethodType,
  Product,
  SubscriptionFrequency,
  SubscriptionItem,
} from '@/types';
import {
  addDaysISO,
  computeDailyAmount,
  DROP_LABELS,
  formatShortDate,
  FREQUENCY_LABELS,
  generateScheduledDates,
  getDayParts,
  getRangeDays,
  getTomorrowISO,
} from '@/lib/subscriptions';

const MORNING_PRODUCTS = PRODUCTS.filter(
  (p) => p.isMorningEssential || p.category === 'bakery' || p.category === 'dairy'
);

const DELIVERY_SLOTS: DeliverySlot[] = [
  '5:30 AM – 6:30 AM',
  '6:00 AM – 7:00 AM',
  '7:00 AM – 8:00 AM',
];

const INNOVATION_IDEAS = [
  {
    tag: 'High Impact',
    title: 'Smart Low-Balance Auto Top-Up Wallet',
    desc: 'Add a Blinkit Morning Wallet with auto-reload (e.g., top up ₹500 when balance drops below ₹150) so daily milk/bread orders never fail due to bank OTP timeouts or UPI hiccups at 4 AM.',
  },
  {
    tag: 'Zero Waste',
    title: 'Bottle & Insulated Bag Return Credits',
    desc: 'Track returnable glass milk bottles or reusable morning thermal bags. Riders scan on pickup and credit ₹10–₹20 back directly to the next morning invoice.',
  },
  {
    tag: 'UX Delight',
    title: 'Vacation Mode with Calendar / Flight Sync',
    desc: 'Auto-pause morning deliveries while away using a single "I am Travelling" range switch — automatically resuming on the morning after you land home.',
  },
  {
    tag: 'Forecasting',
    title: 'Dark Store Ops Pre-Pack Dashboard Link',
    desc: 'Feed `store:subscriptions:queue` from Redis straight into your upcoming Store Ops Dashboard so Dark Store #042 knows exact Amul Milk pouches & bread loaves to pre-stock by 4:30 AM.',
  },
  {
    tag: 'Personalization',
    title: 'One-Tap "Add Extra Tomorrow" Boost',
    desc: 'Guests coming over? Let users temporarily add +2 milk pouches or +1 biscuit pack just for tomorrow morning without modifying their recurring base subscription.',
  },
  {
    tag: 'Retention',
    title: 'Weather & Rain-Safe Early Morning Guarantee',
    desc: 'Automatically swap open paper bags for sealed waterproof pouches during monsoon alerts and send silent 6:00 AM doorstep photo proof ("Delivered at door — no bell").',
  },
];

function useCutoffCountdown() {
  const [text, setText] = useState('--h --m');

  useEffect(() => {
    const compute = () => {
      const now = new Date();
      const cutoff = new Date(now);
      cutoff.setHours(23, 0, 0, 0);
      if (now >= cutoff) {
        cutoff.setDate(cutoff.getDate() + 1);
      }
      const diffMs = cutoff.getTime() - now.getTime();
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((diffMs % (1000 * 60)) / 1000);
      setText(
        `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`
      );
    };
    compute();
    const timer = setInterval(compute, 1000);
    return () => clearInterval(timer);
  }, []);

  return text;
}

export default function DailyDashboardClient() {
  const { user, openAuthModal } = useAuth();
  const cutoffCountdown = useCutoffCountdown();

  const [activeTab, setActiveTab] = useState<
    'schedule' | 'plans' | 'ledger' | 'ideas'
  >('schedule');
  const [isRedisOpen, setIsRedisOpen] = useState(false);

  // Saved subscriptions from Redis
  const [subscriptions, setSubscriptions] = useState<DailySubscription[]>([]);
  const [isLoadingSubs, setIsLoadingSubs] = useState(false);
  const [busySubId, setBusySubId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Builder state
  const [planName, setPlanName] = useState('Morning Milk, Bread & Biscuits');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>({
    'prod-milk-amul-taaza': 1,
    'prod-bread-harvest-white': 1,
    'prod-biscuit-parle-g': 1,
  });

  const [tomorrowISO, setTomorrowISO] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>(''); // 15-day default populated on mount
  const [frequency, setFrequency] = useState<SubscriptionFrequency>('daily');
  const [skippedDates, setSkippedDates] = useState<string[]>([]);
  const [deliverySlot, setDeliverySlot] = useState<DeliverySlot>('6:00 AM – 7:00 AM');
  const [dropPreference, setDropPreference] = useState<DropPreference>('silent_drop');
  const [billingMode, setBillingMode] = useState<BillingMode>('daily');

  useEffect(() => {
    const tmr = getTomorrowISO();
    setTomorrowISO(tmr);
    setStartDate(tmr);
    setEndDate(addDaysISO(tmr, 14));
  }, []);

  // Vacation mini-range skipper inside builder
  const [vacationStart, setVacationStart] = useState('');
  const [vacationEnd, setVacationEnd] = useState('');

  // Payment modal state (for new subscription OR single-day settlement)
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [payingSingleDay, setPayingSingleDay] = useState<{
    subId: string;
    date: string;
    amount: number;
    planName: string;
  } | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Load saved subscriptions when user logs in
  const fetchSubscriptions = useCallback(async (userId: string) => {
    setIsLoadingSubs(true);
    try {
      const res = await fetch(`/api/subscriptions?userId=${userId}`);
      const data = await res.json();
      if (Array.isArray(data.subscriptions)) {
        setSubscriptions(data.subscriptions);
      }
    } catch (err) {
      console.error('Failed to fetch subscriptions', err);
    } finally {
      setIsLoadingSubs(false);
    }
  }, []);

  useEffect(() => {
    if (user?.id) {
      fetchSubscriptions(user.id);
    } else {
      setSubscriptions([]);
    }
  }, [user?.id, fetchSubscriptions]);

  // Derived schedule calculations
  const selectedItems: SubscriptionItem[] = useMemo(() => {
    return Object.entries(selectedQuantities)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const product = PRODUCTS.find((p) => p.id === id);
        return product ? { product, quantity: qty } : null;
      })
      .filter(Boolean) as SubscriptionItem[];
  }, [selectedQuantities]);

  const scheduledDates = useMemo(
    () =>
      startDate && endDate
        ? generateScheduledDates(startDate, endDate, frequency)
        : [],
    [startDate, endDate, frequency]
  );

  // Clean out skipped dates outside current scheduled list
  const validSkippedDates = useMemo(() => {
    const set = new Set(scheduledDates);
    return skippedDates.filter((d) => set.has(d));
  }, [scheduledDates, skippedDates]);

  const skippedSet = useMemo(() => new Set(validSkippedDates), [validSkippedDates]);
  const activeDatesCount = scheduledDates.length - validSkippedDates.length;
  const totalRangeDays = startDate && endDate ? getRangeDays(startDate, endDate) : 0;
  const dailyAmount = computeDailyAmount(selectedItems);
  const totalPlanAmount = activeDatesCount * dailyAmount;
  const skippedSavings = validSkippedDates.length * dailyAmount;
  const payableNow = billingMode === 'daily' ? dailyAmount : totalPlanAmount;

  const filteredMorningProducts = useMemo(() => {
    if (productFilter === 'all') return MORNING_PRODUCTS;
    return MORNING_PRODUCTS.filter((p) => p.category === productFilter);
  }, [productFilter]);

  const updateProductQty = (product: Product, delta: number) => {
    if (!product.inStock) return;
    setSelectedQuantities((prev) => {
      const next = Math.max(0, (prev[product.id] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      return { ...prev, [product.id]: next };
    });
  };

  const applyPresetDuration = (days: number) => {
    const base = startDate || getTomorrowISO();
    if (!startDate) setStartDate(base);
    setEndDate(addDaysISO(base, days - 1));
  };

  const applyStarterPack = (pack: 'classic' | 'healthy') => {
    if (pack === 'classic') {
      setPlanName('Classic Chai Morning');
      setSelectedQuantities({
        'prod-milk-amul-taaza': 1,
        'prod-bread-harvest-white': 1,
        'prod-biscuit-parle-g': 1,
      });
      showToast('Loaded Classic Chai Morning pack');
    } else {
      setPlanName('Healthy Breakfast Bundle');
      setSelectedQuantities({
        'prod-milk-amul-gold': 1,
        'prod-bread-britannia-brown': 1,
        'prod-biscuit-marie-gold': 1,
        'prod-veg-bananas': 1,
        'prod-dairy-epigamia-yogurt': 1,
      });
      showToast('Loaded Healthy Breakfast pack');
    }
  };

  const toggleSkipDate = (iso: string) => {
    setSkippedDates((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort()
    );
  };

  const skipSundays = () => {
    const sundays = scheduledDates.filter((d) => getDayParts(d).isSunday);
    setSkippedDates((prev) => Array.from(new Set([...prev, ...sundays])).sort());
    showToast(`Skipped ${sundays.length} Sunday delivery date(s)`);
  };

  const skipWeekends = () => {
    const weekends = scheduledDates.filter((d) => getDayParts(d).isWeekend);
    setSkippedDates((prev) => Array.from(new Set([...prev, ...weekends])).sort());
    showToast(`Skipped ${weekends.length} weekend delivery date(s)`);
  };

  const applyVacationSkip = () => {
    if (!vacationStart || !vacationEnd || vacationEnd < vacationStart) {
      showToast('Select a valid vacation start and end date');
      return;
    }
    const toSkip = scheduledDates.filter(
      (d) => d >= vacationStart && d <= vacationEnd
    );
    if (toSkip.length === 0) {
      showToast('No scheduled dates fall in that vacation window');
      return;
    }
    setSkippedDates((prev) => Array.from(new Set([...prev, ...toSkip])).sort());
    showToast(`Vacation mode: skipped ${toSkip.length} day(s)`);
    setVacationStart('');
    setVacationEnd('');
  };

  const resumeAllBuilderDates = () => {
    setSkippedDates([]);
    showToast('All dates restored to active');
  };

  const handleOpenCheckout = () => {
    if (selectedItems.length === 0) {
      showToast('Add at least one morning essential item');
      return;
    }
    if (activeDatesCount <= 0) {
      showToast('Keep at least one delivery date active');
      return;
    }
    if (!user) {
      showToast('Please login with your phone number to save & pay for your daily plan');
      openAuthModal();
      return;
    }
    setPayingSingleDay(null);
    setIsPaymentModalOpen(true);
  };

  const handleConfirmPayment = async ({
    method,
    methodLabel,
  }: {
    method: PaymentMethodType;
    methodLabel: string;
  }) => {
    if (!user) {
      return { success: false, error: 'Please login first' };
    }

    // Single day payment flow from Daily Ledger / Active Plan
    if (payingSingleDay) {
      try {
        const res = await fetch(`/api/subscriptions/${payingSingleDay.subId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'pay_day',
            date: payingSingleDay.date,
            paymentMethod: method,
            paymentMethodLabel: methodLabel,
          }),
        });
        const data = await res.json();
        if (data.success && data.subscription) {
          setSubscriptions((prev) =>
            prev.map((s) => (s.id === data.subscription.id ? data.subscription : s))
          );
          const latestPay = data.subscription.payments[0];
          showToast(`Daily bill paid for ${formatShortDate(payingSingleDay.date)}`);
          return {
            success: true,
            transactionId: latestPay?.transactionId,
          };
        }
        return { success: false, error: data.error };
      } catch {
        return { success: false, error: 'Network error settling daily payment' };
      }
    }

    // Create new subscription flow
    const activeAddress = user.addresses[0] || {
      id: 'addr_default',
      label: 'Home',
      flat: 'Flat 402, Green Glen Apartments',
      street: 'Outer Ring Road, Bellandur',
      area: 'Bellandur',
      city: 'Bengaluru',
      pincode: '560103',
    };

    try {
      const res = await fetch('/api/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          planName,
          items: selectedItems,
          startDate,
          endDate,
          frequency,
          skippedDates: validSkippedDates,
          deliverySlot,
          dropPreference,
          deliveryAddress: activeAddress,
          billingMode,
          paymentMethod: method,
          paymentMethodLabel: methodLabel,
        }),
      });

      const data = await res.json();
      if (data.success && data.subscription) {
        setSubscriptions((prev) => [data.subscription, ...prev]);
        confetti({
          particleCount: 75,
          spread: 65,
          origin: { y: 0.6 },
          colors: ['#F8CB46', '#0C831F', '#ffffff'],
        });
        setActiveTab('plans');
        return {
          success: true,
          transactionId: data.transaction?.transactionId,
        };
      }
      return { success: false, error: data.error || 'Failed to activate plan' };
    } catch {
      return { success: false, error: 'Network error activating subscription' };
    }
  };

  const patchSubscription = async (
    subId: string,
    payload: Record<string, any>,
    successText: string
  ) => {
    setBusySubId(subId);
    try {
      const res = await fetch(`/api/subscriptions/${subId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success && data.subscription) {
        setSubscriptions((prev) =>
          prev.map((s) => (s.id === subId ? data.subscription : s))
        );
        showToast(successText);
      } else {
        showToast(data.error || 'Update failed');
      }
    } catch {
      showToast('Failed to update subscription');
    } finally {
      setBusySubId(null);
    }
  };

  // Aggregate KPI metrics across user's saved plans
  const activePlans = subscriptions.filter((s) => s.status === 'active');
  const totalDailyCommit = activePlans.reduce((sum, s) => sum + s.dailyAmount, 0);
  const totalSkippedSaved = subscriptions.reduce(
    (sum, s) => sum + s.skippedDates.length * s.dailyAmount,
    0
  );
  const allPayments = useMemo(() => {
    return subscriptions
      .flatMap((s) =>
        s.payments.map((p) => ({
          ...p,
          planName: s.planName,
          subId: s.id,
        }))
      )
      .sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
  }, [subscriptions]);

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-[#F8CB46] border-b border-yellow-400 shadow-xs">
        <div className="bg-[#1C1C1C] text-white text-xs py-1.5 px-4">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sunrise className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-bold text-amber-300">Blinkit Daily Morning</span>
              <span className="text-zinc-500 hidden sm:inline">|</span>
              <span className="text-zinc-300 hidden sm:inline">
                Edit or cancel tomorrow&apos;s delivery before 11:00 PM tonight
              </span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="font-mono text-[11px] bg-amber-500/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded">
                Cutoff: {cutoffCountdown}
              </span>
              <button
                onClick={() => setIsRedisOpen(true)}
                className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-mono text-[11px] bg-zinc-800 px-2 py-0.5 rounded cursor-pointer"
              >
                <Database className="w-3 h-3" />
                <span>Redis DB</span>
              </button>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-5">
            <Link
              href="/"
              className="flex items-center gap-1.5 bg-white/80 hover:bg-white text-black px-3 py-1.5 rounded-xl text-xs font-bold border border-black/10 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">10-Min Store</span>
            </Link>

            <div className="flex flex-col">
              <div className="flex items-baseline gap-1.5">
                <span className="font-black text-2xl tracking-tight text-black">
                  blink<span className="text-[#0C831F]">it</span>
                </span>
                <span className="bg-[#0C831F] text-white text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md">
                  Daily
                </span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-black/70 -mt-1">
                Early Morning Essentials (5:30 – 8 AM)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={openAuthModal}
              className="flex items-center gap-2 bg-white/90 hover:bg-white text-black px-3.5 py-2 rounded-xl text-xs font-bold border border-black/10 shadow-xs transition cursor-pointer"
            >
              <UserIcon className="w-4 h-4 text-black/70 shrink-0" />
              <div className="text-left">
                <div className="text-black font-black leading-tight truncate max-w-[95px] sm:max-w-[140px]">
                  {user ? user.name : 'Login'}
                </div>
                <div className="text-[10px] text-[#0C831F] font-semibold hidden sm:block">
                  {user ? `${activePlans.length} Active Plans` : 'Sync to Redis'}
                </div>
              </div>
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#1C1C1C] text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-2xl border border-zinc-700 flex items-center gap-2 animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 py-6 w-full space-y-6 flex-1">
        {/* Executive Hero Card */}
        <div className="bg-gradient-to-br from-[#1C1C1C] via-zinc-900 to-emerald-950 text-white rounded-3xl p-6 sm:p-8 shadow-sm border border-zinc-800 relative overflow-hidden">
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-1.5 bg-amber-400/20 border border-amber-400/30 text-amber-300 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full">
                <Sunrise className="w-3.5 h-3.5" />
                <span>Set Once • Auto-Delivered Every Morning</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Daily Morning Essentials Dashboard
              </h1>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                Skip ordering milk, bread, and biscuits every morning. Build a custom 10-day, 15-day, or flexible date schedule, cancel any specific date with one tap, and pay on a daily basis with UPI, Debit/Credit Card, or Net Banking.
              </p>
            </div>

            {/* 4 KPI Summary Tiles */}
            <div className="grid grid-cols-2 gap-3 shrink-0 lg:w-96">
              <div className="bg-white/10 backdrop-blur-xs border border-white/10 rounded-2xl p-3.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">
                  Active Plans
                </div>
                <div className="text-2xl font-black text-white mt-0.5">
                  {activePlans.length}
                </div>
                <div className="text-[10px] text-emerald-300 font-semibold">
                  ₹{totalDailyCommit}/day committed
                </div>
              </div>

              <div className="bg-white/10 backdrop-blur-xs border border-white/10 rounded-2xl p-3.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">
                  Next Morning Slot
                </div>
                <div className="text-sm font-black text-amber-300 mt-1.5 leading-snug">
                  {deliverySlot}
                </div>
                <div className="text-[10px] text-zinc-300 font-semibold">
                  FREE Delivery
                </div>
              </div>

              <div className="bg-white/10 backdrop-blur-xs border border-white/10 rounded-2xl p-3.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">
                  Tonight&apos;s Cutoff
                </div>
                <div className="text-base font-mono font-black text-yellow-300 mt-1">
                  {cutoffCountdown}
                </div>
                <div className="text-[10px] text-zinc-300">
                  To cancel tomorrow
                </div>
              </div>

              <div className="bg-white/10 backdrop-blur-xs border border-white/10 rounded-2xl p-3.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">
                  Skipped &amp; Saved
                </div>
                <div className="text-2xl font-black text-emerald-400 mt-0.5">
                  ₹{totalSkippedSaved}
                </div>
                <div className="text-[10px] text-zinc-300">
                  Zero charge on cancels
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'schedule', label: 'Schedule New Plan', icon: <Calendar className="w-4 h-4" /> },
            {
              id: 'plans',
              label: `My Active Plans (${subscriptions.length})`,
              icon: <Package className="w-4 h-4" />,
            },
            {
              id: 'ledger',
              label: `Payment Ledger (${allPayments.length})`,
              icon: <Receipt className="w-4 h-4" />,
            },
            { id: 'ideas', label: 'Smart Ideas', icon: <Lightbulb className="w-4 h-4" /> },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#0C831F] text-white shadow-sm'
                    : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-50'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* ==================== TAB 1: SCHEDULE NEW PLAN ==================== */}
        {activeTab === 'schedule' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Main Builder Column */}
            <div className="lg:col-span-8 space-y-6">
              {/* Step 1: Morning Essentials Selector */}
              <section className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#0C831F]">
                      Step 1 of 3
                    </div>
                    <h2 className="text-lg font-black text-zinc-900">
                      Choose Daily Morning Essentials
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Milk, bread, biscuits, butter &amp; fresh breakfast staples packed before 5 AM.
                    </p>
                  </div>

                  {/* Quick Starter Packs */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => applyStarterPack('classic')}
                      className="text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      Chai Pack
                    </button>
                    <button
                      onClick={() => applyStarterPack('healthy')}
                      className="text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      Healthy Pack
                    </button>
                  </div>
                </div>

                {/* Plan Name + Filter Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {[
                      { id: 'all', label: 'All Essentials' },
                      { id: 'dairy', label: '🥛 Milk & Dairy' },
                      { id: 'bakery', label: '🍞 Bread & Biscuits' },
                      { id: 'vegetables', label: '🍌 Fruits' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setProductFilter(f.id)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                          productFilter === f.id
                            ? 'bg-zinc-900 text-white'
                            : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder="Plan name (e.g. Home Morning)"
                    className="px-3 py-1.5 text-xs font-bold border border-zinc-200 rounded-lg bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C831F] sm:w-56"
                  />
                </div>

                {/* Product Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredMorningProducts.map((product) => {
                    const qty = selectedQuantities[product.id] || 0;
                    const isSelected = qty > 0;
                    return (
                      <div
                        key={product.id}
                        className={`rounded-2xl border p-3 flex items-center gap-3 transition ${
                          !product.inStock
                            ? 'bg-zinc-50 border-zinc-200 opacity-60'
                            : isSelected
                            ? 'bg-emerald-50/50 border-[#0C831F] ring-1 ring-emerald-500/20'
                            : 'bg-white border-zinc-200 hover:border-yellow-400'
                        }`}
                      >
                        <img
                          src={product.image}
                          alt={product.name}
                          className="w-14 h-14 rounded-xl object-cover shrink-0 bg-zinc-100"
                        />
                        <div className="flex-1 min-w-0">
                          <h3 className="text-xs font-bold text-zinc-900 line-clamp-2 leading-snug">
                            {product.name}
                          </h3>
                          <div className="text-[10px] text-zinc-400 font-semibold mt-0.5">
                            {product.weight}
                          </div>
                          <div className="flex items-center justify-between mt-1.5">
                            <span className="text-xs font-black text-zinc-900">
                              ₹{product.price}
                            </span>

                            {!product.inStock ? (
                              <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded">
                                Out of Stock
                              </span>
                            ) : qty > 0 ? (
                              <div className="flex items-center bg-[#0C831F] text-white rounded-lg px-1 py-0.5">
                                <button
                                  onClick={() => updateProductQty(product, -1)}
                                  className="p-0.5 hover:bg-emerald-800 rounded cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="text-xs font-black px-2">
                                  {qty}
                                </span>
                                <button
                                  onClick={() => updateProductQty(product, 1)}
                                  className="p-0.5 hover:bg-emerald-800 rounded cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => updateProductQty(product, 1)}
                                className="text-[11px] font-black text-[#0C831F] bg-emerald-50 hover:bg-[#0C831F] hover:text-white border border-[#0C831F] px-2.5 py-1 rounded-lg transition cursor-pointer"
                              >
                                + ADD
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Step 2: Custom Date Range & Frequency */}
              <section className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-6 shadow-2xs space-y-5">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-wider text-[#0C831F]">
                    Step 2 of 3
                  </div>
                  <h2 className="text-lg font-black text-zinc-900">
                    Custom Date Range &amp; Delivery Slot
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Pick a 10-day, 15-day, 30-day schedule or set any custom start &amp; end date.
                  </p>
                </div>

                {/* Preset Duration Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {[7, 10, 15, 30].map((days) => {
                    const isMatch = totalRangeDays === days;
                    return (
                      <button
                        key={days}
                        onClick={() => applyPresetDuration(days)}
                        className={`px-4 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                          isMatch
                            ? 'bg-[#F8CB46] text-black border-yellow-500 shadow-2xs'
                            : 'bg-zinc-50 hover:bg-zinc-100 text-zinc-700 border-zinc-200'
                        }`}
                      >
                        {days} Days Plan
                      </button>
                    );
                  })}
                </div>

                {/* Start & End Date Pickers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-1.5">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      min={tomorrowISO}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStartDate(val);
                        if (val > endDate) {
                          setEndDate(addDaysISO(val, 9));
                        }
                      }}
                      className="w-full px-3.5 py-2.5 text-sm font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-1.5">
                      End Date ({totalRangeDays} days selected)
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      min={startDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F]"
                    />
                  </div>
                </div>

                {/* Frequency */}
                <div>
                  <label className="text-xs font-bold text-zinc-700 block mb-2">
                    Delivery Frequency
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(Object.keys(FREQUENCY_LABELS) as SubscriptionFrequency[]).map(
                      (freq) => {
                        const active = frequency === freq;
                        return (
                          <button
                            key={freq}
                            onClick={() => setFrequency(freq)}
                            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                              active
                                ? 'bg-emerald-50 border-[#0C831F] ring-1 ring-emerald-500/20'
                                : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100'
                            }`}
                          >
                            <div className="text-xs font-black text-zinc-900">
                              {FREQUENCY_LABELS[freq].label}
                            </div>
                            <div className="text-[10px] text-zinc-500 mt-0.5">
                              {FREQUENCY_LABELS[freq].hint}
                            </div>
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Slot & Drop Preference */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-2">
                      Early-Morning Slot
                    </label>
                    <div className="space-y-2">
                      {DELIVERY_SLOTS.map((slot) => (
                        <button
                          key={slot}
                          onClick={() => setDeliverySlot(slot)}
                          className={`w-full px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-between transition cursor-pointer ${
                            deliverySlot === slot
                              ? 'bg-emerald-50 border-[#0C831F] text-emerald-900'
                              : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{slot}</span>
                          </span>
                          {deliverySlot === slot && (
                            <Check className="w-4 h-4 text-[#0C831F]" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-2">
                      Doorstep Drop Preference
                    </label>
                    <div className="space-y-2">
                      {(
                        [
                          { id: 'silent_drop', icon: <VolumeX className="w-3.5 h-3.5" /> },
                          { id: 'ring_bell', icon: <Bell className="w-3.5 h-3.5" /> },
                          { id: 'hand_over', icon: <Hand className="w-3.5 h-3.5" /> },
                        ] as { id: DropPreference; icon: React.ReactNode }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => setDropPreference(opt.id)}
                          className={`w-full px-3.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                            dropPreference === opt.id
                              ? 'bg-emerald-50 border-[#0C831F] text-emerald-900'
                              : 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="flex items-center gap-2">
                              {opt.icon}
                              <span>{DROP_LABELS[opt.id].label}</span>
                            </span>
                            {dropPreference === opt.id && (
                              <Check className="w-4 h-4 text-[#0C831F]" />
                            )}
                          </div>
                          <div className="text-[10px] text-zinc-500 pl-5 mt-0.5">
                            {DROP_LABELS[opt.id].desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              {/* Step 3: Interactive Calendar Tile Grid (Cancel / Skip Specific Dates) */}
              <section className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#0C831F]">
                      Step 3 of 3
                    </div>
                    <h2 className="text-lg font-black text-zinc-900">
                      Cancel or Skip Specific Dates
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Click any date below to cancel delivery for that morning. Cancelled dates are billed <strong>₹0</strong>.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={skipSundays}
                      className="text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      Skip Sundays
                    </button>
                    <button
                      onClick={skipWeekends}
                      className="text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      Skip Weekends
                    </button>
                    <button
                      onClick={resumeAllBuilderDates}
                      className="text-[11px] font-bold bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border border-zinc-200 px-2.5 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Resume All</span>
                    </button>
                  </div>
                </div>

                {/* Vacation Range Skip Helper */}
                <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-900 shrink-0">
                    <Plane className="w-4 h-4 text-sky-600" />
                    <span>Away / Vacation?</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 flex-1">
                    <input
                      type="date"
                      value={vacationStart}
                      min={startDate}
                      max={endDate}
                      onChange={(e) => setVacationStart(e.target.value)}
                      className="px-2.5 py-1 text-xs font-semibold bg-white border border-sky-200 rounded-lg"
                    />
                    <span className="text-xs text-sky-700">to</span>
                    <input
                      type="date"
                      value={vacationEnd}
                      min={vacationStart || startDate}
                      max={endDate}
                      onChange={(e) => setVacationEnd(e.target.value)}
                      className="px-2.5 py-1 text-xs font-semibold bg-white border border-sky-200 rounded-lg"
                    />
                    <button
                      onClick={applyVacationSkip}
                      className="text-[11px] font-black bg-sky-700 hover:bg-sky-800 text-white px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      Pause Range
                    </button>
                  </div>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-zinc-600">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
                    Active Morning Delivery ({activeDatesCount})
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-rose-400 inline-block" />
                    Skipped / Cancelled — ₹0 ({validSkippedDates.length})
                  </span>
                </div>

                {/* Interactive Date Grid */}
                {scheduledDates.length === 0 ? (
                  <div className="text-xs text-zinc-500 bg-zinc-50 p-6 rounded-2xl text-center">
                    No delivery dates match your current range and frequency.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2">
                    {scheduledDates.map((iso) => {
                      const parts = getDayParts(iso);
                      const isSkipped = skippedSet.has(iso);
                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => toggleSkipDate(iso)}
                          className={`p-2.5 rounded-xl border text-center transition cursor-pointer group ${
                            isSkipped
                              ? 'bg-rose-50 border-rose-300 text-rose-700'
                              : 'bg-emerald-50/70 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                          }`}
                          title={
                            isSkipped
                              ? 'Click to restore delivery on this date'
                              : 'Click to cancel/skip delivery on this date'
                          }
                        >
                          <div className="text-[10px] font-bold uppercase opacity-75">
                            {parts.weekday}
                          </div>
                          <div
                            className={`text-lg font-black leading-tight ${
                              isSkipped ? 'line-through opacity-75' : ''
                            }`}
                          >
                            {parts.day}
                          </div>
                          <div className="text-[10px] font-semibold">
                            {parts.month}
                          </div>
                          <div
                            className={`mt-1 text-[9px] font-black uppercase rounded py-0.5 ${
                              isSkipped
                                ? 'bg-rose-600 text-white'
                                : 'bg-[#0C831F] text-white'
                            }`}
                          >
                            {isSkipped ? 'Skip (₹0)' : `₹${dailyAmount}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Right Sticky Summary & Checkout Column */}
            <aside className="lg:col-span-4 lg:sticky lg:top-[122px] space-y-4">
              <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm overflow-hidden">
                <div className="bg-[#1C1C1C] text-white px-5 py-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Live Schedule Summary
                  </div>
                  <h3 className="font-black text-base mt-0.5 truncate">
                    {planName || 'Daily Morning Plan'}
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {startDate && endDate
                      ? `${formatShortDate(startDate)} → ${formatShortDate(endDate)} (${deliverySlot})`
                      : deliverySlot}
                  </p>
                </div>

                <div className="p-5 space-y-4">
                  {/* Selected Basket */}
                  <div>
                    <div className="text-[11px] font-bold uppercase text-zinc-400 mb-2">
                      Daily Morning Basket ({selectedItems.length})
                    </div>
                    {selectedItems.length === 0 ? (
                      <div className="text-xs text-zinc-500 bg-zinc-50 p-3 rounded-xl">
                        Select milk, bread, or biscuits from Step 1.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {selectedItems.map(({ product, quantity }) => (
                          <div
                            key={product.id}
                            className="flex items-center justify-between text-xs gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-zinc-900 truncate">
                                {quantity}× {product.name}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                {product.weight}
                              </div>
                            </div>
                            <span className="font-black text-zinc-900 shrink-0">
                              ₹{product.price * quantity}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Billing Mode Toggle */}
                  <div className="pt-3 border-t border-zinc-100 space-y-2">
                    <div className="text-[11px] font-bold uppercase text-zinc-400">
                      Payment Frequency
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setBillingMode('daily')}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          billingMode === 'daily'
                            ? 'bg-emerald-50 border-[#0C831F] ring-1 ring-emerald-500/20'
                            : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="text-xs font-black text-zinc-900">
                          Daily Basis
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          Auto-pay ₹{dailyAmount}/day
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillingMode('prepaid')}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          billingMode === 'prepaid'
                            ? 'bg-emerald-50 border-[#0C831F] ring-1 ring-emerald-500/20'
                            : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="text-xs font-black text-zinc-900">
                          Prepaid Plan
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          One-time ₹{totalPlanAmount}
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Numbers Breakdown */}
                  <div className="pt-3 border-t border-zinc-100 space-y-1.5 text-xs">
                    <div className="flex justify-between text-zinc-600">
                      <span>Daily Basket Rate</span>
                      <span className="font-bold text-zinc-900">₹{dailyAmount} / day</span>
                    </div>
                    <div className="flex justify-between text-zinc-600">
                      <span>Active Deliveries</span>
                      <span className="font-bold text-emerald-700">
                        {activeDatesCount} of {scheduledDates.length} days
                      </span>
                    </div>
                    {validSkippedDates.length > 0 && (
                      <div className="flex justify-between text-rose-600">
                        <span>Skipped Days ({validSkippedDates.length})</span>
                        <span className="font-bold">-₹{skippedSavings}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-zinc-600">
                      <span>Early-Morning Delivery</span>
                      <span className="font-bold text-[#0C831F]">FREE</span>
                    </div>
                    <div className="flex justify-between text-zinc-600 pt-1.5 border-t border-zinc-100">
                      <span>Est. {activeDatesCount}-Day Total</span>
                      <span className="font-black text-zinc-900">₹{totalPlanAmount}</span>
                    </div>
                    <div className="flex justify-between items-baseline pt-2 border-t border-zinc-200">
                      <span className="font-black text-sm text-zinc-900">
                        {billingMode === 'daily' ? 'Due Today (Day 1)' : 'Total Payable Now'}
                      </span>
                      <span className="font-black text-xl text-[#0C831F]">
                        ₹{payableNow}
                      </span>
                    </div>
                  </div>

                  {/* Accepted Mock Methods */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-bold text-zinc-600">
                    <span className="bg-zinc-100 px-2 py-1 rounded flex items-center gap-1">
                      <Smartphone className="w-3 h-3 text-emerald-700" /> UPI
                    </span>
                    <span className="bg-zinc-100 px-2 py-1 rounded flex items-center gap-1">
                      <CreditCard className="w-3 h-3 text-blue-700" /> Debit
                    </span>
                    <span className="bg-zinc-100 px-2 py-1 rounded flex items-center gap-1">
                      <CreditCard className="w-3 h-3 text-purple-700" /> Credit
                    </span>
                    <span className="bg-zinc-100 px-2 py-1 rounded flex items-center gap-1">
                      <Building2 className="w-3 h-3 text-amber-700" /> Net Banking
                    </span>
                  </div>

                  <button
                    onClick={handleOpenCheckout}
                    className="w-full bg-[#0C831F] hover:bg-[#0A6B1A] text-white font-black text-sm py-3.5 rounded-2xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>
                      {user
                        ? `Pay ₹${payableNow} & Activate Plan`
                        : 'Login & Activate Daily Plan'}
                    </span>
                    <ChevronRight className="w-4 h-4 text-yellow-300" />
                  </button>

                  <div className="flex items-center justify-center gap-1.5 text-[10px] text-zinc-400 text-center">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0C831F] shrink-0" />
                    <span>Cancel or skip any morning before 11:00 PM at ₹0 fee</span>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* ==================== TAB 2: MY ACTIVE PLANS ==================== */}
        {activeTab === 'plans' && (
          <div className="space-y-4">
            {!user ? (
              <div className="bg-white rounded-3xl border border-zinc-200 p-10 text-center space-y-3">
                <UserIcon className="w-10 h-10 text-zinc-300 mx-auto" />
                <h3 className="font-black text-base text-zinc-900">
                  Login to view your daily subscriptions
                </h3>
                <p className="text-xs text-zinc-500 max-w-md mx-auto">
                  Your morning plans, skipped dates, and daily payment ledger are stored per phone number inside Redis.
                </p>
                <button
                  onClick={openAuthModal}
                  className="bg-[#0C831F] hover:bg-[#0A6B1A] text-white text-xs font-black px-6 py-2.5 rounded-xl cursor-pointer"
                >
                  Login with Phone Number
                </button>
              </div>
            ) : isLoadingSubs ? (
              <div className="bg-white rounded-3xl border border-zinc-200 p-10 text-center text-xs text-zinc-500">
                Loading your daily subscriptions from Redis...
              </div>
            ) : subscriptions.length === 0 ? (
              <div className="bg-white rounded-3xl border border-zinc-200 p-10 text-center space-y-3">
                <CalendarOff className="w-10 h-10 text-zinc-300 mx-auto" />
                <h3 className="font-black text-base text-zinc-900">
                  No daily morning plans yet
                </h3>
                <p className="text-xs text-zinc-500 max-w-md mx-auto">
                  Create your first milk, bread &amp; biscuit morning schedule for 10 or 15 days in under 30 seconds.
                </p>
                <button
                  onClick={() => setActiveTab('schedule')}
                  className="bg-[#0C831F] hover:bg-[#0A6B1A] text-white text-xs font-black px-6 py-2.5 rounded-xl cursor-pointer"
                >
                  Schedule First Plan
                </button>
              </div>
            ) : (
              subscriptions.map((sub) => {
                const isBusy = busySubId === sub.id;
                const isPaused = sub.status === 'paused';
                const isCancelled = sub.status === 'cancelled';

                return (
                  <div
                    key={sub.id}
                    className="bg-white rounded-3xl border border-zinc-200 shadow-2xs overflow-hidden"
                  >
                    {/* Header */}
                    <div className="p-5 border-b border-zinc-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-black text-zinc-900">
                            {sub.planName}
                          </h3>
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                              sub.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : sub.status === 'paused'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {sub.status}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded">
                            {sub.id}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500">
                          {formatShortDate(sub.startDate)} → {formatShortDate(sub.endDate)} •{' '}
                          <strong>{sub.deliverySlot}</strong> •{' '}
                          {DROP_LABELS[sub.dropPreference]?.label} •{' '}
                          {sub.billingMode === 'daily'
                            ? 'Daily Basis Billing'
                            : 'Prepaid Plan'}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Paid via <strong>{sub.paymentMethodLabel}</strong> • Paid so far:{' '}
                          <strong className="text-zinc-800">₹{sub.amountPaidSoFar}</strong> / Est. ₹
                          {sub.totalEstimatedAmount}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          disabled={isBusy || isCancelled}
                          onClick={() =>
                            patchSubscription(
                              sub.id,
                              {
                                action: 'toggle_skip_date',
                                date: sub.scheduledDates.find(
                                  (d) => d >= tomorrowISO && !sub.skippedDates.includes(d)
                                ) || tomorrowISO,
                              },
                              'Skipped next upcoming delivery date'
                            )
                          }
                          className="text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-3 py-1.5 rounded-xl transition disabled:opacity-50 cursor-pointer"
                        >
                          Skip Next Day
                        </button>

                        {!isCancelled && (
                          <button
                            disabled={isBusy}
                            onClick={() =>
                              patchSubscription(
                                sub.id,
                                {
                                  action: 'set_status',
                                  status: isPaused ? 'active' : 'paused',
                                },
                                isPaused ? 'Subscription resumed' : 'Subscription paused'
                              )
                            }
                            className="text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl flex items-center gap-1 transition disabled:opacity-50 cursor-pointer"
                          >
                            {isPaused ? (
                              <>
                                <Play className="w-3.5 h-3.5" /> Resume
                              </>
                            ) : (
                              <>
                                <Pause className="w-3.5 h-3.5" /> Pause Plan
                              </>
                            )}
                          </button>
                        )}

                        <button
                          disabled={isBusy || isCancelled}
                          onClick={() =>
                            patchSubscription(
                              sub.id,
                              { action: 'resume_all_dates' },
                              'All skipped dates restored'
                            )
                          }
                          className="text-xs font-bold bg-zinc-100 hover:bg-zinc-200 text-zinc-700 px-3 py-1.5 rounded-xl flex items-center gap-1 transition disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore Days
                        </button>
                      </div>
                    </div>

                    {/* Items strip */}
                    <div className="px-5 py-3 bg-zinc-50 border-b border-zinc-100 flex flex-wrap gap-2">
                      {sub.items.map(({ product, quantity }) => (
                        <span
                          key={product.id}
                          className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 rounded-full px-3 py-1 text-xs font-bold text-zinc-800"
                        >
                          <span>
                            {quantity}× {product.name}
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            (₹{product.price * quantity})
                          </span>
                        </span>
                      ))}
                      <span className="ml-auto text-xs font-black text-[#0C831F] self-center">
                        ₹{sub.dailyAmount} / morning
                      </span>
                    </div>

                    {/* Per-Date Cancel / Skip / Pay Grid */}
                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-zinc-900">
                          Manage Individual Dates &amp; Daily Payments
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {sub.activeDaysCount} active • {sub.skippedDates.length} skipped
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5">
                        {sub.dailyLedger.map((entry) => {
                          const parts = getDayParts(entry.date);
                          const isSkipped =
                            entry.status === 'skipped' || entry.status === 'refunded';
                          const isPaid = entry.status === 'paid';
                          const isDayPaused = entry.status === 'paused';

                          return (
                            <div
                              key={entry.date}
                              className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 text-center ${
                                isSkipped
                                  ? 'bg-rose-50/70 border-rose-200'
                                  : isPaid
                                  ? 'bg-emerald-50/70 border-emerald-300'
                                  : isDayPaused
                                  ? 'bg-amber-50/70 border-amber-200'
                                  : 'bg-white border-zinc-200'
                              }`}
                            >
                              <div>
                                <div className="text-[10px] font-bold uppercase text-zinc-500">
                                  {parts.weekday}
                                </div>
                                <div
                                  className={`text-base font-black text-zinc-900 ${
                                    isSkipped ? 'line-through text-rose-700' : ''
                                  }`}
                                >
                                  {parts.day} {parts.month}
                                </div>
                                <div
                                  className={`text-[10px] font-black uppercase mt-0.5 ${
                                    isPaid
                                      ? 'text-emerald-700'
                                      : entry.status === 'refunded'
                                      ? 'text-sky-700'
                                      : isSkipped
                                      ? 'text-rose-600'
                                      : isDayPaused
                                      ? 'text-amber-700'
                                      : 'text-zinc-500'
                                  }`}
                                >
                                  {isPaid
                                    ? `PAID ₹${entry.amount}`
                                    : entry.status === 'refunded'
                                    ? 'REFUNDED'
                                    : isSkipped
                                    ? 'SKIPPED ₹0'
                                    : isDayPaused
                                    ? 'PAUSED'
                                    : `DUE ₹${entry.amount}`}
                                </div>
                              </div>

                              {!isCancelled && (
                                <div className="flex flex-col gap-1">
                                  {entry.status === 'scheduled' && (
                                    <button
                                      onClick={() => {
                                        setPayingSingleDay({
                                          subId: sub.id,
                                          date: entry.date,
                                          amount: entry.amount,
                                          planName: sub.planName,
                                        });
                                        setIsPaymentModalOpen(true);
                                      }}
                                      className="text-[10px] font-black bg-[#0C831F] hover:bg-[#0A6B1A] text-white py-1 rounded-lg transition cursor-pointer"
                                    >
                                      Pay Day
                                    </button>
                                  )}
                                  <button
                                    disabled={isBusy}
                                    onClick={() =>
                                      patchSubscription(
                                        sub.id,
                                        { action: 'toggle_skip_date', date: entry.date },
                                        isSkipped
                                          ? `Restored ${formatShortDate(entry.date)}`
                                          : `Cancelled ${formatShortDate(entry.date)} (₹0)`
                                      )
                                    }
                                    className={`text-[10px] font-bold py-1 rounded-lg border transition cursor-pointer ${
                                      isSkipped
                                        ? 'bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                                        : 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50'
                                    }`}
                                  >
                                    {isSkipped ? 'Restore' : 'Cancel Day'}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ==================== TAB 3: PAYMENT LEDGER ==================== */}
        {activeTab === 'ledger' && (
          <div className="bg-white rounded-3xl border border-zinc-200 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-zinc-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-zinc-900">
                  Daily Payment &amp; Refund Ledger
                </h2>
                <p className="text-xs text-zinc-500">
                  Mocked transaction history covering UPI, Web/Debit Cards, Credit Cards, and Net Banking.
                </p>
              </div>
              <Wallet className="w-5 h-5 text-[#0C831F]" />
            </div>

            {allPayments.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-500">
                No transactions yet. Activate a Daily Morning Plan to view daily payment entries and receipts here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wider border-b border-zinc-200">
                    <tr>
                      <th className="px-5 py-3">Transaction ID</th>
                      <th className="px-5 py-3">Plan</th>
                      <th className="px-5 py-3">Payment Method</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Details</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {allPayments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-zinc-50/70">
                        <td className="px-5 py-3 font-mono font-bold text-zinc-800 whitespace-nowrap">
                          {pay.transactionId}
                        </td>
                        <td className="px-5 py-3 font-semibold text-zinc-800">
                          {pay.planName}
                        </td>
                        <td className="px-5 py-3 text-zinc-600 whitespace-nowrap">
                          {pay.methodLabel}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full whitespace-nowrap ${
                              pay.status === 'refunded'
                                ? 'bg-sky-100 text-sky-800'
                                : pay.status === 'mandate_active'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {pay.status === 'mandate_active'
                              ? 'Autopay Active'
                              : pay.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-zinc-500 max-w-xs">
                          {pay.note}
                        </td>
                        <td
                          className={`px-5 py-3 text-right font-black whitespace-nowrap ${
                            pay.status === 'refunded'
                              ? 'text-sky-700'
                              : 'text-zinc-900'
                          }`}
                        >
                          {pay.status === 'refunded' ? '+' : ''}₹{pay.amount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: SMART IDEAS ==================== */}
        {activeTab === 'ideas' && (
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950">
                <strong className="block text-sm mb-0.5">
                  Next-Level Ideas for Your Daily Morning Feature
                </strong>
                Here are real-world product enhancements inspired by top Indian early-morning platforms (MilkBasket, BB Daily, Country Delight) that connect cleanly with your upcoming Blinkit Store Ops Dashboard.
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {INNOVATION_IDEAS.map((idea, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-zinc-200 p-5 space-y-2 hover:border-yellow-400 transition shadow-2xs"
                >
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-[#0C831F] px-2 py-0.5 rounded-full">
                    {idea.tag}
                  </span>
                  <h3 className="font-black text-sm text-zinc-900">{idea.title}</h3>
                  <p className="text-xs text-zinc-600 leading-relaxed">{idea.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <AuthModal />
      <RedisInspector isOpen={isRedisOpen} onClose={() => setIsRedisOpen(false)} />
      <DailyPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPayingSingleDay(null);
        }}
        title={
          payingSingleDay
            ? `Pay Morning Bill (${formatShortDate(payingSingleDay.date)})`
            : 'Blinkit Daily Checkout'
        }
        subtitle={
          payingSingleDay
            ? `${payingSingleDay.planName} • Daily settlement`
            : `${planName} • ${activeDatesCount} active deliveries`
        }
        amount={payingSingleDay ? payingSingleDay.amount : payableNow}
        billingMode={payingSingleDay ? 'daily' : billingMode}
        dailyAmount={payingSingleDay ? payingSingleDay.amount : dailyAmount}
        activeDaysCount={payingSingleDay ? 1 : activeDatesCount}
        onConfirmPayment={handleConfirmPayment}
      />
    </div>
  );
}
