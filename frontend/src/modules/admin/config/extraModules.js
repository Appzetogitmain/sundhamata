import {
  Wrench,
  Smartphone,
  Boxes,
  ShoppingCart,
  Truck,
  ShieldCheck,
  Headphones,
  Globe,
  BellRing,
  Bot,
} from 'lucide-react';

/**
 * Additional admin sidebar sections synced with the requested admin menu
 * that are NOT already covered by existing sidebar items.
 *
 * Existing items intentionally NOT duplicated here:
 * - Dashboard          -> Dashboard (/admin)
 * - Customer           -> Customers (/admin/customers)
 * - Sales              -> Sales (/admin/purchases)
 * - Scan Coupon        -> Scan Coupon (/admin/scan)
 * - Product            -> Products (/admin/products)
 * - Coupons            -> Coupons (/admin/coupons)
 * - Leads              -> Leads (/admin/leads)
 * - Banner             -> Banners (/admin/banners)
 * - Advertisement      -> Advertisement (/admin/advertisement)
 * - T@P                -> Terms & Privacy (/admin/legal)
 * - Loyalty Program    -> Loyalty Program (/admin/loyalty)
 * - Report             -> Reports (/admin/reports)
 * - Settings           -> Settings (/admin/settings)
 */
export const EXTRA_ADMIN_MODULES = [
  {
    path: 'services',
    to: '/admin/services',
    label: 'Repairing & Service',
    icon: Wrench,
    group: 'Operations',
    description: 'Track repair job cards, diagnostics, spare parts, technician assignment, and pickup status.',
    stats: [
      { label: 'Active Job Cards', value: '0' },
      { label: 'Pending Diagnostics', value: '0' },
      { label: 'Ready for Pickup', value: '0' },
      { label: 'Completed Today', value: '0' },
    ],
    features: [
      'Create & print repair job cards with device IMEI',
      'Assign technicians and track repair stages',
      'Add spare parts and labour charges to job bills',
      'Send automatic pickup-ready alerts to customers',
    ],
  },
  {
    path: 'refurbished',
    to: '/admin/refurbished',
    label: 'Refurbished Phones',
    icon: Smartphone,
    group: 'Operations',
    description: 'Manage pre-owned and refurbished smartphones, quality grading, IMEI logs, and warranty status.',
    stats: [
      { label: 'In Stock Units', value: '0' },
      { label: 'Quality Check Pending', value: '0' },
      { label: 'Sold This Month', value: '0' },
      { label: 'Stock Value', value: '₹0' },
    ],
    features: [
      'Track IMEI, battery health & condition grade (A/B/C)',
      'Record buy-in source, refurbishment cost & selling price',
      'Print device inspection checklists & warranty tags',
      'Sync certified refurbished stock with sales & catalog',
    ],
  },
  {
    path: 'inventory',
    to: '/admin/inventory',
    label: 'Stock Inventory',
    icon: Boxes,
    group: 'Inventory & Procurement',
    description: 'Monitor real-time stock quantities, IMEI/serial numbers, low-stock alerts, and stock adjustments.',
    stats: [
      { label: 'Total Stock Units', value: '0' },
      { label: 'Low Stock Items', value: '0' },
      { label: 'Out of Stock', value: '0' },
      { label: 'Inventory Value', value: '₹0' },
    ],
    features: [
      'Track SKU & IMEI-level stock across phones and accessories',
      'Configure low-stock thresholds & reorder alerts',
      'Log stock adjustments, damages & physical audits',
      'View fast-moving and slow-moving item summaries',
    ],
  },
  {
    path: 'purchase-orders',
    to: '/admin/purchase-orders',
    label: 'Purchase',
    icon: ShoppingCart,
    group: 'Inventory & Procurement',
    description: 'Create purchase orders, record vendor bills, verify received stock, and track payment status.',
    stats: [
      { label: 'Open Purchase Orders', value: '0' },
      { label: 'Pending Deliveries', value: '0' },
      { label: 'Purchases This Month', value: '₹0' },
      { label: 'Pending Payments', value: '₹0' },
    ],
    features: [
      'Create & track purchase orders to vendors',
      'Record incoming stock bills with GST & IMEI entry',
      'Handle purchase returns and debit notes',
      'Update inventory automatically on goods receipt',
    ],
  },
  {
    path: 'vendors',
    to: '/admin/vendors',
    label: 'Vendors',
    icon: Truck,
    group: 'Inventory & Procurement',
    description: 'Maintain supplier profiles, GST details, contact records, purchase history, and payable balances.',
    stats: [
      { label: 'Active Vendors', value: '0' },
      { label: 'Total Payables', value: '₹0' },
      { label: 'Orders This Month', value: '0' },
      { label: 'Due Soon', value: '0' },
    ],
    features: [
      'Store vendor contact info, GSTIN & payment terms',
      'View vendor-wise purchase history & bill ledger',
      'Track outstanding dues and payment receipts',
      'Compare supplier pricing across product categories',
    ],
  },
  {
    path: 'warranty',
    to: '/admin/warranty',
    label: 'Warranty & AMC',
    icon: ShieldCheck,
    group: 'Customer Care',
    description: 'Track manufacturer warranties, store extended warranty plans, AMC contracts, and claims.',
    stats: [
      { label: 'Active Warranties', value: '0' },
      { label: 'Expiring Soon (30d)', value: '0' },
      { label: 'Open Claims', value: '0' },
      { label: 'Active AMC Plans', value: '0' },
    ],
    features: [
      'IMEI-based warranty lookup & expiry dates',
      'Sell & renew Annual Maintenance Contracts (AMC)',
      'Service center claim tracking & replacement logs',
      'Automated renewal reminders before expiry',
    ],
  },
  {
    path: 'helpdesk',
    to: '/admin/helpdesk',
    label: 'Helpdesk & Complaints',
    icon: Headphones,
    group: 'Customer Care',
    description: 'Log customer complaints, assign support tickets, track SLA timelines, and close issues.',
    stats: [
      { label: 'Open Tickets', value: '0' },
      { label: 'In Progress', value: '0' },
      { label: 'Resolved This Week', value: '0' },
      { label: 'Avg. Resolution Time', value: '—' },
    ],
    features: [
      'Ticket creation linked to customer & invoice',
      'Priority levels (Low, Normal, Urgent) & SLA timers',
      'Staff assignment with internal notes & replies',
      'Customer satisfaction feedback on closure',
    ],
  },
  {
    path: 'ecommerce',
    to: '/admin/ecommerce',
    label: 'E-commerce',
    icon: Globe,
    group: 'Channels & Services',
    description: 'Manage online storefront orders, catalog sync, pickup options, and payment status.',
    stats: [
      { label: 'Online Orders', value: '0' },
      { label: 'Pending Packing', value: '0' },
      { label: 'Store Pickups', value: '0' },
      { label: 'Online Revenue', value: '₹0' },
    ],
    features: [
      'Sync retail inventory with online storefront',
      'Manage order confirmation, packing & invoicing',
      'Support click-and-collect & home delivery',
      'Track online returns & refunds',
    ],
  },
  {
    path: 'automations',
    to: '/admin/automations',
    label: 'Notifications & Automation',
    icon: BellRing,
    group: 'Intelligence & Automation',
    description: 'Configure WhatsApp, SMS, and app push templates plus automated billing and reminder triggers.',
    stats: [
      { label: 'Active Rules', value: '0' },
      { label: 'Sent Today', value: '0' },
      { label: 'Templates', value: '0' },
      { label: 'Delivery Rate', value: '—' },
    ],
    features: [
      'Automated invoice, warranty & repair status alerts',
      'Scheduled payment, EMI & birthday reminders',
      'WhatsApp, SMS & app push message templates',
      'Delivery logs & opt-out management',
    ],
  },
  {
    path: 'ai-assistant',
    to: '/admin/ai-assistant',
    label: 'AI Assistant',
    icon: Bot,
    group: 'Intelligence & Automation',
    description: 'Ask questions about sales, inventory, customers, and repairs, and get smart business insights.',
    stats: [
      { label: 'Queries Today', value: '0' },
      { label: 'Insights Generated', value: '0' },
      { label: 'Pending Suggestions', value: '0' },
      { label: 'Automations Triggered', value: '0' },
    ],
    features: [
      'Ask natural-language questions on daily sales & profit',
      'Low-stock, slow-moving item & reorder recommendations',
      'Draft WhatsApp/SMS offers and customer follow-up messages',
      'Summarize repair turnaround times & open complaints',
    ],
  },
];
