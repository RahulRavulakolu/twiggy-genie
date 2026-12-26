import { AnimatePresence, motion } from 'framer-motion';
import { SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const CUISINES = ['Any', 'South Indian', 'North Indian', 'Biryani', 'Street Food', 'Healthy', 'Desserts', 'Chinese'];

export function VismeCravingWizard({
  defaultBudget,
  onSubmitPrompt,
}: {
  defaultBudget: number;
  onSubmitPrompt: (prompt: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 140, left: 40 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [cuisine, setCuisine] = useState('South Indian');
  const [spice, setSpice] = useState<'mild' | 'medium' | 'spicy'>('spicy');
  const [budget, setBudget] = useState(Math.min(500, Math.max(150, defaultBudget || 350)));
  const [maxEta, setMaxEta] = useState(30);

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    const spicePhrase = spice === 'spicy' ? 'something spicy' : spice === 'mild' ? 'something mild' : 'something balanced';
    const cuisinePhrase = cuisine === 'Any' ? '' : `${cuisine} `;
    const prompt = `Order ${spicePhrase} ${cuisinePhrase}under ₹${budget} arriving in ${maxEta} minutes`;
    setOpen(false);
    onSubmitPrompt(prompt);
  };

  const toggleOpen = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 8,
        left: Math.max(16, Math.min(rect.left, window.innerWidth - 400)),
      });
    }
    setOpen((v) => !v);
  };

  return (
    <div className="relative shrink-0">
      <motion.button
        ref={btnRef}
        type="button"
        whileTap={{ scale: 0.97 }}
        onClick={toggleOpen}
        className="neu-cta-purple inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[11px] font-semibold"
      >
        <SlidersHorizontal className="h-3 w-3 shrink-0 text-[#F3BF4C]" />
        Craving Form
      </motion.button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div key="craving-portal" className="fixed inset-0 z-50">
                <div
                  className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
                  onClick={() => setOpen(false)}
                />
                <motion.form
                  initial={{ opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  onSubmit={handleLaunch}
                  style={{ position: 'fixed', top: coords.top, left: coords.left }}
                  className="neu-surface z-50 w-[min(24rem,calc(100vw-2rem))] rounded-2xl p-4 space-y-3.5 shadow-2xl"
                >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[#F3BF4C]">
                Smart Order Builder
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-[#B6B0BF] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#B6B0BF]">
                1. Cuisine
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CUISINES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCuisine(c)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      cuisine === c
                        ? 'neu-cta-purple'
                        : 'neu-button text-[#D6D0DF]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#B6B0BF]">
                2. Spice Level
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {(['mild', 'medium', 'spicy'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSpice(lvl)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold capitalize transition ${
                      spice === lvl
                        ? 'neu-cta-purple'
                        : 'neu-button text-[#D6D0DF]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[10px] font-semibold text-[#B6B0BF]">
                  <span>MAX PRICE</span>
                  <span className="font-mono text-[#F3BF4C]">₹{budget}</span>
                </div>
                <input
                  type="range"
                  min={120}
                  max={1000}
                  step={20}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[#F3BF4C]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] font-semibold text-[#B6B0BF]">
                  <span>MAX ETA</span>
                  <span className="font-mono text-[#F3BF4C]">{maxEta}m</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={60}
                  step={5}
                  value={maxEta}
                  onChange={(e) => setMaxEta(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[#F3BF4C]"
                />
              </div>
            </div>

                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    className="neu-cta-purple w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#F3BF4C]" /> Ask Genie via MCP
                  </motion.button>
                </motion.form>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
