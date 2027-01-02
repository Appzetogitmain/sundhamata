import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, Mail, MessageCircle, Phone, QrCode, Search, UserPlus, X } from 'lucide-react';
import { customerService } from '../../../services/customerService';
import { StatusBadge } from '../components/StatusBadge';
import { CustomerAvatar, VerifiedTick } from '../../../components/CustomerAvatar';
import { TableSkeleton } from '../components/SkeletonLoaders';
import { useToast } from '../context/ToastContext';

const phoneLinksFor = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return { tel: null, wa: null };
  const waDigits = digits.length === 10 ? `91${digits}` : digits;
  const telDigits = digits.length === 10 ? `+91${digits}` : digits.length === 12 && digits.startsWith('91') ? `+${digits}` : digits;
  return { tel: `tel:${telDigits}`, wa: `https://wa.me/${waDigits}` };
};

const WalkInShareModal = ({ onClose }) => {
  const { showSuccess, showError } = useToast();
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const walkInUrl = `${window.location.origin}/walk-in`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(walkInUrl, { width: 280, margin: 2, color: { dark: '#1C1917', light: '#FFFFFF' } })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [walkInUrl]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(walkInUrl);
      setCopied(true);
      showSuccess('Copied', 'Walk-in form link copied.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showError('Copy failed', 'Please copy the link manually.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white rounded-2xl border border-stone-200 shadow-xl overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Walk-in Customer Form</h2>
            <p className="text-[11px] text-stone-500">For the store counter tablet (Name &amp; Mobile)</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {qrUrl && (
            <div className="flex flex-col items-center gap-2">
              <div className="p-2 rounded-xl border border-stone-200 bg-white shadow-2xs">
                <img src={qrUrl} alt="Walk-in customer form QR code" className="w-44 h-44 block" />
              </div>
              <span className="text-[11px] text-stone-500">Scan to open on the counter tablet</span>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
            <span className="font-mono text-[11px] text-stone-700 truncate flex-1">{walkInUrl}</span>
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
            <strong>Counter tablet tip:</strong> Open this link in a separate browser profile or incognito window that is <strong>not</strong> signed into Admin, then turn on Android App Pinning or iPad Guided Access.
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
            >
              Close
            </button>
            <a
              href="/walk-in"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Form
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CustomersListPage = () => {
  const navigate = useNavigate();
  const { showError } = useToast();

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'active' | 'inactive' | 'walk_in'
  const [showWalkInModal, setShowWalkInModal] = useState(false);

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const data = await customerService.getCustomers({
        search,
        status: filterTab === 'active' || filterTab === 'inactive' ? filterTab : 'all',
        source: filterTab === 'walk_in' ? 'walk_in' : 'all',
      });
      setCustomers(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handler = setTimeout(() => {
      fetchCustomers();
    }, 180);
    return () => clearTimeout(handler);
  }, [search, filterTab]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Customers</h1>
          <p className="text-xs text-stone-500 mt-0.5">Directory of registered store customers, sales history, and loyalty balances.</p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowWalkInModal(true)}
            className="py-2 px-3 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-medium text-xs flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-emerald-700" />
            <span>Walk-in Form</span>
          </button>
          <button
            onClick={() => navigate('/admin/customers/new')}
            className="py-2 px-3.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-2xs transition-all active:scale-[0.98] cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {/* Seamless Open Toolbar (Search & Filter) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, mobile number, or ID..."
            className="w-full pl-8 pr-7 py-2 bg-white border border-stone-200 rounded-lg text-stone-900 font-normal placeholder:text-stone-400 focus:outline-hidden focus:border-brand-600 transition-all shadow-2xs"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-lg self-start sm:self-auto">
          {[
            { id: 'all', label: 'All' },
            { id: 'active', label: 'Active' },
            { id: 'inactive', label: 'Inactive' },
            { id: 'walk_in', label: 'Walk-in' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                filterTab === tab.id
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Data Table (Clean Enterprise Data Sheet) */}
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} cols={8} />
        ) : customers.length === 0 ? (
          <div className="py-16 text-center text-xs text-stone-400">
            No customers match your search criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50/60 border-b border-stone-100 text-xs font-medium text-stone-500">
                  <th className="py-2.5 px-5">Customer</th>
                  <th className="py-2.5 px-4">Mobile</th>
                  <th className="py-2.5 px-4">Contact</th>
                  <th className="py-2.5 px-4">Interest</th>
                  <th className="py-2.5 px-4 text-center">Sales</th>
                  <th className="py-2.5 px-4 text-right">Loyalty Points</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-stone-700">
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    className="hover:bg-stone-50/70 transition-colors cursor-pointer group"
                    onClick={() => navigate(`/admin/customers/${c.id}`)}
                  >
                    <td className="py-3 px-5">
                     <div className="flex items-center gap-2.5">
                      <CustomerAvatar customer={c} className="w-8 h-8 rounded-full" textClassName="text-[10px]" />
                      <div className="min-w-0">
                      <span className="font-medium text-stone-900 group-hover:text-brand-700 flex items-center gap-1">
                        {c.name}
                        {c.isVerified && <VerifiedTick className="w-3.5 h-3.5" />}
                      </span>
                      <span className="text-[11px] text-stone-400 font-mono font-normal">{c.customerCode}</span>
                      {c.registrationSource === 'walk_in' && (
                        <span className="ml-1.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-px">
                          Walk-in
                        </span>
                      )}
                      {c.mobileVerified === false && (
                        <span
                          className="ml-1.5 text-[10px] font-medium text-stone-500 bg-stone-100 border border-stone-200 rounded px-1 py-px"
                          title="Added by the store. Purchases appear in the app once they sign in with this number."
                        >
                          Not on app yet
                        </span>
                      )}
                      </div>
                     </div>
                    </td>

                    <td className="py-3 px-4 font-normal text-stone-700 whitespace-nowrap">
                      {c.phone || c.mobile}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {(() => {
                        const { tel, wa } = phoneLinksFor(c.rawPhone || c.mobile);
                        const email = typeof c.email === 'string' ? c.email.trim() : '';
                        return (
                          <div className="inline-flex items-center gap-1.5">
                            {tel ? (
                              <a
                                href={tel}
                                title={`Call ${c.phone || c.mobile}`}
                                aria-label={`Call ${c.name}`}
                                className="w-7 h-7 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 inline-flex items-center justify-center transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <span
                                aria-disabled="true"
                                className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-50 text-stone-300 inline-flex items-center justify-center"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {wa ? (
                              <a
                                href={wa}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`WhatsApp ${c.phone || c.mobile}`}
                                aria-label={`WhatsApp ${c.name}`}
                                className="w-7 h-7 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 inline-flex items-center justify-center transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <span
                                aria-disabled="true"
                                className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-50 text-stone-300 inline-flex items-center justify-center"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {email ? (
                              <a
                                href={`mailto:${email}`}
                                title={`Email ${email}`}
                                aria-label={`Email ${c.name}`}
                                className="w-7 h-7 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 inline-flex items-center justify-center transition-colors"
                              >
                                <Mail className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Email not available for ${c.name}`}
                                title="Email not added by the user"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  showError('Email not available', 'Mail has not been added by the user.');
                                }}
                                className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-100 text-stone-400 opacity-45 blur-[0.6px] hover:opacity-60 inline-flex items-center justify-center cursor-not-allowed transition-opacity"
                              >
                                <Mail className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    <td className="py-3 px-4">
                      <span className="text-xs text-stone-600 font-normal">
                        {c.interest || 'Smartphones'}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-center font-normal text-stone-800 tabular-nums">
                      {c.totalPurchases || 0}
                    </td>

                    <td className="py-3 px-4 text-right font-medium text-amber-700 tabular-nums whitespace-nowrap">
                      {c.loyaltyPoints?.toLocaleString('en-IN') || 0} pts
                    </td>

                    <td className="py-3 px-4">
                      <StatusBadge status={c.status || 'Active'} size="sm" />
                    </td>

                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/admin/customers/${c.id}`);
                        }}
                        className="py-1 px-2.5 rounded-md text-xs font-medium text-stone-700 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showWalkInModal && <WalkInShareModal onClose={() => setShowWalkInModal(false)} />}
    </div>
  );
};

