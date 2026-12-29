import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Camera, Smartphone } from 'lucide-react';
import { api } from '../lib/api.js';
import { processGarmentImage } from '../lib/cutout.js';
import { GarmentThumb } from '../components/GarmentCard.jsx';
import { GarmentDrawer } from '../components/GarmentDrawer.jsx';
import { CameraCaptureModal } from '../components/CameraCaptureModal.jsx';
import { PhoneCameraModal } from '../components/PhoneCameraModal.jsx';
import { ColorField } from '../components/ColorField.jsx';
import {
  SIMPLE_CATEGORY_OPTIONS,
  SIMPLE_FABRIC_OPTIONS,
  SIMPLE_SHOE_STYLE_OPTIONS,
  TSHIRT_DAY_OPTIONS,
  displayCategoryLabel,
  displayFabricLabel,
  displayShoeStyle,
  displayWearDayLabel,
  getDefaultStyleAndFormality,
  normalizeColorName,
  normalizeSimpleCategory,
  normalizeSimpleFabric,
} from '@shared/styles.js';

const CATEGORY_TABS = [
  { value: 'all', label: 'All' },
  ...SIMPLE_CATEGORY_OPTIONS,
];

export function ClosetPage({ profile, onToast }) {
  const [garments, setGarments] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [fabricFilter, setFabricFilter] = useState('all');
  const [selected, setSelected] = useState(null);

  // Add clothes state
  const [showManual, setShowManual] = useState(false);
  const [manual, setManual] = useState({ name: '', category: 'top', color: 'navy', fabric: 'Cotton', shoeStyle: 'Formal', wearDay: '', notes: '' });
  const [queue, setQueue] = useState([]);
  const [addError, setAddError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);

  const fileInputRef = useRef(null);

  const loadGarments = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const res = await api.listGarments(profile.id, {
        q: query,
        category,
        fabric: fabricFilter,
      });
      setGarments(res.garments || []);
      setTotal(res.total ?? (res.garments?.length || 0));
    } catch (err) {
      onToast?.(err.message || 'Could not load closet');
    } finally {
      setLoading(false);
    }
  }, [profile?.id, query, category, fabricFilter, onToast]);

  useEffect(() => {
    const t = setTimeout(loadGarments, query ? 180 : 0);
    return () => clearTimeout(t);
  }, [loadGarments, query]);

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    setAddError('');

    const items = files.map((file, idx) => ({
      id: `${Date.now()}_${idx}`,
      name: file.name,
      preview: URL.createObjectURL(file),
      status: 'Reading the photo...',
    }));
    setQueue((prev) => [...items, ...prev]);

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const qid = items[i].id;
      try {
        setQueue((prev) =>
          prev.map((q) => (q.id === qid ? { ...q, status: `Cutting out photo ${i + 1} of ${files.length}...` } : q))
        );
        const processed = await processGarmentImage(file);
        const originalForAi = processed.cutoutApplied
          ? await processGarmentImage(file, { skipCutout: true })
          : processed;
        let aiDetection = null;
        try {
          const aiRes = await api.analyzeGarmentPhoto(profile.id, { imageDataUrl: originalForAi.dataUrl });
          if (aiRes?.aiUsed && aiRes?.detection?.color) {
            aiDetection = aiRes.detection;
          }
        } catch {
          // Graceful fallback to upgraded local CIE Lab color classifier
        }
        const isGenericFile = /^(img|pxl|dsc|photo|image|whatsapp|camera|screenshot)[\s_-]*\d/i.test(file.name);
        const finalName =
          aiDetection?.suggestedName && isGenericFile
            ? aiDetection.suggestedName
            : processed.suggestedName;
        const simpleCat = normalizeSimpleCategory(aiDetection?.category || processed.suggestedCategory);
        const simpleFab = simpleCat === 'shoes' ? null : (normalizeSimpleFabric(aiDetection?.fabric || processed.suggestedFabric) || 'Cotton');
        const rule = getDefaultStyleAndFormality(simpleCat, simpleCat === 'shoes' ? 'Casual' : simpleFab);
        await api.createGarment(profile.id, {
          name: finalName,
          category: simpleCat,
          color: aiDetection?.color || processed.detectedColor,
          secondaryColor: aiDetection?.secondaryColor || processed.detectedSecondaryColor || '',
          imageDataUrl: processed.dataUrl,
          styleTags: rule.styleTags,
          formality: rule.formality,
          fabric: simpleFab,
        });
        setQueue((prev) => prev.filter((q) => q.id !== qid));
      } catch (err) {
        setQueue((prev) => prev.map((q) => (q.id === qid ? { ...q, status: `Failed: ${err.message}` } : q)));
      }
    }
    loadGarments();
    onToast?.('Added to your closet');
  };

  const handleAddManual = async (e) => {
    e.preventDefault();
    if (!manual.name.trim()) return;
    setAddError('');
    try {
      const isShoe = manual.category === 'shoes';
      const rule = getDefaultStyleAndFormality(manual.category, isShoe ? manual.shoeStyle : manual.fabric);
      await api.createGarment(profile.id, {
        name: manual.name.trim(),
        category: manual.category,
        subCategory: manual.category === 'tshirt' ? manual.wearDay : '',
        color: normalizeColorName(manual.color) || 'navy',
        fabric: isShoe ? null : (manual.fabric || 'Cotton'),
        notes: manual.notes,
        styleTags: rule.styleTags,
        formality: rule.formality,
      });
      setManual({ name: '', category: 'top', color: 'navy', fabric: 'Cotton', shoeStyle: 'Formal', wearDay: '', notes: '' });
      setShowManual(false);
      loadGarments();
      onToast?.('Added piece');
    } catch (err) {
      setAddError(err.message || 'Could not add piece.');
    }
  };

  const handleSaveGarment = async (gid, body) => {
    const res = await api.updateGarment(profile.id, gid, body);
    loadGarments();
    onToast?.('Saved');
    return res.garment;
  };

  const handleSaveCameraGarment = async (payload) => {
    await api.createGarment(profile.id, payload);
    loadGarments();
    onToast?.('Added to your closet');
  };

  const handleUpdatePhoto = async (gid, imageDataUrl, colorMeta) => {
    const patch = { imageDataUrl };
    if (colorMeta?.color) patch.color = colorMeta.color;
    if (colorMeta?.secondaryColor !== undefined) patch.secondaryColor = colorMeta.secondaryColor;
    const res = await api.updateGarment(profile.id, gid, patch);
    if (res?.garment) setSelected(res.garment);
    loadGarments();
    onToast?.('Photo updated');
  };

  const handleDeleteGarment = async (gid) => {
    await api.deleteGarment(profile.id, gid);
    setSelected(null);
    loadGarments();
    onToast?.('Removed piece');
  };

  const handlePhoneGarmentAdded = useCallback(
    (garment) => {
      setGarments((prev) => {
        if (prev.some((g) => g.id === garment.id)) return prev;
        return [garment, ...prev];
      });
      setTotal((prev) => prev + 1);
      onToast?.(`Added ${garment.name} from phone`);
    },
    [onToast]
  );

  const handleEditFromPhoneModal = useCallback((garment) => {
    setSelected(garment);
  }, []);

  return (
    <div className="space-y-12">
      {/* Add clothes section matching detail_add_clothes.png */}
      <section className="max-w-[680px]">
        <h1 className="font-display text-[56px] md:text-[64px] leading-none text-[#1b2e44] mb-2">
          Add clothes
        </h1>
        <p className="text-[14px] text-[#4f5d6d] mb-5">
          One piece per photo, laid flat or on a hanger with a plain background if you can.
        </p>

        <div className="flex flex-wrap gap-3 mb-4">
          {/* Phone-only: direct camera capture & gallery upload */}
          <button
            type="button"
            className="btn-primary md:hidden min-h-[44px] px-4 text-[14px]"
            onClick={() => setCameraOpen(true)}
          >
            <Camera size={16} />
            Take photo
          </button>
          <button
            type="button"
            className="btn-secondary md:hidden min-h-[44px] px-4 text-[14px]"
            onClick={() => fileInputRef.current?.click()}
          >
            Choose photos
          </button>
          {/* Desktop-only: QR companion to snap photos with phone */}
          <button
            type="button"
            className="btn-primary hidden md:inline-flex min-h-[44px] px-4 text-[14px]"
            onClick={() => setPhoneModalOpen(true)}
          >
            <Smartphone size={16} />
            Use phone camera
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
          />
        </div>

        <button
          type="button"
          className="ed-link text-[13px]"
          onClick={() => setShowManual((v) => !v)}
        >
          Type it in without a photo
        </button>

        {addError && <p className="mt-3 text-[13px] text-[#8f2d26]" role="alert">{addError}</p>}

        {showManual && (
          <form onSubmit={handleAddManual} className="mt-4 border border-[#1b2e44]/14 bg-[#f4f2ee] p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="m-name" className="block text-[12px] text-[#4f5d6d] mb-1">Name</label>
                <input
                  id="m-name"
                  className="ed-input"
                  value={manual.name}
                  onChange={(e) => setManual({ ...manual, name: e.target.value })}
                  placeholder="Off-white cotton shirt"
                  required
                />
              </div>
              <div>
                <label htmlFor="m-cat" className="block text-[12px] text-[#4f5d6d] mb-1">Category</label>
                <select
                  id="m-cat"
                  className="ed-input"
                  value={manual.category}
                  onChange={(e) => setManual({ ...manual, category: e.target.value })}
                >
                  {SIMPLE_CATEGORY_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <ColorField
                id="m-col"
                label="Primary colour"
                value={manual.color}
                onChange={(val) => setManual({ ...manual, color: val })}
              />
            </div>
            <div>
              {manual.category === 'shoes' ? (
                <>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[12px] text-[#4f5d6d]">Style</span>
                    <span className="text-[12px] text-[#4f5d6d]">
                      Paired with:{' '}
                      <strong className="font-medium text-[#1b2e44]">
                        {manual.shoeStyle === 'Casual' ? 'Jean / Casual outfits' : 'Cotton / Formal outfits'}
                      </strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SIMPLE_SHOE_STYLE_OPTIONS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        className="ed-chip"
                        data-active={manual.shoeStyle === st}
                        onClick={() => setManual((prev) => ({ ...prev, shoeStyle: st }))}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[12px] text-[#4f5d6d]">Fabric</span>
                    <span className="text-[12px] text-[#4f5d6d]">
                      Default:{' '}
                      <strong className="font-medium text-[#1b2e44]">
                        {getDefaultStyleAndFormality(manual.category, manual.fabric).label}
                      </strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SIMPLE_FABRIC_OPTIONS.map((fab) => (
                      <button
                        key={fab}
                        type="button"
                        className="ed-chip"
                        data-active={manual.fabric === fab}
                        onClick={() => setManual((prev) => ({ ...prev, fabric: fab }))}
                      >
                        {fab}
                      </button>
                    ))}
                  </div>
                  {manual.category === 'tshirt' && (
                    <div className="mt-3">
                      <span className="block text-[12px] text-[#4f5d6d] mb-1.5">Wear day</span>
                      <div className="flex flex-wrap gap-2">
                        {TSHIRT_DAY_OPTIONS.map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            className="ed-chip"
                            data-active={manual.wearDay === opt.value}
                            onClick={() => setManual((prev) => ({ ...prev, wearDay: opt.value }))}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
            <div>
              <label htmlFor="m-notes" className="block text-[12px] text-[#4f5d6d] mb-1">Notes</label>
              <textarea
                id="m-notes"
                className="ed-input py-2 min-h-[64px]"
                value={manual.notes}
                onChange={(e) => setManual({ ...manual, notes: e.target.value })}
                placeholder="Fit note or pairing tip..."
              />
            </div>
            <div className="flex items-center gap-4 pt-1">
              <button type="submit" className="btn-primary min-h-[38px] text-[14px]">Add piece</button>
              <button type="button" className="ed-link text-[13px]" onClick={() => setShowManual(false)}>Cancel</button>
            </div>
          </form>
        )}

        {/* Live upload processing queue cards matching detail_add_clothes.png */}
        {queue.length > 0 && (
          <div className="mt-5 space-y-3" aria-live="polite">
            {queue.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 bg-[#e3e0da] p-4 border border-[#1b2e44]/10"
              >
                <div className="h-[72px] w-[62px] overflow-hidden bg-[#f4f2ee]">
                  <img src={item.preview} alt={item.name} className="h-full w-full object-contain" />
                </div>
                <p className="text-[13px] text-[#4f5d6d]">{item.status}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Full searchable & filterable Closet inventory */}
      <section aria-label="Your wardrobe">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-t border-[#1b2e44]/12 pt-8 mb-5">
          <div>
            <h2 className="font-display text-[38px] leading-none text-[#1b2e44]">
              Your closet
            </h2>
            <p className="text-[13px] text-[#4f5d6d] mt-1">
              {total} piece{total === 1 ? '' : 's'} stored · tap any item to edit
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <div className="relative w-full sm:w-auto sm:flex-1 md:w-[220px] md:flex-none min-w-[180px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4f5d6d]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search colour, fabric, name..."
                aria-label="Search closet"
                className="ed-input min-h-[38px] pl-9 text-[14px]"
              />
            </div>
            <select
              value={fabricFilter}
              onChange={(e) => setFabricFilter(e.target.value)}
              aria-label="Filter by fabric"
              className="ed-input min-h-[38px] w-auto text-[14px]"
            >
              <option value="all">All fabrics</option>
              {SIMPLE_FABRIC_OPTIONS.map((fab) => (
                <option key={fab} value={fab}>{fab}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-6" role="tablist" aria-label="Category filter">
          {CATEGORY_TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={category === t.value}
              className="ed-chip"
              data-active={category === t.value}
              onClick={() => setCategory(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5 animate-pulse">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-[220px] bg-[#e3e0da]" />)}
          </div>
        ) : garments.length === 0 ? (
          <div className="border border-dashed border-[#1b2e44]/20 bg-[#f4f2ee] p-10 text-center">
            <p className="font-display text-[28px] text-[#1b2e44] mb-1">No matching pieces</p>
            <p className="text-[14px] text-[#4f5d6d]">
              Try clearing your search or add a new item above.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
            {garments.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelected(g)}
                className="group text-left bg-[#f4f2ee] border border-[#1b2e44]/10 p-4 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1b2e44]/30 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1b2e44]"
              >
                <div className="h-[156px] w-full flex items-center justify-center mb-3">
                  <GarmentThumb garment={g} className="h-full w-full" />
                </div>
                <div>
                  <div className="text-[14px] font-medium text-[#1b2e44] leading-snug line-clamp-1">{g.name}</div>
                  <div className="text-[12px] text-[#4f5d6d] capitalize mt-0.5 truncate">
                    {[
                      g.color,
                      g.category === 'shoes'
                        ? displayShoeStyle(g)
                        : g.category === 'tshirt'
                          ? displayWearDayLabel(g.subCategory) || 'Casual'
                          : displayFabricLabel(g.fabric),
                      displayCategoryLabel(g.category),
                    ].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <GarmentDrawer
        garment={selected}
        profileId={profile?.id || ''}
        onClose={() => setSelected(null)}
        onSave={handleSaveGarment}
        onPhotoUpdate={handleUpdatePhoto}
        onDelete={handleDeleteGarment}
      />

      <CameraCaptureModal
        open={cameraOpen}
        mode="add"
        profileId={profile?.id || ''}
        profileStyles={profile?.styles || []}
        onClose={() => setCameraOpen(false)}
        onSaveNew={handleSaveCameraGarment}
      />

      <PhoneCameraModal
        open={phoneModalOpen}
        profile={profile}
        onClose={() => setPhoneModalOpen(false)}
        onGarmentAdded={handlePhoneGarmentAdded}
        onEditGarment={handleEditFromPhoneModal}
        onToast={onToast}
      />
    </div>
  );
}
