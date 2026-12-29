import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '../lib/api.js';
import { CompanionPair } from '../components/MascotAvatars.jsx';
import { AiConnectModal } from '../components/AiConnectModal.jsx';
import { STYLE_OPTIONS } from '@shared/styles.js';

export function OnboardingPage({ profile, onProfileUpdated, onToast }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = profile setup, 2 = connect AI
  const [name, setName] = useState(profile?.name || '');
  const [wearType, setWearType] = useState(profile?.wearType || 'Menswear');
  const [styles, setStyles] = useState(profile?.styles || ['Smart casual']);
  const [town, setTown] = useState(profile?.town || '');
  const [showSizes, setShowSizes] = useState(false);
  const [sizes, setSizes] = useState({
    shirt: profile?.sizes?.shirt || '',
    tshirt: profile?.sizes?.tshirt || '',
    trousers: profile?.sizes?.trousers || '',
    shoes: profile?.sizes?.shoes || '',
    jacket: profile?.sizes?.jacket || '',
    fitNotes: profile?.sizes?.fitNotes || '',
  });
  const [providers, setProviders] = useState([]);
  const [modalProvider, setModalProvider] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile?.id) {
      api.listAi(profile.id).then((r) => setProviders(r.providers || [])).catch(() => {});
    }
  }, [profile?.id]);

  const toggleStyle = (s) => {
    setStyles((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const handleSaveStep1 = async (e) => {
    e.preventDefault();
    if (!profile?.id) return;
    setBusy(true);
    try {
      const res = await api.updateProfile(profile.id, {
        name: name.trim() || profile.name,
        wearType,
        styles: styles.length ? styles : ['Smart casual'],
        town: town.trim() || 'Bengaluru',
        sizes,
        onboarded: true,
      });
      onProfileUpdated(res.profile);
      setStep(2);
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async (payload) => {
    await api.connectAi(profile.id, payload);
    const refreshed = await api.listAi(profile.id);
    setProviders(refreshed.providers || []);
    onToast?.('AI provider connected');
  };

  if (step === 2) {
    return (
      <div className="min-h-screen bg-[#eeecea] text-[#1b2e44] px-6 md:px-10 py-14">
        <div className="mx-auto max-w-[560px]">
          <h1 className="font-display text-[52px] md:text-[60px] leading-none text-[#1b2e44] mb-3">
            Connect your AI
          </h1>
          <p className="text-[14px] text-[#4f5d6d] leading-relaxed mb-8">
            It reads your clothes photos, styles you, and remembers your preferences. Use your own key — encrypted on the server and never shared with other profiles.
          </p>

          <div className="border-t border-[#1b2e44]/15">
            {providers.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between border-b border-[#1b2e44]/15 py-4"
              >
                <div>
                  <div className="font-display text-[26px] leading-none text-[#1b2e44]">{p.label}</div>
                  {p.connected && (
                    <div className="mt-1 text-[12px] text-[#4f5d6d]">Connected · {p.keyHint}</div>
                  )}
                </div>
                {p.connected ? (
                  <span className="text-[13px] font-medium text-[#1b2e44]">Connected</span>
                ) : (
                  <button type="button" className="ed-link text-[14px]" onClick={() => setModalProvider(p)}>
                    Connect
                  </button>
                )}
              </div>
            ))}
          </div>

          <p className="mt-6 text-[13px] text-[#4f5d6d]">
            Without one, you still get a daily outfit from the built-in styling rules.
          </p>

          <div className="mt-6 flex items-center gap-6">
            <button type="button" className="btn-primary" onClick={() => navigate('/app')}>
              {providers.some((p) => p.connected) ? 'Go to Today' : 'Continue to Today'}
            </button>
            <button type="button" className="ed-link text-[14px]" onClick={() => navigate('/app')}>
              Skip for now
            </button>
          </div>
        </div>

        <AiConnectModal
          provider={modalProvider}
          onClose={() => setModalProvider(null)}
          onConnect={handleConnect}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#eeecea] text-[#1b2e44] px-6 md:px-10 py-10">
      <div className="mx-auto max-w-[560px]">
        <h1 className="font-display text-[50px] md:text-[58px] leading-[1.02] text-[#1b2e44] mb-2">
          Let&apos;s set up<br />your profile
        </h1>
        <p className="text-[14px] text-[#4f5d6d] mb-6">
          This takes a minute. You can change everything later.
        </p>

        <div className="mb-6 flex justify-start">
          <CompanionPair pose="wave" size={88} speechLeft="Hey welcome!" />
        </div>

        <form onSubmit={handleSaveStep1} className="space-y-5">
          <div>
            <label htmlFor="ob-name" className="block text-[13px] text-[#4f5d6d] mb-1">Name</label>
            <input
              id="ob-name"
              className="ed-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your first name"
              required
            />
          </div>

          <div>
            <span className="block text-[13px] text-[#4f5d6d] mb-2">What do you wear?</span>
            <div className="flex flex-wrap gap-2">
              {['Menswear', 'Womenswear', 'Both'].map((w) => (
                <button
                  key={w}
                  type="button"
                  className="ed-chip"
                  data-active={wearType === w}
                  onClick={() => setWearType(w)}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-[13px] text-[#4f5d6d] mb-2">Your style, as many as you like</span>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="ed-chip"
                  data-active={styles.includes(s)}
                  onClick={() => toggleStyle(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="ob-town" className="block text-[13px] text-[#4f5d6d] mb-1">
              Nearest town, for the weather
            </label>
            <input
              id="ob-town"
              className="ed-input"
              value={town}
              onChange={(e) => setTown(e.target.value)}
              placeholder="Leeds, Chennai, or Austin"
            />
          </div>

          <div>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-[13px] text-[#1b2e44] hover:underline cursor-pointer"
              onClick={() => setShowSizes((v) => !v)}
            >
              {showSizes ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              Add sizes now
            </button>

            {showSizes && (
              <div className="mt-3 grid grid-cols-2 gap-3 border border-[#1b2e44]/12 bg-[#f4f2ee] p-4">
                {[
                  ['shirt', 'Shirt', '39 / M'],
                  ['tshirt', 'T-shirt', 'L'],
                  ['trousers', 'Trousers', '32'],
                  ['shoes', 'Shoes', 'UK 9'],
                  ['jacket', 'Jacket', '40R'],
                ].map(([key, label, ph]) => (
                  <div key={key}>
                    <label htmlFor={`sz-${key}`} className="block text-[12px] text-[#4f5d6d] mb-1">{label}</label>
                    <input
                      id={`sz-${key}`}
                      className="ed-input min-h-[38px] text-[14px]"
                      value={sizes[key]}
                      onChange={(e) => setSizes({ ...sizes, [key]: e.target.value })}
                      placeholder={ph}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? 'Saving...' : 'Save and continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
