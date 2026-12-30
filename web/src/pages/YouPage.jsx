import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { AiConnectModal } from '../components/AiConnectModal.jsx';
import { STYLE_OPTIONS } from '@shared/styles.js';

export function YouPage({ profile, onProfileUpdated, onRefreshAuth, onLogout, onToast }) {
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const camRef = useRef(null);

  const [name, setName] = useState(profile?.name || '');
  const [wearType, setWearType] = useState(profile?.wearType || 'Menswear');
  const [styles, setStyles] = useState(profile?.styles || []);
  const [photoConsent, setPhotoConsent] = useState(Boolean(profile?.photoConsent));

  const [sizes, setSizes] = useState({
    shirt: profile?.sizes?.shirt || '',
    tshirt: profile?.sizes?.tshirt || '',
    trousers: profile?.sizes?.trousers || '',
    shoes: profile?.sizes?.shoes || '',
    jacket: profile?.sizes?.jacket || '',
    fitNotes: profile?.sizes?.fitNotes || '',
  });

  const [day, setDay] = useState({
    area: profile?.day?.area || profile?.town || '',
    morningAlertTime: profile?.day?.morningAlertTime || '07:30',
    morningAlertEnabled: Boolean(profile?.day?.morningAlertEnabled),
  });

  const [calendarUrl, setCalendarUrl] = useState('');
  const [memoryNote, setMemoryNote] = useState('');

  const [providers, setProviders] = useState([]);
  const [modalProvider, setModalProvider] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadAi = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const res = await api.listAi(profile.id);
      setProviders(res.providers || []);
    } catch {
      // ignore
    }
  }, [profile?.id]);

  useEffect(() => {
    loadAi();
  }, [loadAi]);

  useEffect(() => {
    if (!profile) return;
    setName(profile.name || '');
    setWearType(profile.wearType || 'Menswear');
    setStyles(profile.styles || []);
    setPhotoConsent(Boolean(profile.photoConsent));
    setSizes({
      shirt: profile.sizes?.shirt || '',
      tshirt: profile.sizes?.tshirt || '',
      trousers: profile.sizes?.trousers || '',
      shoes: profile.sizes?.shoes || '',
      jacket: profile.sizes?.jacket || '',
      fitNotes: profile.sizes?.fitNotes || '',
    });
    setDay({
      area: profile.day?.area || profile.town || '',
      morningAlertTime: profile.day?.morningAlertTime || '07:30',
      morningAlertEnabled: Boolean(profile.day?.morningAlertEnabled),
    });
  }, [profile]);

  const toggleStyle = (s) => {
    setStyles((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const res = await api.updateProfile(profile.id, { name, wearType, styles });
    onProfileUpdated(res.profile);
    await onRefreshAuth();
    onToast?.('Saved profile');
  };

  const handleSaveSizes = async (e) => {
    e.preventDefault();
    const res = await api.updateProfile(profile.id, { sizes });
    onProfileUpdated(res.profile);
    onToast?.('Saved sizes');
  };

  const handleSaveDay = async (e) => {
    e.preventDefault();
    const res = await api.updateProfile(profile.id, { day, town: day.area });
    onProfileUpdated(res.profile);
    onToast?.('Saved area and morning alert');
  };

  const handleAlertPermission = async () => {
    if (!('Notification' in window)) {
      onToast?.('Browser alerts are not supported on this device');
      return;
    }
    const perm = await Notification.requestPermission();
    onToast?.(perm === 'granted' ? 'Alerts enabled for this device' : 'Alert permission was declined');
  };

  const handleUploadPhoto = async (file) => {
    if (!file) return;
    if (!photoConsent) {
      onToast?.('Please confirm consent before uploading a portrait');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.uploadProfilePhoto(profile.id, {
          dataUrl: reader.result,
          consent: true,
        });
        onProfileUpdated(res.profile);
        onToast?.('Updated your photo');
      } catch (err) {
        onToast?.(err.message || 'Could not upload photo');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = async () => {
    const res = await api.deleteProfilePhoto(profile.id);
    onProfileUpdated(res.profile);
    onToast?.('Photo removed');
  };

  const handleConnectCalendar = async (e) => {
    e.preventDefault();
    if (!calendarUrl.trim()) return;
    try {
      const res = await api.connectCalendar(profile.id, calendarUrl.trim());
      setCalendarUrl('');
      const refreshed = await api.getProfile(profile.id);
      onProfileUpdated(refreshed.profile);
      onToast?.(`Calendar synced (${res.todayEventsCount} event${res.todayEventsCount === 1 ? '' : 's'} today)`);
    } catch (err) {
      onToast?.(err.message || 'Calendar sync failed');
    }
  };

  const handleDisconnectCalendar = async () => {
    await api.disconnectCalendar(profile.id);
    const refreshed = await api.getProfile(profile.id);
    onProfileUpdated(refreshed.profile);
    onToast?.('Calendar disconnected');
  };

  const handleAddMemory = async (e) => {
    e.preventDefault();
    if (!memoryNote.trim()) return;
    try {
      const res = await api.addMemory(profile.id, memoryNote.trim());
      setMemoryNote('');
      onProfileUpdated(res.profile);
      onToast?.('Saved to memory');
    } catch (err) {
      onToast?.(err.message || 'Could not save memory');
    }
  };

  const handleDeleteMemory = async (memId) => {
    const res = await api.deleteMemory(profile.id, memId);
    onProfileUpdated(res.profile);
  };

  const handleResetLearned = async () => {
    const res = await api.resetLearned(profile.id);
    onProfileUpdated(res.profile);
    onToast?.('Reset learned choices');
  };

  const handleConnectAi = async (payload) => {
    await api.connectAi(profile.id, payload);
    await loadAi();
    onToast?.('AI key encrypted & saved');
  };

  const handleTestAi = async (providerId) => {
    setTestingId(providerId);
    try {
      const res = await api.testAi(profile.id, providerId);
      onToast?.(`Connection OK (${res.model})`);
      await loadAi();
    } catch (err) {
      onToast?.(err.message || 'Connection test failed');
    } finally {
      setTestingId(null);
    }
  };

  const handleDisconnectAi = async (providerId) => {
    await api.disconnectAi(profile.id, providerId);
    await loadAi();
    onToast?.('Disconnected provider');
  };

  const handleDeleteProfile = async () => {
    try {
      await api.deleteProfile(profile.id);
      await onRefreshAuth();
      navigate('/profiles');
    } catch (err) {
      onToast?.(err?.message || 'Could not delete profile.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between">
        <h1 className="font-display text-[56px] md:text-[64px] leading-none text-[#1b2e44]">
          {profile?.name || 'You'}
        </h1>
        <div className="flex items-center gap-4 mb-2">
          <a
            href={`/api/profiles/${profile?.id}/export`}
            className="ed-link text-[13px]"
          >
            <Download size={13} /> Export JSON
          </a>
          <button type="button" onClick={onLogout} className="ed-link text-[13px]">
            Sign out
          </button>
        </div>
      </div>

      {/* Two-column editorial grid matching detail_profile_top/bottom.png */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-12 items-start">
        {/* LEFT COLUMN */}
        <div className="space-y-10">
          {/* Profile */}
          <section>
            <h2 className="font-display text-[30px] leading-none text-[#1b2e44] mb-4">Profile</h2>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label htmlFor="pf-name" className="block text-[12px] text-[#4f5d6d] mb-1">Name</label>
                <input id="pf-name" className="ed-input" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>

              <div>
                <span className="block text-[12px] text-[#4f5d6d] mb-1.5">What do you wear?</span>
                <div className="flex flex-wrap gap-2">
                  {['Menswear', 'Womenswear', 'Both'].map((w) => (
                    <button key={w} type="button" className="ed-chip" data-active={wearType === w} onClick={() => setWearType(w)}>
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[12px] text-[#4f5d6d] mb-1.5">Your style, as many as you like</span>
                <div className="flex flex-wrap gap-2">
                  {STYLE_OPTIONS.map((s) => (
                    <button key={s} type="button" className="ed-chip" data-active={styles.includes(s)} onClick={() => toggleStyle(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <button type="submit" className="btn-primary w-full">Save profile</button>
              <div>
                <Link to="/profiles" className="ed-link text-[13px]">Switch or add a profile</Link>
              </div>
            </form>
          </section>

          {/* Your photo */}
          <section id="photo">
            <h2 className="font-display text-[30px] leading-none text-[#1b2e44] mb-3">Your photo</h2>
            {profile?.photoPath ? (
              <div className="mb-3 w-[160px] h-[200px] overflow-hidden bg-[#e3e0da] border border-[#1b2e44]/10">
                <img src={profile.photoPath} alt={profile.name} className="h-full w-full object-cover object-top" />
              </div>
            ) : (
              <div className="mb-3 w-[160px] h-[160px] flex items-center justify-center bg-[#e3e0da] border border-dashed border-[#1b2e44]/25 text-[13px] text-[#4f5d6d] text-center p-3">
                No portrait yet
              </div>
            )}
            <p className="text-[13px] text-[#4f5d6d] mb-3 max-w-[40ch]">
              Tap &ldquo;See it on me&rdquo; under an outfit to preview it with your photo. Stored locally on this server.
            </p>
            <label className="flex items-start gap-2 text-[13px] text-[#1b2e44] mb-3 cursor-pointer">
              <input
                type="checkbox"
                checked={photoConsent}
                onChange={(e) => {
                  setPhotoConsent(e.target.checked);
                  api.updateProfile(profile.id, { photoConsent: e.target.checked }).then((r) => onProfileUpdated(r.profile));
                }}
                className="mt-0.5 h-4 w-4 accent-[#1b2e44]"
              />
              <span>This is me, or an adult who has agreed</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn-primary min-h-[38px] text-[13px]" onClick={() => camRef.current?.click()}>
                Take a new photo
              </button>
              <button type="button" className="ed-link text-[13px]" onClick={() => fileRef.current?.click()}>
                Choose a photo
              </button>
              {profile?.photoPath && (
                <button type="button" className="ed-link text-[13px]" onClick={handleRemovePhoto}>
                  Remove
                </button>
              )}
              <input ref={camRef} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => handleUploadPhoto(e.target.files?.[0])} />
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadPhoto(e.target.files?.[0])} />
            </div>
          </section>

          {/* Your AI */}
          <section id="ai">
            <h2 className="font-display text-[30px] leading-none text-[#1b2e44] mb-2">Your AI</h2>
            <p className="text-[13px] text-[#4f5d6d] mb-4">
              It reads your clothes requests and enriches advice. Calendar event titles are never sent.
            </p>
            <div className="border-t border-[#1b2e44]/15">
              {providers.map((p) => (
                <div key={p.id} className="border-b border-[#1b2e44]/15 py-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[22px] text-[#1b2e44]">{p.label}</span>
                    {p.connected ? (
                      <span className="text-[12px] text-[#4f5d6d]">Connected</span>
                    ) : (
                      <button type="button" className="ed-link text-[13px]" onClick={() => setModalProvider(p)}>
                        Connect
                      </button>
                    )}
                  </div>
                  {p.connected && (
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#4f5d6d]">
                      <span className="font-mono-meta">{p.keyHint}{p.model ? ` · ${p.model}` : ''}</span>
                      <button
                        type="button"
                        className="ed-link text-[12px]"
                        onClick={() => handleTestAi(p.id)}
                        disabled={testingId === p.id}
                      >
                        {testingId === p.id ? 'Testing...' : 'Test'}
                      </button>
                      <button
                        type="button"
                        className="ed-link text-[12px]"
                        onClick={() => handleDisconnectAi(p.id)}
                      >
                        Disconnect
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[12px] text-[#4f5d6d]">
              Without a connected key, My Wardrobe runs its built-in rule-based stylist free and offline.
            </p>
          </section>
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-10">
          {/* Your sizes */}
          <section>
            <h2 className="font-display text-[30px] leading-none text-[#1b2e44] mb-4">Your sizes</h2>
            <form onSubmit={handleSaveSizes} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                {[
                  ['shirt', 'Shirt', '39'],
                  ['tshirt', 'T-shirt', 'L'],
                  ['trousers', 'Trousers', '32'],
                  ['shoes', 'Shoes', 'UK 10'],
                  ['jacket', 'Jacket', '40R'],
                ].map(([key, label, ph]) => (
                  <div key={key}>
                    <label htmlFor={`you-sz-${key}`} className="block text-[12px] text-[#4f5d6d] mb-1">{label}</label>
                    <input
                      id={`you-sz-${key}`}
                      className="ed-input"
                      value={sizes[key]}
                      onChange={(e) => setSizes({ ...sizes, [key]: e.target.value })}
                      placeholder={ph}
                    />
                  </div>
                ))}
              </div>
              <div>
                <label htmlFor="you-fit" className="block text-[12px] text-[#4f5d6d] mb-1">Fit notes</label>
                <input
                  id="you-fit"
                  className="ed-input"
                  value={sizes.fitNotes}
                  onChange={(e) => setSizes({ ...sizes, fitNotes: e.target.value })}
                  placeholder="Zara runs small, take L"
                />
              </div>
              <button type="submit" className="btn-primary w-full">Save sizes</button>
            </form>
          </section>

          {/* Your day */}
          <section>
            <h2 className="font-display text-[30px] leading-none text-[#1b2e44] mb-4">Your day</h2>
            <form onSubmit={handleSaveDay} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="you-area" className="block text-[12px] text-[#4f5d6d] mb-1">Your area</label>
                  <input
                    id="you-area"
                    className="ed-input"
                    value={day.area}
                    onChange={(e) => setDay({ ...day, area: e.target.value })}
                    placeholder="Surrey, Chennai, London"
                  />
                </div>
                <div>
                  <label htmlFor="you-alert-time" className="block text-[12px] text-[#4f5d6d] mb-1">Morning alert</label>
                  <input
                    id="you-alert-time"
                    type="time"
                    className="ed-input"
                    value={day.morningAlertTime}
                    onChange={(e) => setDay({ ...day, morningAlertTime: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="btn-primary w-full">Save</button>
              <label className="flex items-center gap-2 text-[13px] text-[#1b2e44] cursor-pointer">
                <input
                  type="checkbox"
                  checked={day.morningAlertEnabled}
                  onChange={(e) => setDay({ ...day, morningAlertEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1b2e44]"
                />
                Send me the morning alert
              </label>
              <button type="button" onClick={handleAlertPermission} className="ed-link text-[13px]">
                Turn on alerts for this device
              </button>
            </form>
          </section>

          {/* Calendar */}
          <section>
            <h2 className="font-display text-[30px] leading-none text-[#1b2e44] mb-2">Calendar</h2>
            <p className="text-[13px] text-[#4f5d6d] mb-3">
              Paste your private iCal (.ics) address. Dress-code hints are extracted locally on the server — event names never leave to third-party AI.
            </p>
            {profile?.calendar?.connected ? (
              <div className="space-y-2 border border-[#1b2e44]/14 bg-[#f4f2ee] p-4 text-[13px]">
                <div className="text-[#1b2e44] font-medium">Calendar connected</div>
                <div className="text-[#4f5d6d]">
                  Today hints: {profile.calendar.hints?.length ? profile.calendar.hints.join(', ') : 'none detected'}
                </div>
                <button type="button" className="ed-link text-[12px]" onClick={handleDisconnectCalendar}>
                  Disconnect calendar
                </button>
              </div>
            ) : (
              <form onSubmit={handleConnectCalendar} className="space-y-3">
                <div>
                  <label htmlFor="you-ics" className="block text-[12px] text-[#4f5d6d] mb-1">Private calendar link</label>
                  <input
                    id="you-ics"
                    type="url"
                    className="ed-input"
                    value={calendarUrl}
                    onChange={(e) => setCalendarUrl(e.target.value)}
                    placeholder="https://calendar.google.com/.../basic.ics"
                  />
                </div>
                <button type="submit" className="btn-primary w-full">Connect calendar</button>
              </form>
            )}
          </section>

          {/* What I know about you */}
          <section>
            <h2 className="font-display text-[30px] leading-none text-[#1b2e44] mb-2">
              What I <em>know</em> about you
            </h2>
            <div className="text-[13px] text-[#4f5d6d] space-y-1 mb-3">
              {profile?.learnedSummary?.length > 0 ? (
                profile.learnedSummary.map((line, i) => <p key={i}>{line}</p>)
              ) : (
                <p>Nothing learned yet.</p>
              )}
            </div>
            <button type="button" className="ed-link text-[12px] mb-4" onClick={handleResetLearned}>
              Reset what I learned from your choices
            </button>

            {profile?.memories?.length > 0 && (
              <ul className="mb-4 space-y-2">
                {profile.memories.map((m) => (
                  <li key={m.id} className="flex items-center justify-between border border-[#1b2e44]/12 bg-[#f4f2ee] px-3 py-2 text-[13px]">
                    <span>{m.note}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteMemory(m.id)}
                      aria-label={`Remove memory ${m.note}`}
                      className="text-[#4f5d6d] hover:text-[#8f2d26] cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddMemory} className="space-y-2">
              <label htmlFor="you-mem" className="block text-[12px] text-[#4f5d6d]">Tell me something to remember</label>
              <input
                id="you-mem"
                className="ed-input"
                value={memoryNote}
                onChange={(e) => setMemoryNote(e.target.value)}
                placeholder="I never wear yellow"
              />
              <button type="submit" className="btn-primary w-full">Remember this</button>
            </form>
          </section>

          {/* Delete profile */}
          <section className="border-t border-[#1b2e44]/15 pt-6">
            <h2 className="font-display text-[28px] leading-none text-[#1b2e44] mb-2">Delete profile</h2>
            <p className="text-[13px] text-[#4f5d6d] mb-3">
              Deletes {profile?.name}&apos;s clothes, photos, chat, sizes, and AI connections from the server.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                className="text-[13px] text-[#8f2d26] underline cursor-pointer"
                onClick={() => setConfirmDelete(true)}
              >
                Delete {profile?.name}&apos;s profile
              </button>
            ) : (
              <div className="flex items-center gap-4 bg-white border border-[#8f2d26]/30 p-3 text-[13px]">
                <span className="text-[#8f2d26]">Confirm permanent delete?</span>
                <button type="button" className="font-medium text-[#8f2d26] underline cursor-pointer" onClick={handleDeleteProfile}>
                  Yes, delete
                </button>
                <button type="button" className="text-[#4f5d6d] cursor-pointer" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      <AiConnectModal
        provider={modalProvider}
        onClose={() => setModalProvider(null)}
        onConnect={handleConnectAi}
      />
    </div>
  );
}
