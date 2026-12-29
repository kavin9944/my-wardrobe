import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { GarmentThumb } from '../components/GarmentCard.jsx';
import { TryOnModal } from '../components/TryOnModal.jsx';

const QUICK_PROMPTS = [
  'Something more relaxed',
  'Full-day breathable & no-iron',
  'Formal wear for work',
  'Sharp client meeting',
  'Rainy commute layers',
  'Festive traditional look',
];

export function StylistPage({ profile, onToast }) {
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [tryOnState, setTryOnState] = useState({ open: false, needsPhoto: false, data: null });
  const endRef = useRef(null);

  const loadMessages = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const res = await api.getMessages(profile.id);
      setMessages(res.messages || []);
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSend = async (overrideText) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;
    setSending(true);
    setInput('');
    try {
      const res = await api.sendMessage(profile.id, text);
      setMessages(res.messages || []);
    } catch (err) {
      onToast?.(err.message || 'Could not reach stylist');
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    try {
      await api.clearMessages(profile.id);
      setMessages([]);
      onToast?.('Conversation cleared');
    } catch {
      onToast?.('Could not clear messages');
    }
  };

  const handleUseToday = async (outfit) => {
    try {
      await api.wearToday(profile.id, {
        garmentIds: outfit.garmentIds,
        rationale: outfit.rationale,
      });
      onToast?.('Set as today’s outfit');
      navigate('/app');
    } catch (err) {
      onToast?.(err.message || 'Could not update Today');
    }
  };

  const handleFeedback = async (msgId, outfitIndex, outfit, sentiment) => {
    try {
      await api.sendFeedback(profile.id, {
        garmentIds: outfit.garmentIds,
        sentiment,
        messageId: msgId,
        outfitIndex,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id !== msgId
            ? m
            : {
                ...m,
                outfits: m.outfits.map((o, idx) =>
                  idx === outfitIndex ? { ...o, feedback: sentiment } : o
                ),
              }
        )
      );
      onToast?.(sentiment === 'like' ? 'Noted — I’ll favour this vibe' : 'Noted — I’ll skip similar picks');
    } catch {
      onToast?.('Could not save feedback');
    }
  };

  const handleSeeOnMe = async (outfit) => {
    try {
      const res = await api.createTryOn(profile.id, outfit.garmentIds);
      setTryOnState({ open: true, needsPhoto: false, data: res.tryon });
    } catch (err) {
      if (err.code === 'PHOTO_REQUIRED') {
        setTryOnState({ open: true, needsPhoto: true, data: null });
      } else {
        onToast?.(err.message || 'Preview unavailable');
      }
    }
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-140px)] pb-[74px]">
      {/* Header matching detail_stylist.png */}
      <div className="flex items-end justify-between mb-6">
        <h1 className="font-display text-[56px] md:text-[64px] leading-none text-[#1b2e44]">
          Stylist
        </h1>
        {messages.length > 0 && (
          <button type="button" onClick={handleClear} className="ed-link text-[13px] mb-2">
            Clear
          </button>
        )}
      </div>

      {/* Messages thread */}
      <div className="flex-1 space-y-6">
        {loading ? (
          <div className="space-y-4 animate-pulse">
            <div className="ml-auto h-10 w-44 bg-[#e3e0da]" />
            <div className="h-32 w-full max-w-[520px] bg-[#e3e0da]" />
          </div>
        ) : messages.length === 0 ? (
          <div className="border-t border-[#1b2e44]/12 pt-8 max-w-[540px]">
            <p className="text-[15px] text-[#4f5d6d] mb-5">
              Ask for a different mood, weather shift, or occasion. My Wardrobe picks straight from your own closet.
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((q) => (
                <button key={q} type="button" className="ed-chip" onClick={() => handleSend(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="flex justify-end">
                <div className="bg-[#e3e0da] px-4 py-2.5 text-[14px] text-[#1b2e44] max-w-[75%]">
                  {msg.content}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="max-w-[560px] space-y-5">
                <p className="text-[14px] leading-relaxed text-[#1b2e44] border-b border-[#1b2e44]/12 pb-3">
                  {msg.content}
                </p>

                {msg.outfits?.map((outfit, idx) => (
                  <div
                    key={`${msg.id}_${idx}`}
                    className="border-b border-[#1b2e44]/12 pb-5"
                  >
                    <div className="flex items-center gap-4 mb-3 overflow-x-auto">
                      {(outfit.garments || []).map((g) => (
                        <div key={g.id} className="h-[112px] w-[96px] shrink-0 flex items-center justify-center">
                          <GarmentThumb garment={g} className="h-full w-full" />
                        </div>
                      ))}
                    </div>

                    <p className="text-[13px] text-[#4f5d6d] mb-3 max-w-[46ch]">
                      {outfit.rationale}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
                      <button
                        type="button"
                        className="ed-link text-[13px]"
                        onClick={() => handleUseToday(outfit)}
                      >
                        Use this today
                      </button>
                      <button
                        type="button"
                        className="ed-link text-[13px]"
                        onClick={() => handleSeeOnMe(outfit)}
                      >
                        See it on me
                      </button>
                      <button
                        type="button"
                        className={`ed-link text-[13px] ${outfit.feedback === 'like' ? 'font-medium text-[#1b2e44] border-[#1b2e44]' : ''}`}
                        onClick={() => handleFeedback(msg.id, idx, outfit, 'like')}
                      >
                        {outfit.feedback === 'like' ? 'Liked' : 'I like this'}
                      </button>
                      <button
                        type="button"
                        className={`ed-link text-[13px] ${outfit.feedback === 'dislike' ? 'font-medium text-[#8f2d26]' : ''}`}
                        onClick={() => handleFeedback(msg.id, idx, outfit, 'dislike')}
                      >
                        {outfit.feedback === 'dislike' ? 'Skipped' : 'Not for me'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )
        )}
        <div ref={endRef} />
      </div>

      {/* Bottom sticky composer matching nav_check2.png */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="fixed bottom-[52px] inset-x-0 z-30 bg-[#eeecea] border-t border-[#1b2e44]/10 py-3 px-6"
      >
        <div className="mx-auto max-w-[680px] flex items-center gap-3">
          <input
            type="text"
            className="ed-input flex-1 min-h-[42px] text-[14px]"
            placeholder="Too formal? Filming at 3?"
            aria-label="Ask your stylist"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" className="btn-primary min-h-[42px] px-5 text-[14px]" disabled={sending}>
            {sending ? '...' : 'Send'}
          </button>
        </div>
      </form>

      <TryOnModal
        open={tryOnState.open}
        needsPhoto={tryOnState.needsPhoto}
        data={tryOnState.data}
        onClose={() => setTryOnState({ open: false, needsPhoto: false, data: null })}
        onToast={onToast}
      />
    </div>
  );
}
