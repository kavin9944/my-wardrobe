import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export function Toast({ message, onDismiss, elevated = false }) {
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.2 }}
          onClick={onDismiss}
          className={`fixed left-1/2 z-50 -translate-x-1/2 cursor-pointer rounded-[2px] bg-[#1b2e44] px-5 py-2.5 text-[14px] font-medium text-[#eeecea] shadow-md min-w-[220px] max-w-[90vw] ${
            elevated ? 'bottom-[124px]' : 'bottom-[92px]'
          }`}
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
