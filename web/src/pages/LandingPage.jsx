import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Pause, Play, ArrowRight, Lock, CloudRain, Sparkles, Calendar } from 'lucide-react';
import { api } from '../lib/api.js';
import { GarmentThumb } from '../components/GarmentCard.jsx';

const HERO_SETS = [
  {
    label: 'Rainy commute · 6 to 12°',
    rationale: 'Terracotta overshirt over navy stripe knit with indigo selvedge denim.',
    items: [
      { id: 'h1', name: 'Navy & cream stripe sweater', category: 'top', color: 'navy', imagePath: '/images/garments/navy-stripe-sweater.png' },
      { id: 'h2', name: 'Terracotta utility overshirt', category: 'outer', color: 'terracotta', imagePath: '/images/garments/terracotta-overshirt.png' },
      { id: 'h3', name: 'Indigo straight selvedge jeans', category: 'bottom', color: 'indigo', imagePath: '/images/garments/indigo-denim-jeans.png' },
      { id: 'h4', name: 'Ecru canvas weekender tote', category: 'accessory', color: 'cream', imagePath: '/images/garments/canvas-weekender-tote.png' },
    ],
  },
  {
    label: 'Client meeting · 14 to 19°',
    rationale: 'Structured navy wool blazer paired with sky Oxford shirt and taupe chinos.',
    items: [
      { id: 'h5', name: 'Navy wool blazer', category: 'outer', color: 'navy', imagePath: '/images/garments/navy-wool-blazer.png' },
      { id: 'h6', name: 'Sky chambray Oxford shirt', category: 'top', color: 'sky', imagePath: '/images/garments/sky-oxford-shirt.png' },
      { id: 'h7', name: 'Taupe pleated chinos', category: 'bottom', color: 'taupe', imagePath: '/images/garments/taupe-chinos.png' },
      { id: 'h8', name: 'Espresso Chelsea boots', category: 'shoes', color: 'brown', imagePath: '/images/garments/brown-chelsea-boots.png' },
    ],
  },
  {
    label: 'Weekend studio · 18 to 23°',
    rationale: 'Sage olive utility shirt layered over crisp linen and off-white sneakers.',
    items: [
      { id: 'h9', name: 'Sage olive utility shirt', category: 'outer', color: 'olive', imagePath: '/images/garments/olive-utility-shirt.png' },
      { id: 'h10', name: 'Off-white relaxed linen shirt', category: 'top', color: 'white', imagePath: '/images/garments/white-linen-shirt.png' },
      { id: 'h11', name: 'Black wool tapered trousers', category: 'bottom', color: 'black', imagePath: '/images/garments/black-tailored-trousers.png' },
      { id: 'h12', name: 'White leather low sneakers', category: 'shoes', color: 'white', imagePath: '/images/garments/white-leather-sneakers.png' },
    ],
  },
];

const PREVIEW_TABS = {
  today: {
    title: 'Monday, dressed',
    sub: '6 to 12° and wet.',
    body: 'The terracotta overshirt gives you a relaxed, sporty feel over the navy stripe knit on a grey, rainy day.',
    items: HERO_SETS[0].items,
  },
  closet: {
    title: 'Add clothes',
    sub: 'Organized across 4 categories: Shirt, T-Shirt, Pant, and Shoes.',
    body: 'Snap clothes with your phone camera, detect colours automatically with Gemini, and tag Cotton or Jean fabrics and Formal or Casual shoes.',
    items: HERO_SETS[1].items,
  },
  calendar: {
    title: 'Week, planned',
    sub: 'Rules apply automatically from Monday to Sunday.',
    body: 'Formal Mon–Wed, Jeans Thu, Navy Polo Fri, Burgundy Polo Sat, and Sunday holiday — auto-filled with Gemini AI without back-to-back repeats.',
    items: HERO_SETS[2].items,
  },
};

const FAQ_ITEMS = [
  {
    q: 'Do I need an AI API key to use My Wardrobe?',
    a: 'No. The built-in rule engine scores weather, formality, colour harmony, pinned items, likes, dislikes, and saved memories out of the box. Connecting OpenAI, Gemini, OpenRouter, or Claude is optional.',
  },
  {
    q: 'Where are my API keys and calendar links stored?',
    a: 'Both are encrypted at rest on the server using AES-256-GCM. Keys are never returned to the browser after saving, and private .ics event titles are mapped locally into dress-code cues so raw event names never leave your server.',
  },
  {
    q: 'How does the virtual try-on preview work?',
    a: 'Upload one consenting portrait in You. Selecting “See it on me” composes an honest studio lookbook preview with your photo and chosen garment cutouts on a neutral backdrop, ready to save as a PNG.',
  },
  {
    q: 'Can one household keep separate closets?',
    a: 'Yes. Each signed-in account can create multiple profiles with their own garments, sizes, weather area, style tags, memories, and AI connections. Switch anytime from the Hello greeting screen.',
  },
];

// Dealt software moment: letters-assemble scroll reveal on the statement band
function LettersAssemble({ text }) {
  const ref = useRef(null);
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setProgress(1);
      return undefined;
    }
    const onScroll = () => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh - rect.top) / (vh * 0.65)));
      setProgress(p);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const chars = text.split('');
  return (
    <p
      ref={ref}
      className="font-display text-[clamp(44px,6.8vw,96px)] leading-[0.98] tracking-[-0.02em] text-[#1b2e44] overflow-hidden"
      aria-label={text}
    >
      {chars.map((ch, idx) => {
        if (ch === ' ') return <span key={idx} aria-hidden="true">&nbsp;</span>;
        const offset = Math.max(0, 1 - Math.min(1, progress * 1.4 - (idx / chars.length) * 0.35));
        const tx = ((idx % 5) - 2) * 14 * offset;
        const ty = ((idx % 3) - 1) * 18 * offset;
        const rot = ((idx % 4) - 1.5) * 6 * offset;
        return (
          <span
            key={idx}
            aria-hidden="true"
            style={{
              display: 'inline-block',
              transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg)`,
              transition: 'transform 120ms linear',
            }}
          >
            {ch}
          </span>
        );
      })}
    </p>
  );
}

export function LandingPage({ user, onAuthSuccess, onToast }) {
  const navigate = useNavigate();
  const [setIdx, setSetIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [previewTab, setPreviewTab] = useState('today');
  const [busyDemo, setBusyDemo] = useState(false);

  useEffect(() => {
    if (paused) return undefined;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;
    const timer = setInterval(() => {
      setSetIdx((prev) => (prev + 1) % HERO_SETS.length);
    }, 2800);
    return () => clearInterval(timer);
  }, [paused]);

  const handleOpenDemo = async () => {
    if (user) {
      navigate('/app');
      return;
    }
    setBusyDemo(true);
    try {
      const res = await api.demo();
      await onAuthSuccess(res);
      onToast?.('Demo workspace ready');
      navigate('/app');
    } catch {
      navigate('/auth');
    } finally {
      setBusyDemo(false);
    }
  };

  const activeSet = HERO_SETS[setIdx];
  const activePreview = PREVIEW_TABS[previewTab];

  return (
    <div className="min-h-screen bg-[#eeecea] text-[#1b2e44]">
      <a className="skip-link" href="#top">Skip to content</a>

      {/* Fixed opaque nav bar */}
      <header className="fixed top-0 inset-x-0 z-30 h-[72px] bg-[#eeecea] border-b border-[#1b2e44]/12">
        <div className="lp-wrap h-full flex items-center justify-between gap-6">
          <a href="#top" className="flex items-center gap-2.5 text-[#1b2e44] whitespace-nowrap">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-[2px] bg-[#1b2e44] text-[#eeecea]" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M2 3h10M2 7h10M2 11h6" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </span>
            <span className="font-display text-[24px] leading-none">My Wardrobe</span>
          </a>

          <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-7 text-[15px] font-medium">
            <a href="#workspace" className="text-[#1b2e44] hover:opacity-70 transition-opacity">Workspace</a>
            <a href="#features" className="text-[#1b2e44] hover:opacity-70 transition-opacity">Features</a>
            <a href="#privacy" className="text-[#1b2e44] hover:opacity-70 transition-opacity">Privacy</a>
            <a href="#faq" className="text-[#1b2e44] hover:opacity-70 transition-opacity">FAQ</a>
          </nav>

          <div className="flex items-center gap-4">
            <Link to={user ? '/profiles' : '/auth'} className="hidden sm:inline-flex text-[15px] font-medium text-[#1b2e44] hover:opacity-70 whitespace-nowrap">
              {user ? 'Profiles' : 'Sign in'}
            </Link>
            <button
              type="button"
              onClick={handleOpenDemo}
              disabled={busyDemo}
              className="btn-primary min-h-[44px] px-5 text-[15px] whitespace-nowrap"
            >
              {user ? 'Open workspace' : busyDemo ? 'Opening...' : 'Open workspace'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* SCREEN 1 — Triptych Hero */}
        <section className="pt-[96px] pb-[48px] min-h-[100svh] flex items-center" aria-labelledby="hero-h">
          <div className="lp-wrap grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-3 space-y-4">
              <h1 id="hero-h" className="font-display text-[48px] lg:text-[58px] leading-[1.0] tracking-[-0.018em] text-[#1b2e44]">
                AI wardrobe and daily outfit stylist
              </h1>
              <p className="text-[16px] leading-[1.5] text-[#4f5d6d] max-w-[30ch]">
                Picks weather-aware outfits from your own closet every morning. Runs free with built-in rules or your own AI key.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative bg-[#e3e0da] border border-[#1b2e44]/12 p-5 md:p-7 min-h-[420px] md:min-h-[520px] flex flex-col justify-between">
                <div className="flex items-center justify-between text-[13px] text-[#4f5d6d]">
                  <span className="font-medium text-[#1b2e44]">{activeSet.label}</span>
                  <span className="font-mono-meta text-[12px]">0{setIdx + 1} / 0{HERO_SETS.length}</span>
                </div>

                <div className="relative my-5 h-[280px] md:h-[340px]">
                  <div
                    key={setIdx}
                    className="grid grid-cols-2 gap-4 h-full items-center transition-opacity duration-300"
                  >
                    {activeSet.items.map((item) => (
                      <div key={item.id} className="h-[126px] md:h-[156px] flex items-center justify-center bg-[#f4f2ee]/70 p-2">
                        <GarmentThumb garment={item} className="h-full w-full" />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <p className="text-[14px] text-[#1b2e44] max-w-[44ch]">{activeSet.rationale}</p>
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    aria-label={paused ? 'Resume outfit rotation' : 'Pause outfit rotation'}
                    className="h-8 w-8 shrink-0 rounded-full bg-[#1b2e44] text-[#eeecea] flex items-center justify-center cursor-pointer hover:bg-[#2a425e] transition-colors"
                  >
                    {paused ? <Play size={13} /> : <Pause size={13} />}
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-3 flex flex-col lg:items-end justify-center gap-3">
              <button
                type="button"
                onClick={handleOpenDemo}
                disabled={busyDemo}
                className="btn-primary w-full lg:w-auto min-h-[58px] px-7 text-[17px]"
              >
                {busyDemo ? 'Opening...' : 'Open workspace'}
                <ArrowRight size={17} />
              </button>
              <Link to="/auth" className="ed-link text-[14px]">
                Create your household
              </Link>
              <p className="text-[13px] text-[#4f5d6d] lg:text-right">
                17 seeded pieces in demo mode.
              </p>
            </div>
          </div>
        </section>

        {/* SCREEN 2 — Live App Frame */}
        <section id="workspace" className="py-[104px] bg-[#e3e0da]/60" aria-labelledby="ws-h">
          <div className="lp-wrap">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <h2 id="ws-h" className="font-display text-[44px] md:text-[52px] leading-[1.02] text-[#1b2e44]">
                  Five calm tabs for every day
                </h2>
                <p className="mt-2 text-[16px] text-[#4f5d6d] max-w-[56ch]">
                  Today suggests the look, Tomorrow plans ahead, Calendar schedules your week, Closet holds your garments, and You keeps sizes, weather, and keys.
                </p>
              </div>
              <div className="flex gap-2" role="tablist" aria-label="Workspace preview tabs">
                {[['today', 'Today'], ['closet', 'Closet'], ['calendar', 'Calendar']].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={previewTab === id}
                    className="ed-chip"
                    data-active={previewTab === id}
                    onClick={() => setPreviewTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#eeecea] border border-[#1b2e44]/16 shadow-sm overflow-hidden">
              <div className="p-7 md:p-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-center min-h-[380px]">
                <div className="md:col-span-5 space-y-4">
                  <h3 className="font-display text-[48px] md:text-[58px] leading-[0.96] text-[#1b2e44]">
                    {activePreview.title}
                  </h3>
                  <p className="text-[15px] text-[#1b2e44]">{activePreview.sub}</p>
                  <p className="text-[15px] text-[#4f5d6d] max-w-[38ch]">{activePreview.body}</p>
                  <button type="button" onClick={handleOpenDemo} className="btn-primary min-h-[40px] px-5 text-[14px]">
                    Open workspace
                  </button>
                </div>

                <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
                  {activePreview.items.map((item) => (
                    <div key={item.id} className="h-[150px] flex items-center justify-center bg-[#f4f2ee] border border-[#1b2e44]/10 p-2">
                      <GarmentThumb garment={item} className="h-full w-full" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="h-[46px] border-t border-[#1b2e44]/12 bg-[#eeecea] flex items-center justify-center gap-8 sm:gap-12 text-[13px]">
                {['Today', 'Tomorrow', 'Calendar', 'Closet', 'You'].map((label) => {
                  const isActive = label.toLowerCase() === previewTab;
                  return (
                    <span
                      key={label}
                      className={`relative h-full flex items-center ${isActive ? 'font-medium text-[#1b2e44]' : 'text-[#4f5d6d]'}`}
                    >
                      {isActive && <span className="absolute top-0 inset-x-[-10px] h-[2px] bg-[#1b2e44]" />}
                      {label}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* SCREEN 3 — 2x2 Features */}
        <section id="features" className="py-[112px]" aria-labelledby="feat-h">
          <div className="lp-wrap">
            <h2 id="feat-h" className="font-display text-[44px] md:text-[52px] leading-[1.02] text-[#1b2e44] mb-3">
              Built around the clothes you own
            </h2>
            <p className="text-[16px] text-[#4f5d6d] max-w-[54ch] mb-10">
              Every control updates the SQLite database directly so pins, laundry status, and preferences persist across visits.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[
                {
                  icon: CloudRain,
                  title: 'Checks today’s forecast first',
                  body: 'Pulls live temperatures and rain probability from Open-Meteo for your town, then flags missing layers or rain-proof shoes.',
                },
                {
                  icon: Lock,
                  title: 'Pins pieces you want to keep',
                  body: 'Tap any garment on the Today rack to lock it. Asking for another outfit reshuffles the rest around your anchor piece.',
                },
                {
                  icon: Sparkles,
                  title: 'Learns colours you like and skip',
                  body: 'Tracks wear freshness and colour contrast automatically. Add explicit notes like “I never wear yellow” so banned colours stay out.',
                },
                {
                  icon: Calendar,
                  title: 'Reads calendar dress cues locally',
                  body: 'Connect a private .ics feed. Meeting, filming, or dinner keywords stay on your server — raw event titles are never sent to AI.',
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <article
                    key={feat.title}
                    className="bg-[#f7f6f3] border border-[#1b2e44]/12 p-8 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <Icon size={22} className="text-[#1b2e44] mb-6" strokeWidth={1.6} />
                    <div>
                      <h3 className="text-[20px] font-medium text-[#1b2e44] mb-2">{feat.title}</h3>
                      <p className="text-[16px] leading-[1.55] text-[#4f5d6d]">{feat.body}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* SCREEN 4 — Dealt Statement Moment + Steps */}
        <section className="py-[112px] bg-[#e3e0da]/55" aria-labelledby="moment-h">
          <div className="lp-wrap space-y-12">
            <h2 id="moment-h" className="sr-only">How My Wardrobe works</h2>
            <LettersAssemble text="Dress from what you own" />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-[#1b2e44]/15 pt-8">
              <div>
                <p className="font-mono-meta text-[13px] text-[#4f5d6d] mb-2">Step 01</p>
                <h3 className="text-[20px] font-medium text-[#1b2e44] mb-2">Photograph or paste items</h3>
                <p className="text-[16px] text-[#4f5d6d]">
                  Upload flat-lay photos for in-browser background removal, paste a shop link, or type pieces manually.
                </p>
              </div>
              <div>
                <p className="font-mono-meta text-[13px] text-[#4f5d6d] mb-2">Step 02</p>
                <h3 className="text-[20px] font-medium text-[#1b2e44] mb-2">Set your day and sizes</h3>
                <p className="text-[16px] text-[#4f5d6d]">
                  Save shirt, trouser, shoe, and fit notes alongside your town, occasions, and budget limits for wardrobe gaps.
                </p>
              </div>
              <div>
                <p className="font-mono-meta text-[13px] text-[#4f5d6d] mb-2">Step 03</p>
                <h3 className="text-[20px] font-medium text-[#1b2e44] mb-2">Confirm, shuffle, or plan ahead</h3>
                <p className="text-[16px] text-[#4f5d6d]">
                  Tap Wear this to log the outfit and increment wear counts, save tomorrow&apos;s pair, or auto-fill the week in Calendar.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SCREEN 5 — BYO-AI & Privacy Split */}
        <section id="privacy" className="py-[112px]" aria-labelledby="priv-h">
          <div className="lp-wrap grid grid-cols-1 md:grid-cols-12 gap-12 items-start">
            <div className="md:col-span-6 space-y-4">
              <h2 id="priv-h" className="font-display text-[44px] md:text-[52px] leading-[1.02] text-[#1b2e44]">
                Bring your own AI, encrypted at rest
              </h2>
              <p className="text-[16px] text-[#4f5d6d] max-w-[48ch]">
                Every provider key is encrypted server-side with AES-256-GCM and scoped to one profile. Skip AI setup completely to run My Wardrobe&apos;s deterministic stylist rules free.
              </p>
              <Link to="/privacy" className="ed-link text-[15px]">Read the privacy summary</Link>
            </div>

            <div className="md:col-span-6 border-t border-[#1b2e44]/15">
              {[
                { name: 'ChatGPT (OpenAI)', detail: 'Styling advice and optional try-on support', icon: '/assets/icons/openai.svg' },
                { name: 'Gemini (Google AI)', detail: 'Fast text styling via your own studio key', icon: null },
                { name: 'OpenRouter', detail: 'Route one key across open and frontier models', icon: null },
                { name: 'Claude (Anthropic)', detail: 'Nuanced wardrobe prose with strict privacy', icon: '/assets/icons/anthropic.svg' },
              ].map((p) => (
                <div key={p.name} className="flex items-center justify-between gap-4 border-b border-[#1b2e44]/15 py-4">
                  <div className="flex items-center gap-3">
                    {p.icon ? (
                      <img src={p.icon} alt="" className="h-6 w-6 object-contain" />
                    ) : (
                      <span className="h-6 w-6 rounded-[2px] bg-[#1b2e44] text-[#eeecea] text-[11px] font-medium flex items-center justify-center" aria-hidden="true">
                        {p.name.slice(0, 1)}
                      </span>
                    )}
                    <div>
                      <div className="text-[16px] font-medium text-[#1b2e44]">{p.name}</div>
                      <div className="text-[14px] text-[#4f5d6d]">{p.detail}</div>
                    </div>
                  </div>
                  <span className="text-[13px] text-[#4f5d6d] shrink-0">Optional</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SCREEN 6 — Open Editorial FAQ */}
        <section id="faq" className="py-[104px] bg-[#e3e0da]/55" aria-labelledby="faq-h">
          <div className="lp-wrap grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-4">
              <h2 id="faq-h" className="font-display text-[44px] md:text-[52px] leading-[1.02] text-[#1b2e44]">
                Questions and answers
              </h2>
            </div>
            <div className="md:col-span-8 border-t border-[#1b2e44]/15">
              {FAQ_ITEMS.map((item) => (
                <div key={item.q} className="border-b border-[#1b2e44]/15 py-5">
                  <h3 className="text-[18px] font-medium text-[#1b2e44] mb-1.5">{item.q}</h3>
                  <p className="text-[16px] leading-[1.55] text-[#4f5d6d]">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* SCREEN 7 — Close-Word + Footer-Dark */}
      <footer className="bg-[#1b2e44] text-[#eeecea] pt-[96px] pb-[48px]">
        <div className="lp-wrap flex flex-col justify-between gap-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 border-b border-[#eeecea]/15 pb-12">
            <div>
              <h2 className="font-display text-[48px] md:text-[64px] leading-none text-[#eeecea] mb-3">
                Sort tomorrow&apos;s outfit tonight
              </h2>
              <p className="text-[16px] text-[#b5bcc4]">
                Open the seeded demo household or create your own private closet.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenDemo}
              className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-[2px] bg-[#eeecea] text-[#1b2e44] font-medium text-[16px] cursor-pointer hover:bg-white transition-colors shrink-0"
            >
              Open workspace
              <ArrowRight size={17} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 items-end">
            <div className="md:col-span-6">
              <div className="font-display text-[clamp(72px,11vw,148px)] leading-[0.86] tracking-[-0.03em] text-[#eeecea]">
                My Wardrobe
              </div>
            </div>
            <div className="md:col-span-3 space-y-2 text-[14px]">
              <h3 className="text-[#b5bcc4] font-medium mb-2">Product</h3>
              <div><a href="#workspace" className="hover:underline">Workspace</a></div>
              <div><a href="#features" className="hover:underline">Features</a></div>
              <div><a href="#privacy" className="hover:underline">Privacy &amp; AI</a></div>
              <div><a href="#faq" className="hover:underline">FAQ</a></div>
            </div>
            <div className="md:col-span-3 space-y-2 text-[14px]">
              <h3 className="text-[#b5bcc4] font-medium mb-2">Account</h3>
              <div><Link to="/auth" className="hover:underline">Sign in</Link></div>
              <div><Link to="/privacy" className="hover:underline">Privacy</Link></div>
              <div><Link to="/terms" className="hover:underline">Terms</Link></div>
              <div className="pt-2 text-[#b5bcc4] text-[13px]">My Wardrobe · 2026</div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
