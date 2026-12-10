export type ProductStatus = "ACTIVE" | "HIDDEN" | "OUT_OF_STOCK";
export type InventoryMovementType = "RECEIPT" | "SALE" | "RETURN" | "ADJUSTMENT" | "WRITE_OFF" | "STOCKTAKE" | "SUPPLIER_RETURN";
export type OrderStatus = "NEW" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED" | "REFUNDED" | "ARCHIVED";
export type SaleUnit = "PIECE" | "BLOCK" | "BOX";

export type TenantStatus = "TRIAL" | "ACTIVE" | "PAST_DUE" | "BLOCKED";

export interface Tenant {
  id: string;
  name: string;
  subdomain: string;
  status: TenantStatus;
  planId: string;
  trialEndsAt: string | null;
  telegramChatId: string | null;
  logoUrl: string | null;
  themeColor: string | null;
  themeColorSecondary: string | null;
  description: string | null;
  isVip: boolean;
  inn: string | null;
  companyName: string | null;
  contactPhone: string | null;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  loyaltyEnabled: boolean;
  loyaltyPointsRate: number;
  loyaltyMinRedeem: number;
  minOrderAmount: number;
  paymentMethods: string[];
  deliveryMinDays: number | null;
  deliveryMaxDays: number | null;
  createdAt: string;
}

export interface User {
  id: string;
  tenantId: string | null;
  email: string;
  role: "SUPER_ADMIN" | "OWNER" | "MANAGER" | "CASHIER" | "AGENT";
  name: string;
  phone: string | null;
  emailVerifiedAt: string | null;
}

export interface Category {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface ProductVariant {
  id: string;
  tenantId: string;
  productId: string;
  name: string | null;
  sku: string;
  priceOverride: number | null;
  costPrice: number | null;
  stockQuantity: number;
  lowStockThreshold: number | null;
  supplierId: string | null;
  supplier?: Supplier | null;
}

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  position: number;
}

export interface Product {
  id: string;
  tenantId: string;
  categoryId: string | null;
  category: Category | null;
  name: string;
  description: string | null;
  descriptionRu: string | null;
  descriptionUz: string | null;
  price: number;
  discountPercent: number | null;
  minOrderQuantity: number | null;
  piecesPerBlock: number | null;
  piecesPerBox: number | null;
  brand: string | null;
  color: string | null;
  code: string | null;
  currency: string;
  status: ProductStatus;
  position: number;
  variants: ProductVariant[];
  images: ProductImage[];
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  address: string | null;
  note: string | null;
  createdAt: string;
}

// listSuppliers replays receipts/returns/payments to attach a current debt
// figure - create/update don't compute this, so it's a separate type rather
// than a field on the base Supplier.
export interface SupplierWithBalance extends Supplier {
  balance: number;
}

export interface SupplierStatementEntry {
  date: string;
  type: "RECEIPT" | "SUPPLIER_RETURN" | "PAYMENT";
  description: string;
  debit: number;
  credit: number;
  balanceAfter: number;
}

export interface SupplierStatement {
  supplier: Supplier;
  openingBalance: number;
  entries: SupplierStatementEntry[];
  closingBalance: number;
}

export interface InventoryMovement {
  id: string;
  tenantId: string;
  variantId: string;
  variant?: ProductVariant & { product: Product };
  type: InventoryMovementType;
  quantity: number;
  purchasePrice: number | null;
  note: string | null;
  orderId: string | null;
  supplierId: string | null;
  supplier?: Supplier | null;
  createdByUserId: string;
  createdAt: string;
}

export interface DailyReportRow {
  variantId: string;
  productName: string;
  sku: string;
  openingStock: number;
  receipts: number;
  sales: number;
  writeOffs: number;
  supplierReturns: number;
  stocktakeAdjustments: number;
  closingStock: number;
  actualStock: number | null;
}

export interface OrderItem {
  id: string;
  orderId: string;
  variantId: string;
  variant: ProductVariant & { product: Product };
  // quantity and unitPrice are per piece; unit/unitSize record how it was
  // bought ("2 boxes of 24" => quantity 48, unit BOX, unitSize 24).
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  unit: SaleUnit;
  unitSize: number;
}

export interface OrderStatusHistoryEntry {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId: string | null;
  createdAt: string;
}

export interface Order {
  id: string;
  tenantId: string;
  customerName: string;
  customerPhone: string;
  additionalPhones: string[];
  addressRegion: string | null;
  addressDistrict: string | null;
  addressMahalla: string | null;
  addressNote: string | null;
  status: OrderStatus;
  courierName: string | null;
  paymentMethod: string | null;
  totalAmount: number;
  items: OrderItem[];
  statusHistory: OrderStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  phone: string;
  name: string;
  addressRegion: string | null;
  addressDistrict: string | null;
  addressMahalla: string | null;
  loyaltyPoints: number;
  orderCount: number;
  purchaseAmount: number;
  paidAmount: number;
  balance: number;
  lastOrderAt: string | null;
  createdAt: string;
}

export interface CustomerDetail {
  id: string;
  phone: string;
  name: string;
  addressRegion: string | null;
  addressDistrict: string | null;
  addressMahalla: string | null;
  loyaltyPoints: number;
  orderCount: number;
  purchaseAmount: number;
  paidAmount: number;
  balance: number;
  createdAt: string;
  orders: Order[];
}

export interface Promotion {
  id: string;
  tenantId: string;
  name: string;
  discountPercent: number | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { products: number };
}

export interface BxGyVariantRef {
  id: string;
  name: string | null;
  sku: string;
  product: { id: string; name: string };
}

export interface PromotionBxGyRule {
  id: string;
  promotionId: string;
  buyVariantId: string;
  buyVariant: BxGyVariantRef;
  buyQty: number;
  getVariantId: string;
  getVariant: BxGyVariantRef;
  getQty: number;
}

export interface PromotionDetail extends Promotion {
  products: { promotionId: string; productId: string; product: Product }[];
  bxgyRules: PromotionBxGyRule[];
}

export interface DashboardSummary {
  today: { revenue: number; orderCount: number };
  week: { revenue: number; orderCount: number };
  lowStockCount: number;
  recentOrders: Order[];
  salesOverTime: SalesBucket[];
  topProducts: TopProduct[];
  kassaBalance: number;
  unreadChatCount: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export type InvoiceStatus = "PENDING" | "PAID" | "OVERDUE" | "CANCELLED";

export interface Plan {
  id: string;
  code: string;
  name: string;
  priceSum: number;
  maxProducts: number | null;
  maxOrdersPerMonth: number | null;
  maxEmployees: number | null;
}

export interface BillingInvoice {
  id: string;
  tenantId: string;
  planId: string;
  planCode: string;
  amount: number;
  status: InvoiceStatus;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  paidAt: string | null;
  provider: "PAYME" | "CLICK" | "MANUAL" | null;
  prepayMonths: number | null;
}

export interface BillingSummary {
  tenant: Tenant & { plan: Plan };
  invoices: BillingInvoice[];
  nextInvoice: BillingInvoice | null;
  clickConfigured: boolean;
}

export type TransactionType = "INCOME" | "EXPENSE";
export type TransactionStatus = "PENDING" | "CONFIRMED";

export interface CashRegister {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface FinanceTransaction {
  id: string;
  type: TransactionType;
  status: TransactionStatus;
  category: string;
  amount: number;
  description: string | null;
  orderId: string | null;
  cashRegisterId: string | null;
  supplierId: string | null;
  createdAt: string;
}

export interface PendingTransaction extends FinanceTransaction {
  order: Order | null;
}

export interface DailySummary {
  openingBalance: number;
  income: number;
  expense: number;
  closingBalance: number;
  pendingIncome: number;
}

export interface ProductBreakdown {
  productId: string;
  productName: string;
  revenue: number;
  cogs: number;
  margin: number;
}

export interface PnLResult {
  revenue: number;
  cogs: number;
  expenses: number;
  netProfit: number;
  byProduct: ProductBreakdown[];
}

export interface SalesBucket {
  bucket: string;
  revenue: number;
  orderCount: number;
}

export interface TopProduct {
  productId: string;
  productName: string;
  revenue: number;
  quantity: number;
}

export interface AnalyticsResult {
  revenue: number;
  orderCount: number;
  averageOrderValue: number;
  visits: number;
  conversionRate: number;
  salesOverTime: SalesBucket[];
  topProducts: TopProduct[];
}

export interface SalesForecastPoint {
  date: string;
  revenue: number;
}

export interface SalesForecastResult {
  history: SalesForecastPoint[];
  forecast: SalesForecastPoint[];
  totalForecastRevenue: number;
  dailyAverageForecast: number;
  slopePerDay: number;
}

export interface TenantWithRelations extends Tenant {
  plan: Plan;
  users: User[];
  invoices: BillingInvoice[];
  ltv: number;
}

export interface BillingTimelineSegment {
  start: string;
  end: string;
  status: string;
  label: string;
}

export interface BillingTimelineTenant {
  tenantId: string;
  tenantName: string;
  isVip: boolean;
  segments: BillingTimelineSegment[];
}

export interface Banner {
  id: string;
  imageUrl: string;
  linkUrl: string | null;
  position: number;
  isActive: boolean;
}

export interface PlatformStats {
  totalTenants: number;
  byStatus: Record<TenantStatus, number>;
  mrr: number;
  totalLtv: number;
}

export type ChatMessageSender = "CUSTOMER" | "STAFF";

export type SupportMessageSender = "TENANT" | "SUPER_ADMIN";

export interface SupportMessage {
  id: string;
  tenantId: string;
  sender: SupportMessageSender;
  text: string;
  readAt: string | null;
  createdAt: string;
}

export interface SupportChatThread {
  tenantId: string;
  tenantName: string;
  lastText: string;
  lastSender: SupportMessageSender;
  lastAt: string;
  unreadCount: number;
}

// Just the identity fields a thread header needs - not the full Customer
// type, which carries computed fields (orderCount/purchaseAmount) this endpoint
// doesn't return.
export interface ChatCustomerRef {
  id: string;
  name: string;
  phone: string;
}

export interface ChatMessage {
  id: string;
  customerId: string;
  sender: ChatMessageSender;
  text: string;
  readAt: string | null;
  createdByUserId: string | null;
  createdAt: string;
}

export interface ChatThread {
  customerId: string;
  customerName: string;
  customerPhone: string;
  lastMessageText: string;
  lastMessageSender: ChatMessageSender;
  lastMessageAt: string;
  unreadCount: number;
}

export interface PromoCode {
  id: string;
  code: string;
  discountPercent: number | null;
  discountFixed: number | null;
  maxUses: number | null;
  usedCount: number;
  minOrderAmount: number | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface DeliveryZone {
  id: string;
  tenantId: string;
  name: string;
  regions: string[];
  cost: number;
  freeAbove: number | null;
  isActive: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSalesRow {
  productId: string;
  name: string;
  categoryName: string | null;
  brand: string | null;
  price: number;
  avgDiscountPercent: number;
  quantity: number;
  revenuePerUnit: number;
  totalRevenue: number;
  marginPercent: number;
}

export interface CustomerPaymentRow {
  id: string;
  name: string;
  phone: string;
  orderCount: number;
  purchaseAmount: number;
  paidAmount: number;
  balance: number;
  status: "paid" | "partial" | "unpaid";
}
