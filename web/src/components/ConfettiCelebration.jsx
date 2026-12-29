import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const CONFETTI_PIECES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  left: `${(i * 4.3 + (i % 3) * 2) % 96}%`,
  color: ['#1b2e44', '#c96e4b', '#4d6f5c', '#d8a648', '#52749c'][i % 5],
  rotate: (i % 2 === 0 ? 1 : -1) * (140 + (i % 5) * 40),
  delay: (i % 6) * 0.05,
  size: i % 3 === 0 ? 10 : 7,
}));

export function ConfettiCelebration({ show, onDone }) {
  useEffect(() => {
    if (!show) return undefined;
    const t = setTimeout(() => onDone?.(), 2200);
    return () => clearTimeout(t);
  }, [show, onDone]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          onClick={onDone}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#eeecea]/88 backdrop-blur-[2px] cursor-pointer overflow-hidden"
          role="dialog"
          aria-label="Outfit confirmed"
        >
          {/* Confetti */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {CONFETTI_PIECES.map((c) => (
              <motion.span
                key={c.id}
                initial={{ y: -24, x: 0, opacity: 1, rotate: 0 }}
                animate={{
                  y: '105vh',
                  x: c.id % 2 === 0 ? 32 : -32,
                  opacity: [1, 1, 0],
                  rotate: c.rotate,
                }}
                transition={{ duration: 1.9, delay: c.delay, ease: 'easeIn' }}
                style={{
                  position: 'absolute',
                  left: c.left,
                  top: 0,
                  width: c.size,
                  height: c.size * 1.4,
                  backgroundColor: c.color,
                  borderRadius: 1,
                }}
              />
            ))}
          </div>

          <motion.div
            initial={{ scale: 0.92, y: 18 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex flex-col items-center text-center px-6"
          >
            <h2 className="font-display text-[48px] leading-none text-[#1b2e44]">
              Looking sharp!
            </h2>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
