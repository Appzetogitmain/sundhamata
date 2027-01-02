import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Phone, User } from 'lucide-react';
import { publicApi } from '../../services/api/apiClient';

const AUTO_RESET_SECONDS = 4;

/**
 * Isolated counter-tablet Walk-in Customer Form (/walk-in).
 * - Only collects Name and Mobile Number.
 * - Completely decoupled from AdminLayout, UserLayout, and any auth sessions.
 * - Contains zero navigation links to /admin or the customer app.
 */
export const WalkInFormPage = () => {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [website, setWebsite] = useState(''); // hidden honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [countdown, setCountdown] = useState(AUTO_RESET_SECONDS);
  const nameRef = useRef(null);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Welcome · Sundhamata Mobile';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  useEffect(() => {
    if (!submitted) return undefined;
    const tick = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          setSubmitted(false);
          setName('');
          setMobile('');
          setWebsite('');
          setError('');
          setTimeout(() => nameRef.current?.focus(), 60);
          return AUTO_RESET_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [submitted]);

  const handleReset = () => {
    setSubmitted(false);
    setName('');
    setMobile('');
    setWebsite('');
    setError('');
    setCountdown(AUTO_RESET_SECONDS);
    setTimeout(() => nameRef.current?.focus(), 60);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const cleanedMobile = mobile.replace(/\D/g, '').slice(0, 10);

    if (trimmedName.length < 2) {
      setError('Please enter your full name.');
      nameRef.current?.focus();
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanedMobile)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      await publicApi.post('/public/walk-in', {
        name: trimmedName,
        mobile: cleanedMobile,
        ...(website ? { website } : {}),
      });
      setCountdown(AUTO_RESET_SECONDS);
      setSubmitted(true);
    } catch (err) {
      setError(err.message || 'Could not submit your details. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-gradient-to-br from-amber-50 via-stone-50 to-orange-50 flex items-center justify-center p-4 sm:p-8 select-none">
      <div className="w-full max-w-lg bg-white rounded-3xl border border-stone-200/90 shadow-xl shadow-stone-900/5 overflow-hidden">
        {/* Branding Header (no links) */}
        <div className="px-6 sm:px-8 pt-8 pb-5 text-center border-b border-stone-100 bg-stone-50/40">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-black p-1 shadow-md overflow-hidden mb-3">
            <img
              src="/logo.png"
              alt="Sundhamata Mobile"
              className="w-full h-full object-contain rounded-xl"
              draggable={false}
            />
          </div>
          <div className="flex items-baseline justify-center gap-1.5">
            <span className="text-xl sm:text-2xl font-black tracking-tight text-stone-900">
              SUNDHAMATA
            </span>
            <span className="text-xl sm:text-2xl font-bold text-brand-600">MOBILE</span>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 mt-1">
            {submitted ? 'Your visit has been recorded' : 'Welcome! Please enter your details'}
          </p>
        </div>

        <div className="p-6 sm:p-8">
          {submitted ? (
            <div className="py-6 text-center space-y-5">
              <div className="w-20 h-20 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <CheckCircle2 className="w-11 h-11 text-emerald-600" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold text-stone-900">Thank You for Visiting!</h1>
                <p className="text-sm text-stone-500">
                  Our team will be happy to assist you.
                </p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="w-full py-3.5 px-6 rounded-2xl bg-stone-900 hover:bg-stone-800 active:scale-[0.99] text-white text-base font-semibold transition-all cursor-pointer"
              >
                Next Customer ({countdown}s)
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} autoComplete="off" noValidate className="space-y-5">
              {/* Hidden honeypot field against bots */}
              <div className="absolute -left-[9999px] opacity-0 pointer-events-none" aria-hidden="true">
                <label htmlFor="walkin-website">Website</label>
                <input
                  id="walkin-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="walkin-name" className="block text-sm font-semibold text-stone-800">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-5 h-5 text-stone-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={nameRef}
                    id="walkin-name"
                    name="walkin_customer_name"
                    type="text"
                    required
                    maxLength={80}
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter your name"
                    className="w-full pl-12 pr-4 py-3.5 rounded-2xl border border-stone-300 bg-white text-base text-stone-900 placeholder:text-stone-400 focus:outline-hidden focus:border-brand-600 focus:ring-4 focus:ring-brand-500/10 transition-all"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="walkin-mobile" className="block text-sm font-semibold text-stone-800">
                  Contact Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <Phone className="w-5 h-5 text-stone-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <span className="absolute left-11 text-base font-semibold text-stone-500 pointer-events-none">
                    +91
                  </span>
                  <input
                    id="walkin-mobile"
                    name="walkin_customer_mobile"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    autoComplete="off"
                    enterKeyHint="done"
                    value={mobile}
                    onChange={(e) => {
                      setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                      if (error) setError('');
                    }}
                    placeholder="10-digit mobile number"
                    className="w-full pl-[5.25rem] pr-4 py-3.5 rounded-2xl border border-stone-300 bg-white text-base font-medium text-stone-900 tabular-nums tracking-wide placeholder:font-normal placeholder:tracking-normal placeholder:text-stone-400 focus:outline-hidden focus:border-brand-600 focus:ring-4 focus:ring-brand-500/10 transition-all"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-4 px-6 rounded-2xl bg-brand-600 hover:bg-brand-700 active:scale-[0.99] text-white text-base font-bold shadow-md shadow-brand-600/20 disabled:opacity-60 transition-all cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
