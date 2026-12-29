import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { CompanionPair } from '../components/MascotAvatars.jsx';

export function ProfilesPage({ profiles, activeProfileId, onSelectProfile, onRefreshAuth, onLogout }) {
  const navigate = useNavigate();
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [wearType, setWearType] = useState('Both');
  const [town, setTown] = useState('Bengaluru');
  const [seedSample, setSeedSample] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const primary = profiles.find((p) => p.id === activeProfileId) || profiles[0];

  const handleChoose = (p) => {
    onSelectProfile(p.id);
    navigate(p.onboarded ? '/app' : '/onboarding');
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.createProfile({
        name: newName.trim(),
        wearType,
        town: town.trim() || 'Bengaluru',
        seedSample,
      });
      await onRefreshAuth();
      onSelectProfile(res.profile.id);
      setShowAdd(false);
      navigate('/onboarding');
    } catch (err) {
      setError(err.message || 'Could not create profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#eeecea] text-[#1b2e44] px-6 md:px-10 py-8">
      <div className="mx-auto max-w-[820px]">
        <div className="flex items-center justify-between mb-10">
          <Link to="/" className="text-[13px] text-[#4f5d6d] hover:text-[#1b2e44]">
            My Wardrobe
          </Link>
          <button type="button" onClick={onLogout} className="ed-link text-[13px]">
            Sign out
          </button>
        </div>

        <h1 className="font-display text-[54px] md:text-[64px] leading-none text-[#1b2e44] mb-8">
          Hello, {primary?.name || 'there'}
        </h1>

        <div className="flex flex-wrap items-start gap-8 mb-6">
          {profiles.map((p) => {
            const summary = `${p.pieceCount ?? 0} piece${p.pieceCount === 1 ? '' : 's'}${
              p.styles?.length ? `, ${p.styles.slice(0, 2).join(', ').toLowerCase()}` : ''
            }`;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleChoose(p)}
                className="group text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1b2e44] focus-visible:outline-offset-4"
              >
                <div className="h-[196px] w-[160px] overflow-hidden bg-[#e3e0da] border border-[#1b2e44]/10 mb-3 transition-transform duration-200 group-hover:-translate-y-0.5">
                  {p.photoPath ? (
                    <img
                      src={p.photoPath}
                      alt={p.name}
                      className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-display text-[56px] text-[#1b2e44]/50">
                      {(p.name || '?').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="text-[17px] font-medium text-[#1b2e44] leading-tight">{p.name}</div>
                <div className="text-[13px] text-[#4f5d6d] mt-0.5 max-w-[168px]">{summary}</div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="ed-link text-[14px]"
          onClick={() => setShowAdd((s) => !s)}
        >
          Add another profile
        </button>

        {showAdd && (
          <form onSubmit={handleAdd} className="mt-6 max-w-[400px] border border-[#1b2e44]/15 bg-[#f4f2ee] p-5 space-y-4">
            <h2 className="font-display text-[28px] leading-none text-[#1b2e44]">New profile</h2>
            <div>
              <label htmlFor="np-name" className="block text-[13px] text-[#4f5d6d] mb-1">Name</label>
              <input
                id="np-name"
                className="ed-input"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Priya, Sam, Dad..."
                required
              />
            </div>
            <div>
              <span className="block text-[13px] text-[#4f5d6d] mb-1.5">What do they wear?</span>
              <div className="flex gap-2">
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
              <label htmlFor="np-town" className="block text-[13px] text-[#4f5d6d] mb-1">Nearest town, for the weather</label>
              <input
                id="np-town"
                className="ed-input"
                value={town}
                onChange={(e) => setTown(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-[13px] text-[#1b2e44] cursor-pointer">
              <input
                type="checkbox"
                checked={seedSample}
                onChange={(e) => setSeedSample(e.target.checked)}
                className="h-4 w-4 accent-[#1b2e44]"
              />
              Preload 6 starter garments to test right away
            </label>
            {error && <p className="text-[13px] text-[#8f2d26]">{error}</p>}
            <div className="flex items-center gap-4">
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Creating...' : 'Create profile'}
              </button>
              <button type="button" className="ed-link text-[13px]" onClick={() => setShowAdd(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="mt-14 flex justify-center">
          <CompanionPair pose="wave" size={110} speechRight="Who's first?" />
        </div>
      </div>
    </div>
  );
}
