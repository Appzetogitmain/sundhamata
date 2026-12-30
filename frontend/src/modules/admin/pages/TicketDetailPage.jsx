import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  MessageSquare,
  Paperclip,
  Phone,
  Send,
  Star,
} from 'lucide-react';
import {
  adminTicketService,
  RESOLUTION_TYPES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  ticketAttachmentUrl,
} from '../../../services/adminTicketService';
import { adminStaffService } from '../../../services/adminStaffService';
import { useToast } from '../context/ToastContext';

const formatDateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export const TicketDetailPage = () => {
  const { id } = useParams();
  const { showSuccess, showError } = useToast();

  const [ticket, setTicket] = useState(null);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);

  const [replyBody, setReplyBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [showResolve, setShowResolve] = useState(false);
  const [resolveForm, setResolveForm] = useState({ type: 'replacement', summary: '', referenceNo: '' });
  const [resolving, setResolving] = useState(false);

  const loadTicket = useCallback(async () => {
    setLoading(true);
    try {
      const [t, staffRes] = await Promise.all([
        adminTicketService.getById(id),
        adminStaffService.list({ limit: 100 }).catch(() => ({ items: [] })),
      ]);
      setTicket(t);
      setStaff(staffRes.items ?? []);
    } catch (err) {
      showError('Error', err.message || 'Could not load ticket');
    } finally {
      setLoading(false);
    }
  }, [id, showError]);

  useEffect(() => {
    loadTicket();
  }, [loadTicket]);

  const handlePatch = async (patch, successMsg = 'Ticket updated') => {
    try {
      const updated = await adminTicketService.update(id, patch);
      setTicket(updated);
      showSuccess('Updated', successMsg);
    } catch (err) {
      showError('Error', err.message || 'Update failed');
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!replyBody.trim()) return;
    setSending(true);
    try {
      const updated = await adminTicketService.addMessage(id, { body: replyBody.trim(), isInternal });
      setTicket(updated);
      setReplyBody('');
      showSuccess(isInternal ? 'Note Added' : 'Reply Sent', isInternal ? 'Saved as internal note.' : 'Sent to customer.');
    } catch (err) {
      showError('Error', err.message || 'Could not send message');
    } finally {
      setSending(false);
    }
  };

  const handleResolve = async (e) => {
    e.preventDefault();
    setResolving(true);
    try {
      const updated = await adminTicketService.resolve(id, {
        type: resolveForm.type,
        summary: resolveForm.summary.trim(),
        referenceNo: resolveForm.referenceNo.trim() || undefined,
      });
      setTicket(updated);
      setShowResolve(false);
      showSuccess('Resolved', `${updated.ticketCode} marked as resolved.`);
    } catch (err) {
      showError('Error', err.message || 'Could not resolve ticket');
    } finally {
      setResolving(false);
    }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const updated = await adminTicketService.uploadAttachment(id, file);
      setTicket(updated);
      showSuccess('Uploaded', 'Attachment added.');
    } catch (err) {
      showError('Upload failed', err.message || 'Could not upload file');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-xs text-stone-400">Loading ticket...</div>;
  }

  if (!ticket) {
    return (
      <div className="py-16 text-center space-y-2">
        <p className="text-sm font-medium text-stone-700">Ticket not found</p>
        <Link to="/admin/helpdesk" className="text-xs text-brand-600 hover:underline">
          Back to Helpdesk
        </Link>
      </div>
    );
  }

  const whatsappDigits = (ticket.customer?.mobile || '').replace(/\D/g, '');
  const whatsappUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(`Hi ${ticket.customer?.name || ''}, regarding your complaint ${ticket.ticketCode} (${ticket.subject}): `)}`
    : null;

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div className="space-y-1">
          <Link to="/admin/helpdesk" className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-800">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Helpdesk
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold text-brand-700">{ticket.ticketCode}</span>
            <h1 className="text-lg sm:text-xl font-semibold text-stone-900">{ticket.subject}</h1>
          </div>
          <p className="text-xs text-stone-500">
            Opened {formatDateTime(ticket.createdAt)} · {ticket.categoryLabel} · Channel: {ticket.channel.replace('_', ' ')}
          </p>
        </div>

        {!['resolved', 'closed'].includes(ticket.status) && (
          <button
            onClick={() => setShowResolve(true)}
            className="py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer self-start"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Resolve Ticket
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: Description, Attachments, Conversation */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 shadow-2xs space-y-3 text-xs">
            <h2 className="text-xs font-semibold text-stone-800 uppercase tracking-wide">Complaint Description</h2>
            <p className="text-stone-700 whitespace-pre-wrap leading-relaxed">{ticket.description}</p>

            <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center gap-2">
              {ticket.attachments?.map((a) => (
                <a
                  key={a.key}
                  href={ticketAttachmentUrl(a.path)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 text-stone-700 hover:border-brand-400"
                >
                  <Paperclip className="w-3 h-3" />
                  <span className="truncate max-w-[160px]">{a.filename}</span>
                </a>
              ))}
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-dashed border-stone-300 text-stone-600 hover:bg-stone-50 cursor-pointer">
                <Paperclip className="w-3 h-3" />
                <span>{uploading ? 'Uploading...' : 'Attach file'}</span>
                <input type="file" className="hidden" accept="image/*,application/pdf" onChange={handleUpload} disabled={uploading} />
              </label>
            </div>
          </div>

          {ticket.resolution && (
            <div className="bg-emerald-50/70 rounded-xl border border-emerald-200 p-4 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-800">Resolution: {ticket.resolution.typeLabel}</span>
                {ticket.resolution.referenceNo && (
                  <span className="font-mono text-[11px] text-emerald-700">Ref: {ticket.resolution.referenceNo}</span>
                )}
              </div>
              <p className="text-emerald-900">{ticket.resolution.summary}</p>
            </div>
          )}

          {/* Messages */}
          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-100 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-stone-400" />
              <h2 className="text-xs font-semibold text-stone-800 uppercase tracking-wide">
                Conversation ({ticket.messages?.length ?? 0})
              </h2>
            </div>

            <div className="p-5 space-y-3 text-xs">
              {ticket.messages?.length === 0 ? (
                <p className="text-stone-400 text-center py-6">No replies yet. Send a reply or add an internal note below.</p>
              ) : (
                ticket.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3.5 border ${
                      m.isInternal
                        ? 'bg-amber-50/80 border-amber-200'
                        : m.senderType === 'staff'
                        ? 'bg-brand-50/60 border-brand-200 ml-6'
                        : 'bg-stone-50 border-stone-200 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                        {m.isInternal && <Lock className="w-3 h-3 text-amber-700" />}
                        {m.senderName}
                        {m.isInternal && (
                          <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                            Internal Note
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] text-stone-400">{formatDateTime(m.createdAt)}</span>
                    </div>
                    <p className="text-stone-700 whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))
              )}

              {/* Composer */}
              <form onSubmit={handleSendMessage} className="pt-3 border-t border-stone-100 space-y-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsInternal(false)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      !isInternal
                        ? 'bg-brand-600 text-white border-brand-600'
                        : 'bg-white text-stone-600 border-stone-200'
                    }`}
                  >
                    Reply to Customer
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternal(true)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                      isInternal
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-stone-600 border-stone-200'
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    Internal Note
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder={isInternal ? 'Private note for your team (hidden from customer)...' : 'Write a reply to the customer...'}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sending || !replyBody.trim()}
                    className={`px-4 py-2 rounded-lg text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                      isInternal ? 'bg-amber-600 hover:bg-amber-700' : 'bg-brand-600 hover:bg-brand-700'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sending ? 'Sending...' : isInternal ? 'Save Note' : 'Send Reply'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>

        {/* Right: Controls & Linked Context */}
        <div className="space-y-4 text-xs">
          <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-3">
            <h3 className="font-semibold text-stone-800 uppercase tracking-wide">Ticket Controls</h3>
            <div className="space-y-1">
              <label className="text-stone-500 block">Status</label>
              <select
                value={ticket.status}
                onChange={(e) => handlePatch({ status: e.target.value })}
                className="w-full px-2.5 py-2 border border-stone-300 rounded-lg bg-white"
              >
                {TICKET_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-stone-500 block">Priority</label>
              <select
                value={ticket.priority}
                onChange={(e) => handlePatch({ priority: e.target.value })}
                className="w-full px-2.5 py-2 border border-stone-300 rounded-lg bg-white"
              >
                {TICKET_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-stone-500 block">Category</label>
              <select
                value={ticket.category}
                onChange={(e) => handlePatch({ category: e.target.value })}
                className="w-full px-2.5 py-2 border border-stone-300 rounded-lg bg-white"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-stone-500 block">Assigned Staff</label>
              <select
                value={ticket.assignedToId || ''}
                onChange={(e) => handlePatch({ assignedTo: e.target.value || null })}
                className="w-full px-2.5 py-2 border border-stone-300 rounded-lg bg-white"
              >
                <option value="">Unassigned</option>
                {staff.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
              <span className="text-stone-500">SLA Due</span>
              <span className={`font-medium ${ticket.slaBreached ? 'text-rose-600 flex items-center gap-1' : 'text-stone-800'}`}>
                {ticket.slaBreached && <AlertTriangle className="w-3.5 h-3.5" />}
                {formatDateTime(ticket.slaDueAt)}
              </span>
            </div>
          </div>

          {/* Customer */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-2.5">
            <h3 className="font-semibold text-stone-800 uppercase tracking-wide">Customer</h3>
            <div>
              <Link to={`/admin/customers/${ticket.customerId}`} className="font-semibold text-brand-700 hover:underline">
                {ticket.customer?.name || '—'}
              </Link>
              <p className="text-stone-500">{ticket.customer?.mobile}</p>
            </div>
            <div className="flex gap-2">
              {ticket.customer?.mobile && (
                <a
                  href={`tel:${ticket.customer.mobile}`}
                  className="flex-1 py-1.5 px-2.5 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 inline-flex items-center justify-center gap-1"
                >
                  <Phone className="w-3 h-3" />
                  Call
                </a>
              )}
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center justify-center gap-1"
                >
                  WhatsApp
                </a>
              )}
            </div>
          </div>

          {/* Linked Order / Invoice */}
          {(ticket.invoiceNumber || ticket.purchase || ticket.imei) && (
            <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-1.5">
              <h3 className="font-semibold text-stone-800 uppercase tracking-wide">Linked Order</h3>
              {ticket.invoiceNumber && (
                <p className="font-mono text-stone-800">Invoice: {ticket.invoiceNumber}</p>
              )}
              {ticket.purchase?.productName && <p className="text-stone-600">{ticket.purchase.productName}</p>}
              {ticket.imei && <p className="font-mono text-stone-500">IMEI: {ticket.imei}</p>}
              {ticket.purchaseId && (
                <Link to={`/admin/purchases/${ticket.purchaseId}`} className="inline-block text-brand-600 hover:underline pt-1">
                  View Purchase Details →
                </Link>
              )}
            </div>
          )}

          {/* Customer Feedback */}
          {ticket.feedback && (
            <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-1.5">
              <h3 className="font-semibold text-stone-800 uppercase tracking-wide">Customer Feedback</h3>
              <div className="flex items-center gap-0.5 text-amber-500">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} className={`w-4 h-4 ${n <= ticket.feedback.rating ? 'fill-amber-400' : 'text-stone-200'}`} />
                ))}
              </div>
              {ticket.feedback.comment && <p className="text-stone-600">{ticket.feedback.comment}</p>}
            </div>
          )}
        </div>
      </div>

      {/* Resolve Modal */}
      {showResolve && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-md p-5 space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-stone-900">Resolve {ticket.ticketCode}</h2>
            <form onSubmit={handleResolve} className="space-y-3">
              <div className="space-y-1">
                <label className="font-medium text-stone-700 block">Resolution Type *</label>
                <select
                  value={resolveForm.type}
                  onChange={(e) => setResolveForm((f) => ({ ...f, type: e.target.value }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                >
                  {RESOLUTION_TYPES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700 block">Resolution Summary *</label>
                <textarea
                  required
                  rows={3}
                  value={resolveForm.summary}
                  onChange={(e) => setResolveForm((f) => ({ ...f, summary: e.target.value }))}
                  placeholder="Describe what action was taken..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700 block">Reference No (optional)</label>
                <input
                  value={resolveForm.referenceNo}
                  onChange={(e) => setResolveForm((f) => ({ ...f, referenceNo: e.target.value }))}
                  placeholder="Refund / replacement ref number"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowResolve(false)}
                  className="px-4 py-2 rounded-lg border border-stone-200 text-stone-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {resolving ? 'Resolving...' : 'Confirm Resolution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
