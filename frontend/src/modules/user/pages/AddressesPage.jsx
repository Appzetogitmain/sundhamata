import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Check,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { userService } from '../../../services/userService';

const LABELS = [
  { value: 'Home', icon: Home },
  { value: 'Work', icon: Briefcase },
  { value: 'Other', icon: MapPin },
];

const emptyForm = (user) => ({
  label: 'Home',
  name: user?.name || '',
  mobile: (user?.mobile || '').replace(/^\+91/, ''),
  addressLine: '',
  city: '',
  state: '',
  pincode: '',
  isDefault: false,
});

export const AddressesPage = () => {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const [addresses, setAddresses] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => emptyForm(user));
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pinLoading, setPinLoading] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    userService
      .listAddresses()
      .then(setAddresses)
      .catch(() => setAddresses([]));
  }, []);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm(user));
    setError('');
    setNote('');
    setShowForm(true);
  };

  const openEdit = (addr) => {
    setEditingId(addr.id);
    setForm({
      label: addr.label || 'Home',
      name: addr.name || '',
      mobile: addr.mobile || '',
      addressLine: addr.addressLine || '',
      city: addr.city || '',
      state: addr.state || '',
      pincode: addr.pincode || '',
      isDefault: Boolean(addr.isDefault),
    });
    setError('');
    setNote('');
    setShowForm(true);
  };

  const handlePincodeChange = async (e) => {
    const pincode = e.target.value.replace(/\D/g, '').slice(0, 6);
    setForm((prev) => ({ ...prev, pincode }));
    if (/^[1-9]\d{5}$/.test(pincode)) {
      setPinLoading(true);
      setNote('');
      try {
        const info = await userService.lookupPincode(pincode);
        setForm((prev) => ({
          ...prev,
          city: info.city || prev.city,
          state: info.state || prev.state,
        }));
        if (info.city) setNote(`Found: ${info.city}${info.state ? `, ${info.state}` : ''}`);
      } catch {
        setNote('Could not auto-fill pincode. Enter city manually.');
      } finally {
        setPinLoading(false);
      }
    }
  };

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setError('Location is not available on this device.');
      return;
    }
    setLocating(true);
    setError('');
    setNote('');
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const found = await userService.addressFromLocation(coords.latitude, coords.longitude);
          setForm((prev) => ({
            ...prev,
            addressLine: found.address || prev.addressLine,
            city: found.city || prev.city,
            state: found.state || prev.state,
            pincode: found.pincode || prev.pincode,
          }));
          setNote('Filled from current location. Add house/flat number if needed.');
        } catch (err) {
          setError(err.message || 'Could not detect address.');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setError('Allow location permission or enter your address manually.');
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        label: form.label,
        name: form.name.trim(),
        mobile: form.mobile.trim(),
        addressLine: form.addressLine.trim(),
        city: form.city.trim(),
        ...(form.state.trim() ? { state: form.state.trim() } : {}),
        pincode: form.pincode.trim(),
        isDefault: Boolean(form.isDefault),
      };
      const next = editingId
        ? await userService.updateAddress(editingId, payload)
        : await userService.addAddress(payload);
      setAddresses(next);
      setShowForm(false);
      setEditingId(null);
      await refreshUser().catch(() => {});
    } catch (err) {
      setError(err.message || 'Could not save address.');
    } finally {
      setSaving(false);
    }
  };

  const setAsDefault = async (id) => {
    try {
      const next = await userService.updateAddress(id, { isDefault: true });
      setAddresses(next);
      await refreshUser().catch(() => {});
    } catch (err) {
      setError(err.message || 'Could not set default address.');
    }
  };

  const removeAddress = async (id) => {
    try {
      const next = await userService.deleteAddress(id);
      setAddresses(next);
      await refreshUser().catch(() => {});
    } catch (err) {
      setError(err.message || 'Could not remove address.');
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#FAF6F2] w-full min-w-0 max-w-full pb-8">
      <header className="sticky top-0 z-20 bg-gradient-to-br from-[#c06526] via-[#b55b1f] to-[#8c4113] text-white px-3 py-3 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => navigate('/profile')} className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer" aria-label="Back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[15px] font-bold">Saved Addresses</h1>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={openAdd}
            className="px-3 py-1.5 rounded-full bg-white/18 hover:bg-white/28 border border-white/25 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        )}
      </header>

      <div className="p-4 space-y-3 text-xs">
        {error && (
          <div className="px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
            {error}
          </div>
        )}

        {showForm ? (
          <form onSubmit={handleSave} className="bg-white rounded-2xl ring-1 ring-stone-900/5 shadow-xs p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">{editingId ? 'Edit Address' : 'Add New Address'}</h2>
              <button
                type="button"
                disabled={locating}
                onClick={handleUseLocation}
                className="text-[11px] font-bold text-[#b55b1f] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                Use GPS
              </button>
            </div>

            {note && <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">{note}</p>}

            <div className="flex gap-2">
              {LABELS.map(({ value, icon: Icon }) => {
                const active = form.label === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, label: value }))}
                    className={`flex-1 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      active ? 'bg-[#b55b1f]/10 border-[#b55b1f] text-[#b55b1f]' : 'bg-stone-50 border-stone-200 text-stone-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {value}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Full Name *" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-[#b55b1f]" />
              <input required placeholder="Mobile (10 digits) *" value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} className="px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-[#b55b1f]" />
            </div>

            <textarea required rows={2} placeholder="House / Flat / Street / Landmark *" value={form.addressLine} onChange={(e) => setForm((p) => ({ ...p, addressLine: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg resize-none focus:outline-hidden focus:border-[#b55b1f]" />

            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <input required maxLength={6} inputMode="numeric" placeholder="Pincode (6 digits) *" value={form.pincode} onChange={handlePincodeChange} className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-[#b55b1f]" />
                {pinLoading && <Loader2 className="w-3.5 h-3.5 text-[#b55b1f] animate-spin absolute right-2.5 top-2.5" />}
              </div>
              <input required placeholder="City *" value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} className="px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-[#b55b1f]" />
            </div>

            <input placeholder="State (optional)" value={form.state} onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-[#b55b1f]" />

            <label className="flex items-center gap-2 cursor-pointer text-stone-700 font-medium">
              <input
                type="checkbox"
                checked={form.isDefault}
                onChange={(e) => setForm((p) => ({ ...p, isDefault: e.target.checked }))}
                className="w-4 h-4 accent-[#b55b1f]"
              />
              Set as default delivery address
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingId(null);
                  setError('');
                }}
                className="flex-1 py-2.5 rounded-xl border border-stone-300 text-stone-700 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-[#b55b1f] hover:bg-[#964917] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Address'}
              </button>
            </div>
          </form>
        ) : (
          <>
            {!addresses && (
              <div className="space-y-2.5">
                {[0, 1].map((i) => <div key={i} className="h-28 rounded-2xl bg-white ring-1 ring-stone-900/5 animate-pulse" />)}
              </div>
            )}

            {addresses?.length === 0 && (
              <div className="bg-white rounded-2xl ring-1 ring-stone-900/5 p-8 text-center space-y-3 shadow-xs">
                <div className="w-12 h-12 rounded-2xl bg-[#b55b1f]/10 text-[#b55b1f] mx-auto flex items-center justify-center">
                  <MapPin className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-stone-900">No saved addresses yet</h2>
                  <p className="text-xs text-stone-500 mt-0.5">Add your Home or Work address for fast 1-tap checkout.</p>
                </div>
                <button
                  type="button"
                  onClick={openAdd}
                  className="px-5 py-2.5 rounded-xl bg-[#b55b1f] hover:bg-[#964917] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add Delivery Address
                </button>
              </div>
            )}

            {addresses?.map((addr) => {
              const Icon = LABELS.find((l) => l.value === addr.label)?.icon ?? MapPin;
              return (
                <div
                  key={addr.id}
                  className={`bg-white rounded-2xl p-4 shadow-xs space-y-2.5 ${
                    addr.isDefault ? 'ring-2 ring-[#b55b1f]/40' : 'ring-1 ring-stone-900/6'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-[#b55b1f]/10 text-[#b55b1f] flex items-center justify-center">
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-xs font-bold text-stone-900">{addr.label}</span>
                      {addr.isDefault && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 inline-flex items-center gap-0.5">
                          <Check className="w-2.5 h-2.5 stroke-[3]" /> Default
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(addr)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-[#b55b1f] hover:bg-stone-100 cursor-pointer"
                        aria-label="Edit address"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeAddress(addr.id)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-stone-100 cursor-pointer"
                        aria-label="Delete address"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="text-stone-600 leading-relaxed space-y-0.5">
                    <p className="font-semibold text-stone-900">
                      {addr.name} <span className="font-normal text-stone-400">· {addr.mobile}</span>
                    </p>
                    <p>{addr.addressLine}</p>
                    <p>{[addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')}</p>
                  </div>

                  {!addr.isDefault && (
                    <button
                      type="button"
                      onClick={() => setAsDefault(addr.id)}
                      className="text-[11px] font-bold text-[#b55b1f] hover:underline cursor-pointer"
                    >
                      Set as Default
                    </button>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
};
