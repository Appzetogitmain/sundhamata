import ExcelJS from 'exceljs';
import { Customer, Purchase } from '../models/index.js';
import { getPurchaseStatsByCustomer } from './customer.service.js';
import { getReportSummary } from './analytics.service.js';
import { STORE_TIMEZONE } from '../utils/dates.js';

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1C1917' } };
const HEADER_FONT = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
const SECTION_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
const SECTION_FONT = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF92400E' } };
const BODY_FONT = { name: 'Calibri', size: 10, color: { argb: 'FF292524' } };
const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFE7E5E4' } },
  left: { style: 'thin', color: { argb: 'FFE7E5E4' } },
  bottom: { style: 'thin', color: { argb: 'FFE7E5E4' } },
  right: { style: 'thin', color: { argb: 'FFE7E5E4' } },
};
const INR_FORMAT = '₹#,##0.00';
const CATEGORY_LABELS = { phones: 'Smartphones', accessories: 'Accessories', service: 'Repairs & Service' };

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: STORE_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const fileDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: STORE_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const formatIstDate = (value) => (value ? dateFormatter.format(new Date(value)) : '');
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const styleAndLockHeaderRow = (row, colCount) => {
  row.height = 24;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = HEADER_FONT;
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = BORDER_THIN;
    cell.protection = { locked: true };
  }
};

const styleAndUnlockDataRow = (row, colCount, currencyCols = [], centerCols = []) => {
  row.height = 20;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = BODY_FONT;
    cell.border = BORDER_THIN;
    cell.alignment = {
      vertical: 'middle',
      horizontal: centerCols.includes(c) ? 'center' : currencyCols.includes(c) ? 'right' : 'left',
    };
    if (currencyCols.includes(c)) cell.numFmt = INR_FORMAT;
    cell.protection = { locked: false };
  }
};

const applySheetProtection = async (sheet) => {
  await sheet.protect('', {
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatColumns: true,
    formatRows: false,
    insertRows: false,
    deleteRows: false,
    sort: true,
    autoFilter: true,
  });
};

const buildSalesSheet = async (workbook, purchases) => {
  const sheet = workbook.addWorksheet('Sales Report', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const columns = [
    { header: 'Invoice Number', key: 'invoiceNumber', width: 18 },
    { header: 'Purchase Date', key: 'purchaseDate', width: 15 },
    { header: 'Customer Code', key: 'customerCode', width: 14 },
    { header: 'Customer Name', key: 'customerName', width: 22 },
    { header: 'Customer Mobile', key: 'customerMobile', width: 16 },
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Product Name', key: 'productName', width: 28 },
    { header: 'Brand', key: 'brand', width: 14 },
    { header: 'Model', key: 'model', width: 18 },
    { header: 'Variant', key: 'variant', width: 16 },
    { header: 'Color', key: 'color', width: 12 },
    { header: 'IMEI', key: 'imei', width: 18 },
    { header: 'Serial Number', key: 'serialNumber', width: 18 },
    { header: 'HSN / SAC', key: 'hsn', width: 12 },
    { header: 'Qty', key: 'quantity', width: 8 },
    { header: 'Gross Amount (₹)', key: 'purchaseAmount', width: 16 },
    { header: 'Discount (₹)', key: 'discount', width: 14 },
    { header: 'Coupon Code', key: 'couponCode', width: 16 },
    { header: 'Coupon Discount (₹)', key: 'couponDiscount', width: 18 },
    { header: 'Points Redeemed', key: 'pointsRedeemed', width: 16 },
    { header: 'Loyalty Discount (₹)', key: 'loyaltyDiscount', width: 18 },
    { header: 'Final Amount (₹)', key: 'finalAmount', width: 16 },
    { header: 'GST Rate (%)', key: 'taxRatePercent', width: 13 },
    { header: 'Base Amount (₹)', key: 'baseAmount', width: 16 },
    { header: 'GST Amount (₹)', key: 'taxAmount', width: 15 },
    { header: 'Payment Method', key: 'paymentMethod', width: 16 },
    { header: 'Payment Status', key: 'paymentStatus', width: 15 },
    { header: 'Finance Company', key: 'financeCompany', width: 18 },
    { header: 'Loan Amount (₹)', key: 'loanAmount', width: 16 },
    { header: 'Down Payment (₹)', key: 'downPayment', width: 16 },
    { header: 'EMI Amount (₹)', key: 'emiAmount', width: 15 },
    { header: 'Tenure (Months)', key: 'tenureMonths', width: 15 },
    { header: 'Points Earned', key: 'pointsEarned', width: 14 },
    { header: 'Warranty (Months)', key: 'warrantyMonths', width: 16 },
    { header: 'Warranty Valid Until', key: 'warrantyValidUntil', width: 18 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Billed By', key: 'billedBy', width: 18 },
    { header: 'Notes', key: 'notes', width: 28 },
  ];

  sheet.columns = columns;
  styleAndLockHeaderRow(sheet.getRow(1), columns.length);

  const currencyCols = [16, 17, 19, 21, 22, 24, 25, 29, 30, 31];
  const centerCols = [15, 23, 32, 33, 34, 36];

  purchases.forEach((p) => {
    const row = sheet.addRow({
      invoiceNumber: p.invoiceNumber ?? '',
      purchaseDate: formatIstDate(p.purchaseDate),
      customerCode: p.customerId?.customerCode ?? '',
      customerName: p.customerId?.name ?? '',
      customerMobile: p.customerId?.mobile ?? '',
      category: CATEGORY_LABELS[p.category] ?? p.category ?? '',
      productName: p.product?.name ?? '',
      brand: p.product?.brand ?? '',
      model: p.product?.model ?? '',
      variant: p.product?.variant ?? '',
      color: p.product?.color ?? '',
      imei: p.product?.imei ?? '',
      serialNumber: p.product?.serialNumber ?? '',
      hsn: p.product?.hsn ?? '',
      quantity: p.product?.quantity ?? 1,
      purchaseAmount: round2(p.pricing?.purchaseAmount),
      discount: round2(p.pricing?.discount),
      couponCode: p.coupon?.code ?? '',
      couponDiscount: round2(p.pricing?.couponDiscount),
      pointsRedeemed: p.loyalty?.pointsRedeemed ?? 0,
      loyaltyDiscount: round2(p.pricing?.loyaltyDiscount),
      finalAmount: round2(p.pricing?.finalAmount),
      taxRatePercent: p.pricing?.taxRatePercent ?? 0,
      baseAmount: round2(p.pricing?.baseAmount),
      taxAmount: round2(p.pricing?.taxAmount),
      paymentMethod: p.payment?.method ?? '',
      paymentStatus: p.payment?.status ?? '',
      financeCompany: p.payment?.finance?.company ?? '',
      loanAmount: p.payment?.finance ? round2(p.payment.finance.loanAmount) : '',
      downPayment: p.payment?.finance ? round2(p.payment.finance.downPayment) : '',
      emiAmount: p.payment?.finance ? round2(p.payment.finance.emiAmount) : '',
      tenureMonths: p.payment?.finance?.tenureMonths ?? '',
      pointsEarned: p.loyalty?.pointsEarned ?? 0,
      warrantyMonths: p.warranty?.months ?? '',
      warrantyValidUntil: formatIstDate(p.warranty?.validUntil),
      status: p.status ?? '',
      billedBy: p.createdBy?.name ?? '',
      notes: p.notes ?? '',
    });
    styleAndUnlockDataRow(row, columns.length, currencyCols, centerCols);
    // Keep identifiers formatted as text so Excel doesn't turn 15-digit IMEIs into scientific notation
    row.getCell(12).numFmt = '@';
    row.getCell(13).numFmt = '@';
    row.getCell(5).numFmt = '@';
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, purchases.length + 1), column: columns.length },
  };

  await applySheetProtection(sheet);
};

const buildSummarySheet = async (workbook, report) => {
  const sheet = workbook.addWorksheet('Summary', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Metric / Category', key: 'label', width: 28 },
    { header: 'Value', key: 'value', width: 20 },
    { header: 'Count / Share', key: 'extra', width: 18 },
    { header: 'Generated / Notes', key: 'notes', width: 26 },
  ];
  styleAndLockHeaderRow(sheet.getRow(1), 4);

  const addSectionTitle = (title) => {
    const r = sheet.addRow([title, '', '', '']);
    r.height = 22;
    for (let c = 1; c <= 4; c += 1) {
      const cell = r.getCell(c);
      cell.font = SECTION_FONT;
      cell.fill = SECTION_FILL;
      cell.border = BORDER_THIN;
      cell.protection = { locked: true };
    }
  };

  const addKpi = (label, value, extra = '', notes = '', isCurrency = false) => {
    const r = sheet.addRow([label, value, extra, notes]);
    styleAndUnlockDataRow(r, 4, isCurrency ? [2] : [], []);
  };

  const totalSales = report.totals.totalSales || 0;

  addSectionTitle('Store KPIs');
  addKpi('Gross Revenue (₹)', round2(totalSales), '', `Generated: ${formatIstDate(report.generatedAt)}`, true);
  addKpi('Invoices Billed', report.totals.totalOrders, '', 'Active bills');
  addKpi('Cancelled Invoices', report.totals.cancelledOrders, '', 'Excluded from revenue');
  addKpi('Total Discount (₹)', round2(report.totals.totalDiscount), '', '', true);
  addKpi('Average Order Value (₹)', round2(report.totals.averageOrderValue), '', '', true);
  addKpi('Customer Base', report.totals.totalCustomers, '', 'Total registered customers');
  addKpi('Loyalty Points Distributed', report.totals.pointsIssued, '', 'Lifetime credited points');

  addSectionTitle('Brand Market Share');
  report.brandShare.forEach((b) => {
    const pct = totalSales > 0 ? `${Math.round((b.value / totalSales) * 100)}%` : '0%';
    addKpi(b.label, round2(b.value), `${b.count} items (${pct})`, '', true);
  });

  addSectionTitle('Category Share');
  report.categoryShare.forEach((c) => {
    const pct = totalSales > 0 ? `${Math.round((c.value / totalSales) * 100)}%` : '0%';
    addKpi(c.label, round2(c.value), `${c.count} items (${pct})`, '', true);
  });

  addSectionTitle('Payment Method Share');
  report.paymentMethodShare.forEach((m) => {
    const pct = totalSales > 0 ? `${Math.round((m.value / totalSales) * 100)}%` : '0%';
    addKpi(m.label, round2(m.value), `${m.count} items (${pct})`, '', true);
  });

  addSectionTitle('Hourly Sales Volume');
  report.hourlySales.forEach((h) => {
    addKpi(h.label, round2(h.value), `${h.count} bills`, '', true);
  });

  await applySheetProtection(sheet);
};

const buildCustomersSheet = async (workbook, customers, statsMap) => {
  const sheet = workbook.addWorksheet('Customers', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const columns = [
    { header: 'Customer Code', key: 'customerCode', width: 15 },
    { header: 'Name', key: 'name', width: 24 },
    { header: 'Mobile', key: 'mobile', width: 16 },
    { header: 'Email', key: 'email', width: 26 },
    { header: 'City', key: 'city', width: 16 },
    { header: 'Interest', key: 'interest', width: 14 },
    { header: 'Budget (₹)', key: 'budget', width: 14 },
    { header: 'Total Purchases', key: 'totalPurchases', width: 16 },
    { header: 'Total Spent (₹)', key: 'totalSpent', width: 16 },
    { header: 'Last Purchase Date', key: 'lastPurchaseDate', width: 18 },
    { header: 'Loyalty Points', key: 'loyaltyPoints', width: 15 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Source', key: 'registrationSource', width: 12 },
    { header: 'Verified', key: 'verified', width: 10 },
    { header: 'Joined Date', key: 'createdAt', width: 15 },
  ];

  sheet.columns = columns;
  styleAndLockHeaderRow(sheet.getRow(1), columns.length);

  customers.forEach((c) => {
    const stats = statsMap.get(c._id.toString());
    const row = sheet.addRow({
      customerCode: c.customerCode ?? '',
      name: c.name ?? '',
      mobile: c.mobile ?? '',
      email: c.email ?? '',
      city: c.city ?? '',
      interest: c.interest ?? '',
      budget: c.budget != null ? round2(c.budget) : '',
      totalPurchases: stats?.totalPurchases ?? 0,
      totalSpent: round2(stats?.totalSpent ?? 0),
      lastPurchaseDate: formatIstDate(stats?.lastPurchaseDate),
      loyaltyPoints: c.loyaltyPoints ?? 0,
      status: c.isActive === false ? 'Inactive' : 'Active',
      registrationSource: c.registrationSource ?? '',
      verified: c.verifiedAt ? 'Yes' : 'No',
      createdAt: formatIstDate(c.createdAt),
    });
    styleAndUnlockDataRow(row, columns.length, [7, 9], [8, 11, 12, 13, 14]);
    row.getCell(3).numFmt = '@';
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, customers.length + 1), column: columns.length },
  };

  await applySheetProtection(sheet);
};

export const generateReportWorkbook = async (now = new Date()) => {
  const [purchases, customers, report] = await Promise.all([
    Purchase.find()
      .sort({ purchaseDate: -1, createdAt: -1 })
      .populate('customerId', 'name mobile customerCode')
      .populate('createdBy', 'name')
      .lean(),
    Customer.find().sort({ createdAt: -1 }).lean(),
    getReportSummary(now),
  ]);

  const statsMap = await getPurchaseStatsByCustomer(customers.map((c) => c._id));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Sundhamata Mobile';
  workbook.created = now;

  await buildSalesSheet(workbook, purchases);
  await buildSummarySheet(workbook, report);
  await buildCustomersSheet(workbook, customers, statsMap);

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `sundhamata-sales-report-${fileDateFormatter.format(now)}.xlsx`;
  return { buffer: Buffer.from(buffer), filename };
};
