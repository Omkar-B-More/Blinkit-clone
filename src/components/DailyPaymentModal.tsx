'use client';

import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  Smartphone,
  CreditCard,
  Building2,
  CheckCircle2,
  Lock,
  Loader2,
  Sparkles,
  Copy,
  Check,
  ArrowRight,
  CalendarClock,
  Info,
} from 'lucide-react';
import { BillingMode, PaymentMethodType } from '@/types';

interface DailyPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  amount: number;
  billingMode: BillingMode;
  dailyAmount: number;
  activeDaysCount: number;
  onConfirmPayment: (payload: {
    method: PaymentMethodType;
    methodLabel: string;
  }) => Promise<{ transactionId?: string; success: boolean; error?: string }>;
}

const UPI_APPS = [
  { id: 'gpay', name: 'Google Pay', handle: '@okaxis', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { id: 'phonepe', name: 'PhonePe', handle: '@ybl', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { id: 'paytm', name: 'Paytm', handle: '@paytm', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  { id: 'bhim', name: 'BHIM UPI', handle: '@upi', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
];

const BANKS = [
  { id: 'hdfc', name: 'HDFC Bank', short: 'HDFC' },
  { id: 'icici', name: 'ICICI Bank', short: 'ICICI' },
  { id: 'sbi', name: 'State Bank of India', short: 'SBI' },
  { id: 'axis', name: 'Axis Bank', short: 'AXIS' },
  { id: 'kotak', name: 'Kotak Mahindra', short: 'KOTAK' },
  { id: 'pnb', name: 'Punjab National Bank', short: 'PNB' },
];

function detectCardNetwork(num: string): string {
  const digits = num.replace(/\D/g, '');
  if (digits.startsWith('4')) return 'VISA';
  if (/^5[1-5]/.test(digits)) return 'MASTERCARD';
  if (digits.startsWith('6') || digits.startsWith('81')) return 'RuPay';
  if (digits.startsWith('34') || digits.startsWith('37')) return 'AMEX';
  return 'CARD';
}

function formatCardNumber(value: string): string {
  return value
    .replace(/\D/g, '')
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return digits;
}

export default function DailyPaymentModal({
  isOpen,
  onClose,
  title,
  subtitle,
  amount,
  billingMode,
  dailyAmount,
  activeDaysCount,
  onConfirmPayment,
}: DailyPaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethodType>('upi');
  const [selectedUpiApp, setSelectedUpiApp] = useState('gpay');
  const [upiId, setUpiId] = useState('customer@okaxis');
  const [upiVerified, setUpiVerified] = useState(true);

  const [cardNumber, setCardNumber] = useState('4532 8910 2234 5678');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('08/29');
  const [cardCvv, setCardCvv] = useState('418');

  const [selectedBank, setSelectedBank] = useState('hdfc');
  const [otherBank, setOtherBank] = useState('');

  const [phase, setPhase] = useState<'form' | 'processing' | 'success'>('form');
  const [processingText, setProcessingText] = useState('Connecting to secure mock gateway...');
  const [errorMsg, setErrorMsg] = useState('');
  const [txnId, setTxnId] = useState('');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setPhase('form');
    setErrorMsg('');
    setCopied(false);
    onClose();
  };

  const handleSelectUpiApp = (appId: string, handle: string) => {
    setSelectedUpiApp(appId);
    const localPart = upiId.split('@')[0] || 'customer';
    setUpiId(`${localPart}${handle}`);
    setUpiVerified(true);
    setErrorMsg('');
  };

  const handlePay = async () => {
    setErrorMsg('');

    let methodLabel = 'UPI AutoPay';
    if (method === 'upi') {
      if (!upiId.includes('@') || upiId.length < 5) {
        setErrorMsg('Please enter a valid UPI ID (e.g. yourname@okaxis)');
        return;
      }
      const appName = UPI_APPS.find((a) => a.id === selectedUpiApp)?.name || 'UPI';
      methodLabel = `${appName} (${upiId})`;
    } else if (method === 'debit_card' || method === 'credit_card') {
      const digits = cardNumber.replace(/\D/g, '');
      if (digits.length < 12) {
        setErrorMsg('Please enter a valid card number (demo: 4532 8910 2234 5678)');
        return;
      }
      if (cardExpiry.length < 4) {
        setErrorMsg('Please enter expiry date as MM/YY');
        return;
      }
      if (cardCvv.length < 3) {
        setErrorMsg('Please enter a 3-digit CVV');
        return;
      }
      const net = detectCardNetwork(cardNumber);
      const last4 = digits.slice(-4);
      methodLabel = `${method === 'debit_card' ? 'Debit Card' : 'Credit Card'} (${net} •••• ${last4})`;
    } else if (method === 'net_banking') {
      const bankName =
        otherBank || BANKS.find((b) => b.id === selectedBank)?.name || 'HDFC Bank';
      methodLabel = `${bankName} Net Banking`;
    }

    setPhase('processing');
    setProcessingText('Verifying payment credentials (Mock Gateway)...');
    await new Promise((r) => setTimeout(r, 700));
    setProcessingText(
      billingMode === 'daily'
        ? 'Activating daily morning ₹0-on-skip auto-pay mandate...'
        : 'Confirming prepaid morning subscription payment...'
    );
    await new Promise((r) => setTimeout(r, 800));

    const result = await onConfirmPayment({ method, methodLabel });
    if (!result.success) {
      setPhase('form');
      setErrorMsg(result.error || 'Payment could not be completed. Please try again.');
      return;
    }

    setTxnId(result.transactionId || `TXN_BLK_${Date.now().toString().slice(-6)}`);
    setPhase('success');
  };

  const handleCopyTxn = () => {
    if (!txnId) return;
    navigator.clipboard?.writeText(txnId).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const cardNetwork = detectCardNetwork(cardNumber);

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-zinc-200 my-6 animate-in zoom-in-95 duration-200">
        {/* Top Gateway Header */}
        <div className="bg-[#1C1C1C] text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8CB46] text-black flex items-center justify-center font-black text-lg">
              b
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm sm:text-base">{title}</h3>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded-full">
                  Mock Sandbox
                </span>
              </div>
              <p className="text-xs text-zinc-400">{subtitle}</p>
            </div>
          </div>
          <button
            onClick={resetAndClose}
            className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Demo Notice Strip */}
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center gap-2 text-[11px] text-amber-900">
          <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>
            <strong>Simulated Payment Environment:</strong> No real money will be debited. Pre-filled demo credentials work directly for testing.
          </span>
        </div>

        {phase === 'processing' && (
          <div className="p-14 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-[#0C831F] animate-spin" />
            </div>
            <div>
              <h4 className="font-black text-lg text-zinc-900">Processing ₹{amount}</h4>
              <p className="text-xs text-zinc-500 mt-1">{processingText}</p>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Lock className="w-3.5 h-3.5" />
              <span>256-bit TLS Encrypted Mock Channel</span>
            </div>
          </div>
        )}

        {phase === 'success' && (
          <div className="p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#0C831F] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h4 className="text-2xl font-black text-zinc-900">
                {billingMode === 'daily'
                  ? 'Daily Plan Activated!'
                  : 'Payment Successful!'}
              </h4>
              <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                {billingMode === 'daily'
                  ? `₹${amount} authorized for Day 1. Upcoming active mornings (${activeDaysCount - 1} left) auto-bill daily at ₹${dailyAmount}/day — skipped dates are always ₹0.`
                  : `₹${amount} received for ${activeDaysCount} scheduled early-morning deliveries. Any date you cancel later auto-refunds instantly.`}
              </p>
            </div>

            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 max-w-md mx-auto text-left space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Transaction Ref</span>
                <button
                  onClick={handleCopyTxn}
                  className="font-mono font-bold text-zinc-900 flex items-center gap-1.5 hover:text-[#0C831F] cursor-pointer"
                >
                  <span>{txnId}</span>
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Amount Charged Now</span>
                <span className="font-black text-zinc-900">₹{amount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Billing Model</span>
                <span className="font-bold text-emerald-700">
                  {billingMode === 'daily' ? 'Daily Auto-Pay (Per Morning)' : 'Prepaid Plan'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Status</span>
                <span className="font-bold text-[#0C831F]">Saved to Redis DB ✓</span>
              </div>
            </div>

            <button
              onClick={resetAndClose}
              className="bg-[#0C831F] hover:bg-[#0A6B1A] text-white font-black text-sm px-8 py-3 rounded-xl shadow-md transition cursor-pointer"
            >
              View Active Plans & Daily Ledger
            </button>
          </div>
        )}

        {phase === 'form' && (
          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Left Method Selector */}
            <div className="md:col-span-4 bg-zinc-50 border-b md:border-b-0 md:border-r border-zinc-200 p-4 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-2 mb-2">
                Select Payment Method
              </div>

              {[
                {
                  id: 'upi' as PaymentMethodType,
                  label: 'UPI / AutoPay',
                  sub: 'GPay, PhonePe, Paytm',
                  icon: <Smartphone className="w-4 h-4" />,
                  badge: 'Instant',
                },
                {
                  id: 'debit_card' as PaymentMethodType,
                  label: 'Web / Debit Card',
                  sub: 'Visa, RuPay, Maestro',
                  icon: <CreditCard className="w-4 h-4" />,
                },
                {
                  id: 'credit_card' as PaymentMethodType,
                  label: 'Credit Card',
                  sub: 'HDFC, ICICI, SBI, Amex',
                  icon: <CreditCard className="w-4 h-4" />,
                },
                {
                  id: 'net_banking' as PaymentMethodType,
                  label: 'Net Banking',
                  sub: 'All Indian banks',
                  icon: <Building2 className="w-4 h-4" />,
                },
              ].map((item) => {
                const active = method === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMethod(item.id);
                      setErrorMsg('');
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition flex items-start gap-2.5 cursor-pointer ${
                      active
                        ? 'bg-white border-[#0C831F] ring-2 ring-emerald-500/20 shadow-xs'
                        : 'bg-transparent border-transparent hover:bg-white/70 hover:border-zinc-200'
                    }`}
                  >
                    <div
                      className={`p-1.5 rounded-lg mt-0.5 ${
                        active
                          ? 'bg-emerald-50 text-[#0C831F]'
                          : 'bg-zinc-200/70 text-zinc-600'
                      }`}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-black text-zinc-900">
                          {item.label}
                        </span>
                        {item.badge && (
                          <span className="text-[9px] font-black uppercase bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-500 block">
                        {item.sub}
                      </span>
                    </div>
                  </button>
                );
              })}

              {/* Daily Summary Pill */}
              <div className="mt-4 p-3 rounded-xl bg-white border border-zinc-200 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-500">
                  <CalendarClock className="w-3.5 h-3.5 text-[#0C831F]" />
                  <span>Payable Now</span>
                </div>
                <div className="text-2xl font-black text-zinc-900">₹{amount}</div>
                <p className="text-[10px] text-zinc-500 leading-snug">
                  {billingMode === 'daily'
                    ? `Day 1 of ${activeDaysCount} active days. Auto-debits ₹${dailyAmount}/day only on delivered mornings.`
                    : `Full prepaid coverage for ${activeDaysCount} active mornings (FREE delivery).`}
                </p>
              </div>
            </div>

            {/* Right Method Form */}
            <div className="md:col-span-8 p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                {method === 'upi' && (
                  <>
                    <div>
                      <h4 className="font-black text-sm text-zinc-900">
                        Pay using UPI {billingMode === 'daily' && 'AutoPay Mandate'}
                      </h4>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Choose an app or enter any valid UPI ID for instant verification.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {UPI_APPS.map((app) => {
                        const selected = selectedUpiApp === app.id;
                        return (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => handleSelectUpiApp(app.id, app.handle)}
                            className={`p-2.5 rounded-xl border text-center text-xs font-bold transition cursor-pointer ${
                              selected
                                ? `${app.color} ring-2 ring-current/20`
                                : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-300'
                            }`}
                          >
                            {app.name}
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <label className="text-xs font-bold text-zinc-700 block mb-1">
                        Enter UPI ID
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={upiId}
                          onChange={(e) => {
                            setUpiId(e.target.value);
                            setUpiVerified(false);
                          }}
                          placeholder="yourname@okaxis"
                          className="flex-1 px-3 py-2.5 text-sm font-semibold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F]"
                        />
                        <button
                          type="button"
                          onClick={() => setUpiVerified(upiId.includes('@'))}
                          className="px-4 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-[#0C831F] text-xs font-black hover:bg-emerald-100 transition cursor-pointer"
                        >
                          {upiVerified ? 'Verified ✓' : 'Verify'}
                        </button>
                      </div>
                    </div>

                    {billingMode === 'daily' && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-[11px] text-emerald-900 flex items-start gap-2">
                        <Sparkles className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5" />
                        <span>
                          <strong>Zero-Charge on Skip:</strong> Even with UPI AutoPay active, any date you cancel before 11:00 PM tonight triggers <strong>₹0 debit</strong>.
                        </span>
                      </div>
                    )}
                  </>
                )}

                {(method === 'debit_card' || method === 'credit_card') && (
                  <>
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-black text-sm text-zinc-900">
                          {method === 'debit_card' ? 'Web / Debit Card Details' : 'Credit Card Details'}
                        </h4>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          Tokenized mock checkout supporting Visa, Mastercard & RuPay.
                        </p>
                      </div>
                      <span className="text-[11px] font-black tracking-widest bg-zinc-900 text-yellow-400 px-2.5 py-1 rounded-md">
                        {cardNetwork}
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="text-xs font-bold text-zinc-700 block mb-1">
                          Card Number
                        </label>
                        <input
                          type="text"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                          placeholder="4532 8910 2234 5678"
                          className="w-full px-3.5 py-2.5 font-mono text-sm font-bold tracking-wider border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F]"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-zinc-700 block mb-1">
                          Cardholder Name
                        </label>
                        <input
                          type="text"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value)}
                          placeholder="Name as printed on card"
                          className="w-full px-3.5 py-2.5 text-sm font-semibold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-bold text-zinc-700 block mb-1">
                            Valid Thru (MM/YY)
                          </label>
                          <input
                            type="text"
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                            placeholder="08/29"
                            className="w-full px-3.5 py-2.5 font-mono text-sm font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F]"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-zinc-700 block mb-1">
                            CVV
                          </label>
                          <input
                            type="password"
                            maxLength={4}
                            value={cardCvv}
                            onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                            placeholder="•••"
                            className="w-full px-3.5 py-2.5 font-mono text-sm font-bold border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F]"
                          />
                        </div>
                      </div>
                    </div>

                    {method === 'credit_card' && billingMode === 'daily' && (
                      <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-2.5 text-[11px] text-zinc-600">
                        RBI-compliant e-mandate simulation: Daily debits are capped at ₹{dailyAmount}/day and can be paused anytime.
                      </div>
                    )}
                  </>
                )}

                {method === 'net_banking' && (
                  <>
                    <div>
                      <h4 className="font-black text-sm text-zinc-900">
                        Net Banking
                      </h4>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        Select your bank for simulated instant authorization.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {BANKS.map((bank) => {
                        const active = selectedBank === bank.id && !otherBank;
                        return (
                          <button
                            key={bank.id}
                            type="button"
                            onClick={() => {
                              setSelectedBank(bank.id);
                              setOtherBank('');
                            }}
                            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                              active
                                ? 'border-[#0C831F] bg-emerald-50 ring-2 ring-emerald-500/20'
                                : 'border-zinc-200 bg-white hover:border-zinc-300'
                            }`}
                          >
                            <div className="text-[10px] font-black text-zinc-400">
                              {bank.short}
                            </div>
                            <div className="text-xs font-bold text-zinc-900 truncate mt-0.5">
                              {bank.name}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <label className="text-xs font-bold text-zinc-700 block mb-1">
                        Or choose another bank
                      </label>
                      <select
                        value={otherBank}
                        onChange={(e) => setOtherBank(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0C831F] bg-white"
                      >
                        <option value="">-- Select other bank --</option>
                        <option value="Bank of Baroda">Bank of Baroda</option>
                        <option value="Canara Bank">Canara Bank</option>
                        <option value="IndusInd Bank">IndusInd Bank</option>
                        <option value="IDFC FIRST Bank">IDFC FIRST Bank</option>
                        <option value="Yes Bank">Yes Bank</option>
                        <option value="Federal Bank">Federal Bank</option>
                      </select>
                    </div>
                  </>
                )}

                {errorMsg && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-2.5 rounded-xl font-medium">
                    {errorMsg}
                  </div>
                )}
              </div>

              {/* Footer Pay Button */}
              <div className="pt-4 border-t border-zinc-100 space-y-2.5">
                <button
                  type="button"
                  onClick={handlePay}
                  className="w-full bg-[#0C831F] hover:bg-[#0A6B1A] text-white py-3.5 px-5 rounded-2xl font-black text-sm flex items-center justify-between shadow-lg transition active:scale-[0.99] cursor-pointer"
                >
                  <span>
                    {billingMode === 'daily'
                      ? `Authorize & Pay Day 1 (₹${amount})`
                      : `Pay ₹${amount} Securely`}
                  </span>
                  <ArrowRight className="w-4 h-4 text-yellow-300" />
                </button>

                <div className="flex items-center justify-center gap-2 text-[10px] text-zinc-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0C831F]" />
                  <span>PCI-DSS Styled Demo • Instant Refund Simulation on Cancelled Dates</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
