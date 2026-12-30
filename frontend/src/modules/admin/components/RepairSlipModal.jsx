import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Printer, X } from 'lucide-react';
import {
  ADVANCE_PAYMENT_MODE_LABELS,
  DATA_BACKUP_LABELS,
  REPAIR_DEVICE_LABELS,
  REPAIR_SUBMITTED_BY_LABELS,
  REPAIR_TYPE_LABELS,
} from '../../../services/adminRepairService';
import { adminSettingsService } from '../../../services/adminSettingsService';
import { formatDate, formatINR, formatPhone } from '../../../utils/formatters';
import { buildRepairSlipQrValue } from '../../../utils/repairQr';

const TERMS = [
  '1. Repair cost and delivery time are estimates and may change after inspection; customer approval will be taken for additional work.',
  '2. Customer should back up personal data and remove SIM / memory cards unless specifically submitted and recorded above.',
  '3. {storeName} will take reasonable care of the device; pre-existing damage must be recorded at intake.',
  '4. Please retain this receipt and present it when collecting the device.',
  '5. Device release may require verification of the customer or authorised representative.',
];

const formatDateTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
};

const formatStoreAddress = (store) => {
  if (!store) return '';
  const base = [store.address, store.city, store.state].filter(Boolean).join(', ');
  if (!base) return store.pincode || '';
  return store.pincode ? `${base} - ${store.pincode}` : base;
};

const BlankLine = ({ className = 'w-28' }) => (
  <span className={`inline-block border-b border-stone-400 align-bottom ${className}`}>&nbsp;</span>
);

const OptionList = ({ options, selected }) => (
  <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10.5px]">
    {Object.entries(options).map(([value, label], idx, arr) => {
      const active = selected === value;
      return (
        <React.Fragment key={value}>
          <span
            className={
              active
                ? 'font-bold text-stone-950 bg-brand-50 border border-brand-500 rounded px-1 py-0'
                : selected
                ? 'text-stone-400 line-through decoration-stone-300'
                : 'text-stone-700'
            }
          >
            {active ? `✓ ${label}` : label}
          </span>
          {idx < arr.length - 1 && <span className="text-stone-400">/</span>}
        </React.Fragment>
      );
    })}
  </span>
);

export const RepairSlipModal = ({ isOpen, job, onClose }) => {
  const [store, setStore] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const qrValue = buildRepairSlipQrValue(job);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    adminSettingsService
      .getSettings()
      .then((s) => {
        if (active) setStore(s);
      })
      .catch(() => {});
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !qrValue) return undefined;
    let active = true;
    QRCode.toDataURL(qrValue, {
      width: 192,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1C1917', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, qrValue]);

  if (!isOpen || !job) return null;

  const storeName = store?.storeName || 'Sundhamata Mobile';
  const tagline = store?.tagline || 'TRUST MEETS TECHNOLOGY';
  const branchLabel = job.branch || store?.tradeName || store?.storeName || '';
  const contactNo = store?.phone || store?.supportPhone || '';
  const storeAddress = formatStoreAddress(store);
  const businessHours = store?.workingHours || '';
  const customerEmail = job.contactEmail || job.customer?.email || '';

  const productParts = [
    REPAIR_DEVICE_LABELS[job.device?.type] || null,
    job.device?.brand || null,
    job.device?.model && job.device.model !== '—' ? job.device.model : null,
  ].filter(Boolean);
  const productLabel = productParts.join(' · ');

  const identifierLabel = [job.device?.imei, job.device?.serialNumber].filter(Boolean).join(' / ');
  const problemText = [job.issue?.problem, job.issue?.details].filter(Boolean).join(' — ');

  const partsTotal = Number(job.totals?.partsTotal ?? 0);
  const labourCharge = Number(job.totals?.labourCharge ?? 0);
  const billedOrJobTotal = partsTotal + labourCharge;
  const advancePaid = Number(job.totals?.advancePaid ?? 0);
  const estimatedCost = job.estimate?.amount != null ? Number(job.estimate.amount) : null;
  const displayEstimate = estimatedCost != null ? estimatedCost : billedOrJobTotal > 0 ? billedOrJobTotal : null;
  const balanceBase = billedOrJobTotal > 0 ? billedOrJobTotal : estimatedCost;
  const balanceAmount = balanceBase != null ? Math.max(0, Math.round((balanceBase - advancePaid) * 100) / 100) : null;

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <div className="repair-slip-print-root fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 print:p-0">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-[1px] print:hidden"
        onClick={onClose}
      />

      {/* Preview Container */}
      <div className="repair-slip-sheet relative z-10 w-full max-w-[820px] bg-white rounded-2xl shadow-2xl border border-stone-200 flex flex-col max-h-[92vh] overflow-hidden print:max-h-none print:shadow-none print:border-none print:rounded-none">
        {/* Toolbar (hidden on print) */}
        <div className="flex items-center justify-between px-5 py-3 bg-stone-50 border-b border-stone-200 print:hidden">
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Repair Acknowledgement Receipt</h2>
            <p className="text-[11px] text-stone-500">
              {job.jobCode} · Customer Copy (unlock PIN/pattern &amp; internal notes are excluded)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={Boolean(qrValue) && !qrDataUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 disabled:opacity-60 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close repair slip"
              className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200/70 hover:text-stone-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Body */}
        <div className="repair-slip-body p-5 sm:p-7 overflow-y-auto bg-white text-stone-900 text-[11px] leading-snug">
          {/* Brand Header with Top-Right Slip QR Code */}
          <div className="grid grid-cols-[72px_1fr_72px] items-center gap-2 pb-2">
            <div aria-hidden="true" />
            <div className="text-center">
              <h1 className="text-[22px] font-extrabold tracking-wide uppercase text-brand-600 leading-tight">
                {storeName}
              </h1>
              <p className="text-[9.5px] font-bold tracking-[0.18em] uppercase text-stone-800 mt-0.5">
                {tagline}
              </p>
            </div>
            <div className="flex flex-col items-end justify-center">
              {qrDataUrl && (
                <div className="border border-stone-300 rounded p-0.5 bg-white text-center">
                  <img
                    src={qrDataUrl}
                    alt={`QR code for ${job.jobCode}`}
                    className="w-[58px] h-[58px] block"
                  />
                  <span className="block text-[7px] font-bold uppercase tracking-wider text-stone-600 leading-tight">
                    Scan Slip
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Receipt Header Grid */}
          <table className="w-full border-collapse border border-stone-800 table-fixed">
            <tbody>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-bold uppercase tracking-wide text-[11px] w-[58%]">
                  ACKNOWLEDGEMENT RECEIPT
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 text-[10.5px] w-[42%]">
                  <span className="font-bold uppercase">Service Job No.: </span>
                  <span className="font-mono font-bold text-[11.5px] text-stone-950">{job.jobCode}</span>
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1 text-[10.5px] text-stone-700">
                  (Mobile / Electronics Repair)
                </td>
                <td className="border border-stone-800 px-2.5 py-1 text-[10.5px]">
                  <span className="font-semibold">Queue No.: </span>
                  {job.queueNumber ? (
                    <span className="font-mono font-bold">{job.queueNumber}</span>
                  ) : (
                    <BlankLine className="w-24" />
                  )}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Service Centre Information */}
          <p className="text-center font-bold italic uppercase tracking-wide text-[10.5px] mt-2.5 mb-1">
            Service Centre Information
          </p>
          <table className="w-full border-collapse border border-stone-800 table-fixed">
            <tbody>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold w-[22%] bg-stone-50/70">
                  Branch / Outlet
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 w-[28%]">
                  {branchLabel || <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold w-[20%] bg-stone-50/70">
                  Contact No.
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 w-[30%] tabular-nums">
                  {contactNo || <BlankLine className="w-full" />}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Address
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5" colSpan={3}>
                  {storeAddress || <BlankLine className="w-full" />}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Received Date &amp; Time
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 tabular-nums">
                  {formatDateTime(job.createdAt) || <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Business Hours
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5">
                  {businessHours || <BlankLine className="w-full" />}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Customer / Send-for-Repair Information */}
          <p className="text-center font-bold italic uppercase tracking-wide text-[10.5px] mt-2.5 mb-1">
            Customer / Send-For-Repair Information
          </p>
          <table className="w-full border-collapse border border-stone-800 table-fixed">
            <tbody>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold w-[22%] bg-stone-50/70">
                  Customer Name
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold w-[28%]">
                  {job.customer?.name || <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold w-[20%] bg-stone-50/70">
                  Mobile No.
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 w-[30%] tabular-nums font-medium">
                  {job.customer?.mobile ? formatPhone(job.customer.mobile) : <BlankLine className="w-full" />}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Alternate No.
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 tabular-nums">
                  {job.alternateMobile ? formatPhone(job.alternateMobile) : <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Repair Submitted By
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5">
                  <OptionList options={REPAIR_SUBMITTED_BY_LABELS} selected={job.submittedBy || 'customer'} />
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Email (optional)
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 break-all">
                  {customerEmail || <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  ID / Reference
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 break-words">
                  {job.idReference || <BlankLine className="w-full" />}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Product and Fault Information */}
          <p className="text-center font-bold italic uppercase tracking-wide text-[10.5px] mt-2.5 mb-1">
            Product and Fault Information
          </p>
          <table className="w-full border-collapse border border-stone-800 table-fixed">
            <tbody>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold w-[22%] bg-stone-50/70">
                  Product / Brand / Model
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-medium w-[28%]">
                  {productLabel || <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold w-[20%] bg-stone-50/70">
                  Colour
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 w-[30%]">
                  {job.device?.color || <BlankLine className="w-full" />}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  IMEI / Serial No.
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-mono text-[10px] break-all">
                  {identifierLabel || <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Purchase Date
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5">
                  {job.device?.purchaseDate ? formatDate(job.device.purchaseDate) : <BlankLine className="w-full" />}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Repair Type
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5">
                  <OptionList options={REPAIR_TYPE_LABELS} selected={job.repairType || 'repair'} />
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Data Backup
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5">
                  <OptionList options={DATA_BACKUP_LABELS} selected={job.dataBackup || null} />
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Accessories Received
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5">
                  {job.device?.accessories?.length ? (
                    <span className="font-medium">{job.device.accessories.join(', ')}</span>
                  ) : (
                    <span className="text-stone-600 text-[10px]">SIM / Card Tray / Case / Charger / Other</span>
                  )}
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5 font-semibold bg-stone-50/70">
                  Device Condition
                </td>
                <td className="border border-stone-800 px-2.5 py-1.5">
                  {job.device?.condition || <BlankLine className="w-full" />}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-2 font-semibold bg-stone-50/70 align-top">
                  Fault / Problem Described by Customer
                </td>
                <td className="border border-stone-800 px-2.5 py-2 align-top h-[38px]" colSpan={3}>
                  {problemText ? (
                    <span className="whitespace-pre-line">{problemText}</span>
                  ) : (
                    <span className="block h-5 border-b border-stone-300 mt-1" />
                  )}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2.5 py-2 font-semibold bg-stone-50/70 align-top">
                  Technician Inspection Notes
                </td>
                <td className="border border-stone-800 px-2.5 py-2 align-top h-[42px]" colSpan={3}>
                  {job.issue?.diagnosis ? (
                    <span className="whitespace-pre-line">{job.issue.diagnosis}</span>
                  ) : (
                    <span className="block h-5 border-b border-stone-300 mt-1" />
                  )}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Charges and Delivery */}
          <p className="text-center font-bold italic uppercase tracking-wide text-[10.5px] mt-2.5 mb-1">
            Charges and Delivery
          </p>
          <table className="w-full border-collapse border border-stone-800 table-fixed">
            <tbody>
              <tr>
                <td className="border border-stone-800 px-2 py-1.5 font-semibold w-[16%] bg-stone-50/70">
                  Estimated Cost
                </td>
                <td className="border border-stone-800 px-2 py-1.5 w-[17%] tabular-nums font-semibold">
                  {displayEstimate != null ? formatINR(displayEstimate) : <>₹ <BlankLine className="w-16" /></>}
                </td>
                <td className="border border-stone-800 px-2 py-1.5 font-semibold w-[13%] bg-stone-50/70">
                  Advance
                </td>
                <td className="border border-stone-800 px-2 py-1.5 w-[20%] tabular-nums font-semibold">
                  {advancePaid > 0 || displayEstimate != null ? formatINR(advancePaid) : <>₹ <BlankLine className="w-16" /></>}
                </td>
                <td className="border border-stone-800 px-2 py-1.5 font-semibold w-[13%] bg-stone-50/70">
                  Balance
                </td>
                <td className="border border-stone-800 px-2 py-1.5 w-[21%] tabular-nums font-bold">
                  {balanceAmount != null ? formatINR(balanceAmount) : <>₹ <BlankLine className="w-16" /></>}
                </td>
              </tr>
              <tr>
                <td className="border border-stone-800 px-2 py-1.5 font-semibold bg-stone-50/70">
                  Expected Delivery Date
                </td>
                <td className="border border-stone-800 px-2 py-1.5">
                  {job.estimate?.expectedDate ? formatDate(job.estimate.expectedDate) : <BlankLine className="w-full" />}
                </td>
                <td className="border border-stone-800 px-2 py-1.5 font-semibold bg-stone-50/70">
                  Payment Mode
                </td>
                <td className="border border-stone-800 px-2 py-1.5">
                  <OptionList options={ADVANCE_PAYMENT_MODE_LABELS} selected={job.advancePaymentMode || null} />
                </td>
                <td className="border border-stone-800 px-2 py-1.5 font-semibold bg-stone-50/70">
                  Status
                </td>
                <td className="border border-stone-800 px-2 py-1.5 font-semibold">
                  {job.statusLabel || 'Received'}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Customer Notice / Terms */}
          <div className="mt-2.5">
            <p className="text-center font-bold italic uppercase tracking-wide text-[10.5px] mb-1">
              Customer Notice / Terms
            </p>
            <p className="text-[9.5px] text-stone-800 leading-relaxed text-justify">
              {TERMS.map((t) => t.replace('{storeName}', storeName)).join(' ')}
            </p>
          </div>

          {/* Signatures / Customer Copy */}
          <table className="w-full border-collapse border border-stone-800 table-fixed mt-4">
            <tbody>
              <tr>
                <td className="border border-stone-800 px-3 py-2 w-[34%] h-[68px] align-bottom">
                  <p className="font-semibold text-[10.5px] text-stone-800">Customer Signature</p>
                </td>
                <td className="border border-stone-800 px-3 py-2 w-[38%] h-[68px] align-bottom">
                  {(job.receivedBy || job.assignedTechnician) && (
                    <p className="text-[9.5px] text-stone-500 mb-0.5 truncate">
                      {[
                        job.receivedBy ? `Recv: ${job.receivedBy}` : null,
                        job.assignedTechnician ? `Tech: ${job.assignedTechnician}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  <p className="font-semibold text-[10.5px] text-stone-800">
                    Received By / Technician Signature
                  </p>
                </td>
                <td className="border border-stone-800 px-3 py-2 w-[28%] h-[68px] align-bottom">
                  <p className="font-semibold text-[10.5px] text-stone-800">Customer Copy</p>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="text-center font-bold text-[10.5px] text-stone-900 mt-2.5">
            Thank you for choosing {storeName}.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
};
