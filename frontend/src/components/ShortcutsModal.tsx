/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
import { motion, AnimatePresence } from 'framer-motion';
import { X, Keyboard } from 'lucide-react';
import { Panel } from './ui/Panel';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + K', desc: 'Open command palette' },
  { keys: 'Ctrl / Cmd + J', desc: 'Toggle AI Assistant' },
  { keys: 'T', desc: 'Toggle Time Machine' },
  { keys: 'L', desc: 'Toggle Layers drawer' },
  { keys: 'S', desc: 'Toggle Sun time panel' },
  { keys: 'R', desc: 'Reset camera to orbit' },
  { keys: '/', desc: 'Focus place search' },
  { keys: '?', desc: 'Show keyboard shortcuts' },
  { keys: 'Esc', desc: 'Close open panels' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <Panel variant="card" className="glass-panel-solid">
              <div className="flex items-center justify-between border-b border-geoxis-cyan/20 pb-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Keyboard className="h-4 w-4 text-geoxis-cyan" />
                  <span>Keyboard Shortcuts</span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close shortcuts"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ul className="mt-3 space-y-2.5 text-xs">
                {SHORTCUTS.map((s) => (
                  <li key={s.keys} className="flex items-center justify-between gap-4">
                    <span className="text-slate-200">{s.desc}</span>
                    <kbd className="shrink-0 rounded border border-geoxis-cyan/35 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-geoxis-cyan">
                      {s.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </Panel>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
