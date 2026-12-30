export interface Product {
  id: string;
  name: string;
  category: string;
  weight: string; // e.g., "500 ml", "1 kg", "200 g"
  price: number; // in ₹ (Indian Rupee)
  mrp: number; // Maximum Retail Price
  discountPercentage: number;
  inStock: boolean;
  stockCount: number;
  image: string;
  description: string;
  brand: string;
  shelfLife: string;
  isVeg: boolean;
  rating: number;
  reviewsCount: number;
  keyFeatures?: string[];
  unitType?: string;
  isPrintItem?: boolean;
  isMorningEssential?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface Address {
  id: string;
  label: 'Home' | 'Work' | 'Other';
  flat: string;
  street: string;
  area: string;
  city: string;
  pincode: string;
  landmark?: string;
}

export interface UserProfile {
  id: string;
  phone: string;
  name: string;
  email?: string;
  orderCount: number;
  totalSpent: number;
  addresses: Address[];
  createdAt: string;
  lastActive: string;
}

export type OrderStatus =
  | 'placed'
  | 'packing'
  | 'rider_assigned'
  | 'out_for_delivery'
  | 'delivered';

export interface RiderInfo {
  name: string;
  phone: string;
  rating: number;
  totalDeliveries: number;
  vehicleNumber: string;
  vehicleModel: string;
  photo: string;
  currentLat?: number;
  currentLng?: number;
}

export interface TrackingStep {
  status: OrderStatus;
  title: string;
  description: string;
  timestamp: string;
  completed: boolean;
}

export interface Order {
  id: string;
  userId: string;
  items: CartItem[];
  itemTotal: number;
  deliveryFee: number;
  handlingFee: number;
  rainSurgeFee: number;
  tipAmount: number;
  totalAmount: number;
  status: OrderStatus;
  deliveryAddress: Address;
  deliveryOtp: string;
  darkStoreName: string;
  rider: RiderInfo;
  createdAt: string;
  estimatedDeliveryTimeMinutes: number;
  elapsedSeconds: number;
}

export interface PrintOrderConfig {
  fileName: string;
  pageCount: number;
  isColor: boolean; // false = B&W (₹3/pg), true = Color (₹10/pg)
  isDoubleSided: boolean;
  spiralBinding: boolean; // +₹40
  copies: number;
}

// --- DAILY MORNING SUBSCRIPTION TYPES ---
export type SubscriptionFrequency =
  | 'daily'
  | 'alternate'
  | 'weekdays'
  | 'weekends';

export type DeliverySlot =
  | '5:30 AM – 6:30 AM'
  | '6:00 AM – 7:00 AM'
  | '7:00 AM – 8:00 AM';

export type DropPreference =
  | 'silent_drop'
  | 'ring_bell'
  | 'hand_over';

export type BillingMode = 'daily' | 'prepaid';

export type PaymentMethodType =
  | 'upi'
  | 'debit_card'
  | 'credit_card'
  | 'net_banking';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled' | 'completed';

export type DailyChargeStatus =
  | 'paid'
  | 'scheduled'
  | 'skipped'
  | 'paused'
  | 'refunded';

export interface SubscriptionItem {
  product: Product;
  quantity: number;
}

export interface DailyChargeEntry {
  date: string; // YYYY-MM-DD
  amount: number;
  status: DailyChargeStatus;
  transactionId?: string;
  paidAt?: string;
}

export interface PaymentRecord {
  id: string;
  transactionId: string;
  amount: number;
  method: PaymentMethodType;
  methodLabel: string; // e.g., "UPI (gpay • rahul@okaxis)" or "HDFC Net Banking"
  billingMode: BillingMode;
  status: 'success' | 'mandate_active' | 'refunded';
  timestamp: string;
  note: string;
}

export interface DailySubscription {
  id: string;
  userId: string;
  planName: string;
  items: SubscriptionItem[];
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalRangeDays: number;
  frequency: SubscriptionFrequency;
  scheduledDates: string[]; // YYYY-MM-DD dates matching frequency inside range
  skippedDates: string[]; // YYYY-MM-DD dates manually cancelled/skipped by user
  deliverySlot: DeliverySlot;
  dropPreference: DropPreference;
  deliveryAddress: Address;
  billingMode: BillingMode;
  dailyAmount: number;
  activeDaysCount: number;
  totalEstimatedAmount: number;
  amountPaidSoFar: number;
  paymentMethod: PaymentMethodType;
  paymentMethodLabel: string;
  autopayEnabled: boolean;
  status: SubscriptionStatus;
  payments: PaymentRecord[];
  dailyLedger: DailyChargeEntry[];
  createdAt: string;
  updatedAt: string;
}
