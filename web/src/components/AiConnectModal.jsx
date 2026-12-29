import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ShieldCheck } from 'lucide-react';

export function AiConnectModal({ provider, onClose, onConnect }) {
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (apiKey.trim().length < 8) {
      setError('Paste a valid API key (at least 8 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onConnect({ provider: provider.id, apiKey: apiKey.trim(), model: model.trim() || undefined });
      setApiKey('');
      setModel('');
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save key.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {provider && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1b2e44]/45 p-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Connect ${provider.label}`}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] rounded-[2px] bg-[#eeecea] p-6 shadow-2xl border border-[#1b2e44]/15"
          >
            <div className="flex items-start justify-between mb-3">
              <h3 className="font-display text-[36px] leading-none text-[#1b2e44]">
                Connect {provider.label}
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1.5 text-[#1b2e44] hover:bg-[#1b2e44]/5 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-[14px] text-[#4f5d6d] mb-4">{provider.hint}</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="ai-key" className="block text-[13px] text-[#4f5d6d] mb-1">
                  API key
                </label>
                <input
                  id="ai-key"
                  type="password"
                  className="ed-input font-mono-meta text-[13px]"
                  placeholder={provider.placeholder}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  autoComplete="off"
                  required
                />
              </div>

              <div>
                <label htmlFor="ai-model" className="block text-[13px] text-[#4f5d6d] mb-1">
                  Model (optional)
                </label>
                <input
                  id="ai-model"
                  type="text"
                  className="ed-input font-mono-meta text-[13px]"
                  placeholder={provider.defaultModel}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              </div>

              <div className="flex items-start gap-2 rounded-[2px] bg-[#e3e0da] p-3 text-[12px] text-[#1b2e44]">
                <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                <span>
                  Encrypted server-side with AES-256-GCM. Keys are never returned to the browser and calendar event titles are never shared with AI providers.
                </span>
              </div>

              {error && <p className="text-[13px] text-[#8f2d26]">{error}</p>}

              <div className="flex items-center gap-4 pt-1">
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? 'Saving...' : `Connect ${provider.label}`}
                </button>
                <button type="button" className="ed-link text-[14px]" onClick={onClose}>
                  Cancel
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
