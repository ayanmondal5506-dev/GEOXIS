import { motion, AnimatePresence } from 'framer-motion';

interface LoadingScreenProps {
  visible: boolean;
}

export function LoadingScreen({ visible }: LoadingScreenProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0D1520]"
          role="status"
          aria-live="polite"
          aria-label="Loading GEOXIS 3D Earth Explorer"
        >
          <div className="relative flex items-center justify-center">
            <div className="h-24 w-24 rounded-full border border-geoxis-cyan/30 animate-ping absolute" />
            <img
              src="/geoxis-logo.svg"
              alt="GEOXIS Logo"
              className="h-20 w-20 drop-shadow-[0_0_24px_rgba(34,197,232,0.45)]"
            />
          </div>
          <h1 className="mt-6 text-2xl font-bold tracking-[0.28em] text-slate-100">
            GEOXIS
          </h1>
          <p className="mt-2 text-xs uppercase tracking-[0.2em] text-geoxis-cyan/80">
            Initializing 3D Earth Engine
          </p>
          <p className="mt-6 text-[11px] text-slate-500">
            © 2026 GEOXIS · Developed by Ayan Mondal
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
