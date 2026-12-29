import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Trash2, Camera } from 'lucide-react';
import { GarmentThumb } from './GarmentCard.jsx';
import { CameraCaptureModal } from './CameraCaptureModal.jsx';
import { ColorField } from './ColorField.jsx';
import { api } from '../lib/api.js';
import {
  SIMPLE_CATEGORY_OPTIONS,
  SIMPLE_FABRIC_OPTIONS,
  SIMPLE_SHOE_STYLE_OPTIONS,
  TSHIRT_DAY_OPTIONS,
  displayShoeStyle,
  getDefaultStyleAndFormality,
  normalizeColorName,
  normalizeSimpleCategory,
  normalizeSimpleFabric,
} from '@shared/styles.js';

export function GarmentDrawer({ garment, profileId = '', onClose, onSave, onPhotoUpdate, onDelete }) {
  const [form, setForm] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [aiDetecting, setAiDetecting] = useState(false);
  const [aiStatus, setAiStatus] = useState({ text: '', tone: 'muted' });

  useEffect(() => {
    if (garment) {
      setForm({
        name: garment.name || '',
        category: normalizeSimpleCategory(garment.category),
        color: garment.color || 'navy',
        secondaryColor: garment.secondaryColor || '',
        fabric: normalizeSimpleFabric(garment.fabric) || 'Cotton',
        shoeStyle: displayShoeStyle(garment),
        wearDay: garment.subCategory === 'friday' || garment.subCategory === 'saturday' ? garment.subCategory : '',
        notes: garment.notes || '',
      });
      setConfirmDelete(false);
      setCameraOpen(false);
      setAiDetecting(false);
      setAiStatus({ text: '', tone: 'muted' });
    }
  }, [garment?.id]);

  const handleDetectColor = async () => {
    if (!profileId || !garment?.id) return;
    setAiDetecting(true);
    setAiStatus({ text: 'Identifying colour with Gemini...', tone: 'muted' });
    try {
      const res = await api.analyzeGarmentPhoto(profileId, { garmentId: garment.id });
      if (res?.aiUsed && res?.detection?.color) {
        const mappedFab = normalizeSimpleFabric(res.detection.fabric);
        setForm((prev) => ({
          ...prev,
          color: res.detection.color,
          secondaryColor: res.detection.secondaryColor ?? prev.secondaryColor,
          fabric: mappedFab || prev.fabric,
        }));
        setAiStatus({
          text: `Detected by Gemini (${res.model || 'gemini'}) — tap Save piece to keep`,
          tone: 'ok',
        });
      } else if (res?.reason === 'not_connected') {
        setAiStatus({ text: 'Connect Gemini in You → Your AI to detect colour automatically.', tone: 'muted' });
      } else {
        setAiStatus({ text: res?.error || 'Could not detect colour with Gemini.', tone: 'error' });
      }
    } catch (err) {
      setAiStatus({ text: err?.message || 'Could not reach Gemini.', tone: 'error' });
    } finally {
      setAiDetecting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form?.name.trim()) return;
    setSaving(true);
    try {
      const isShoe = form.category === 'shoes';
      const rule = getDefaultStyleAndFormality(form.category, isShoe ? form.shoeStyle : form.fabric);
      await onSave(garment.id, {
        name: form.name.trim(),
        category: form.category,
        subCategory: form.category === 'tshirt' ? (form.wearDay || '') : '',
        color: normalizeColorName(form.color) || 'navy',
        secondaryColor: normalizeColorName(form.secondaryColor),
        fabric: isShoe ? null : (form.fabric || 'Cotton'),
        notes: form.notes,
        formality: rule.formality,
        styleTags: rule.styleTags,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const defaultRule = form
    ? getDefaultStyleAndFormality(form.category, form.category === 'shoes' ? form.shoeStyle : form.fabric)
    : null;

  if (!garment || !form || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-[#1b2e44]/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${garment.name}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[440px] flex-col overflow-y-auto bg-[#eeecea] p-6 shadow-2xl border-l border-[#1b2e44]/15"
      >
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="font-display text-[36px] leading-none text-[#1b2e44]">{garment.name}</h2>
                <p className="mt-1.5 text-[13px] text-[#4f5d6d]">
                  Worn {garment.wearCount || 0} time{garment.wearCount === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="p-2 text-[#1b2e44] hover:bg-[#1b2e44]/5 rounded-[2px] cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mb-5 space-y-2">
              <div className="flex h-[200px] items-center justify-center bg-[#f4f2ee] border border-[#1b2e44]/10 p-4">
                <GarmentThumb garment={{ ...garment, ...form }} className="h-full w-full" />
              </div>
              {onPhotoUpdate && (
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="btn-secondary w-full min-h-[40px] text-[13px]"
                >
                  <Camera size={15} />
                  {garment.imagePath ? 'Retake or replace photo' : 'Take photo on phone'}
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="gd-name" className="block text-[13px] text-[#4f5d6d] mb-1">Name</label>
                <input
                  id="gd-name"
                  className="ed-input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>

              <div>
                <label htmlFor="gd-cat" className="block text-[13px] text-[#4f5d6d] mb-1">Category</label>
                <select
                  id="gd-cat"
                  className="ed-input"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {SIMPLE_CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>

              <ColorField
                id="gd-col"
                label="Primary colour"
                labelClassName="text-[13px] text-[#4f5d6d]"
                value={form.color}
                onChange={(val) => setForm({ ...form, color: val })}
                onDetect={profileId && garment.imagePath ? handleDetectColor : undefined}
                detecting={aiDetecting}
                statusText={aiStatus.text}
                statusTone={aiStatus.tone}
              />

              <div>
                {form.category === 'shoes' ? (
                  <>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[13px] text-[#4f5d6d]">Style</p>
                      <span className="text-[12px] text-[#4f5d6d]">
                        Paired with:{' '}
                        <strong className="font-medium text-[#1b2e44]">
                          {form.shoeStyle === 'Casual' ? 'Casual / Jean' : 'Formal / Cotton'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {SIMPLE_SHOE_STYLE_OPTIONS.map((st) => (
                        <button
                          key={st}
                          type="button"
                          className="ed-chip"
                          data-active={form.shoeStyle === st}
                          onClick={() => setForm((prev) => ({ ...prev, shoeStyle: st }))}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[13px] text-[#4f5d6d]">Fabric</p>
                      {defaultRule && (
                        <span className="text-[12px] text-[#4f5d6d]">
                          Style: <strong className="font-medium text-[#1b2e44]">{defaultRule.label}</strong>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {SIMPLE_FABRIC_OPTIONS.map((fab) => (
                        <button
                          key={fab}
                          type="button"
                          className="ed-chip"
                          data-active={form.fabric === fab}
                          onClick={() => setForm((prev) => ({ ...prev, fabric: fab }))}
                        >
                          {fab}
                        </button>
                      ))}
                    </div>
                    {form.category === 'tshirt' && (
                      <div className="mt-3">
                        <p className="text-[13px] text-[#4f5d6d] mb-2">Wear day</p>
                        <div className="flex flex-wrap gap-2">
                          {TSHIRT_DAY_OPTIONS.map((opt) => (
                            <button
                              key={opt.label}
                              type="button"
                              className="ed-chip"
                              data-active={(form.wearDay || '') === opt.value}
                              onClick={() => setForm((prev) => ({ ...prev, wearDay: opt.value }))}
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
                <label htmlFor="gd-notes" className="block text-[13px] text-[#4f5d6d] mb-1">Notes</label>
                <textarea
                  id="gd-notes"
                  className="ed-input py-2 min-h-[72px]"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Fit note or pairing tip..."
                />
              </div>

              <div className="pt-2 flex flex-col gap-3">
                <button type="submit" className="btn-primary w-full" disabled={saving}>
                  {saving ? 'Saving...' : 'Save piece'}
                </button>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center justify-center gap-1.5 py-2 text-[13px] text-[#8f2d26] hover:underline cursor-pointer"
                  >
                    <Trash2 size={14} /> Remove from closet
                  </button>
                ) : (
                  <div className="flex items-center justify-between border border-[#8f2d26]/30 bg-white px-3 py-2 text-[13px]">
                    <span className="text-[#8f2d26]">Delete this piece permanently?</span>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => onDelete(garment.id)}
                        className="font-medium text-[#8f2d26] underline cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="text-[#4f5d6d] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </form>

            {onPhotoUpdate && (
              <CameraCaptureModal
                open={cameraOpen}
                mode="replace"
                profileId={profileId}
                garmentName={garment.name}
                onClose={() => setCameraOpen(false)}
                onSaveReplace={async (dataUrl, colorMeta) => {
                  await onPhotoUpdate(garment.id, dataUrl, colorMeta);
                  if (colorMeta?.color) {
                    setForm((prev) =>
                      prev
                        ? {
                            ...prev,
                            color: colorMeta.color,
                            secondaryColor: colorMeta.secondaryColor ?? prev.secondaryColor,
                          }
                        : prev
                    );
                  }
                }}
              />
            )}
          </div>
        </div>,
    document.body
  );
}
