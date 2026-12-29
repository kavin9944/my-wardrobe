import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { GarmentThumb } from './GarmentCard.jsx';
import { renderTryOnCardPng } from '../lib/tryonCanvas.js';

export function TryOnModal({ open, onClose, needsPhoto, data, onToast }) {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!data) return;
    setSaving(true);
    try {
      const pngUrl = await renderTryOnCardPng(data);
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `my-wardrobe-look-${Date.now()}.png`;
      a.click();
      onToast?.('Saved lookbook preview');
    } catch {
      onToast?.('Could not export preview');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#515b66]/78 p-4 backdrop-blur-[1px]"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={needsPhoto ? 'First, a photo of you' : 'Studio try-on preview'}
        >
          {needsPhoto ? (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[2px] bg-[#f4f2ee] p-7 shadow-xl border border-[#1b2e44]/10"
            >
              <h3 className="font-display text-[32px] leading-tight text-[#1b2e44] mb-2">
                First, a photo of you
              </h3>
              <p className="text-[14px] text-[#4f5d6d] mb-5">
                Add a photo of yourself first in You.
              </p>
              <div className="flex flex-col items-start gap-3">
                <button
                  type="button"
                  className="btn-primary text-[14px] min-h-[40px]"
                  onClick={() => {
                    onClose();
                    navigate('/app/you#photo');
                  }}
                >
                  Add your photo
                </button>
                <button type="button" className="ed-link text-[13px]" onClick={onClose}>
                  Close
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.25 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] rounded-[2px] bg-white p-5 shadow-2xl"
            >
              {/* Studio backdrop frame matching the reference */}
              <div className="relative flex min-h-[420px] items-stretch overflow-hidden bg-[#eae8e4]">
                <div className="flex w-[58%] items-end justify-center pt-4 pl-3">
                  {data?.profilePhoto && (
                    <img
                      src={data.profilePhoto}
                      alt={data.profileName || 'Your studio photo'}
                      className="max-h-[400px] w-auto object-contain"
                    />
                  )}
                </div>
                <div className="flex w-[42%] flex-col items-center justify-center gap-3 p-3 border-l border-[#1b2e44]/10 bg-[#e6e3de]/70">
                  {(data?.garments || []).slice(0, 4).map((g) => (
                    <div key={g.id} className="w-full h-[82px] flex items-center justify-center">
                      <GarmentThumb garment={g} className="h-full w-full" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4">
                <p className="text-[13px] text-[#4f5d6d] leading-snug mb-3">
                  {data?.disclaimer || 'Made as a studio preview, so the fit and small details may differ.'}
                </p>
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    className="ed-link text-[14px] font-medium"
                    onClick={handleSave}
                    disabled={saving}
                  >
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                  <button type="button" className="ed-link text-[14px]" onClick={onClose}>
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
