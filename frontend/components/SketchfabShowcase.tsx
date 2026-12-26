import { Box, ExternalLink, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { useState } from 'react';
import { ThreeHeroScene } from './ThreeHeroScene';

interface SketchfabDish {
  id: string;
  uid: string;
  title: string;
  cuisine: string;
  prompt: string;
  badge: string;
}

const VERIFIED_SKETCHFAB_MODELS: SketchfabDish[] = [
  {
    id: 'biryani',
    uid: '5a77729ce40c4c77889a71bf60ff9ea9',
    title: 'Hyderabadi Biryani',
    cuisine: 'Biryani',
    prompt: 'Find biryani near me within my budget',
    badge: 'Sketchfab 3D',
  },
  {
    id: 'dosa',
    uid: '71287f13b1e24d62aa25060b3197b6ec',
    title: 'South Indian Masala Dosa',
    cuisine: 'South Indian',
    prompt: 'Order a spicy South Indian dosa under 350',
    badge: 'Sketchfab 3D',
  },
  {
    id: 'idli',
    uid: 'fe31b3ff3a734b9b918611a698ab7bd4',
    title: 'Idli Sambar Platter',
    cuisine: 'South Indian • Jain Friendly',
    prompt: 'Order a light Jain idli meal under 300',
    badge: 'Sketchfab 3D',
  },
  {
    id: 'gulab-jamun',
    uid: 'd2c2cbc73df7403bb1f2d48d3aa161e3',
    title: 'Gulab Jamun Dessert',
    cuisine: 'Desserts',
    prompt: 'Order a sweet dessert under 200',
    badge: 'Sketchfab 3D',
  },
];

export function SketchfabShowcase({ onOrderViaGenie }: { onOrderViaGenie: (prompt: string) => void }) {
  const [selected, setSelected] = useState<SketchfabDish>(VERIFIED_SKETCHFAB_MODELS[0]);
  const [viewMode, setViewMode] = useState<'sketchfab' | 'threejs'>('sketchfab');

  return (
    <div className="grid h-full grid-cols-1 gap-5 lg:grid-cols-12 overflow-hidden">
      {/* Left Dish Switcher */}
      <div className="neu-surface flex flex-col justify-between rounded-3xl p-4 lg:col-span-4 overflow-y-auto">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="neu-cta-purple flex h-9 w-9 items-center justify-center rounded-xl">
                <Box className="h-4 w-4 text-[#F3BF4C]" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#F8F5FC]">3D Dish Studio</h2>
                <p className="text-[11px] text-[#B6B0BF]">Sketchfab + Three.js WebGL</p>
              </div>
            </div>
            <div className="neu-inset flex rounded-xl p-0.5 text-[11px] font-semibold">
              <button
                onClick={() => setViewMode('sketchfab')}
                className={`rounded-lg px-2.5 py-1 transition ${
                  viewMode === 'sketchfab'
                    ? 'neu-cta-purple'
                    : 'text-[#B6B0BF] hover:text-white'
                }`}
              >
                Sketchfab
              </button>
              <button
                onClick={() => setViewMode('threejs')}
                className={`rounded-lg px-2.5 py-1 transition ${
                  viewMode === 'threejs'
                    ? 'neu-cta-purple'
                    : 'text-[#B6B0BF] hover:text-white'
                }`}
              >
                Three.js
              </button>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            {VERIFIED_SKETCHFAB_MODELS.map((item) => {
              const active = item.id === selected.id;
              return (
                <motion.button
                  key={item.id}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setSelected(item);
                    setViewMode('sketchfab');
                  }}
                  className={`w-full rounded-2xl p-3 text-left transition ${
                    active
                      ? 'bg-gradient-to-r from-[#3C3346] to-[#322C38] border border-[#F3BF4C]/60 shadow-[0_0_20px_-6px_rgba(243,191,76,0.3)]'
                      : 'neu-button'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#F8F5FC]">{item.title}</span>
                    <span className="rounded-full bg-[#F3BF4C]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#F3BF4C]">
                      {item.badge}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#B6B0BF]">{item.cuisine}</p>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 space-y-2 border-t border-white/8 pt-3">
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={() => onOrderViaGenie(selected.prompt)}
            className="neu-cta-purple w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold hover:brightness-110 transition"
          >
            <Sparkles className="h-4 w-4 text-[#F3BF4C]" />
            Order {selected.title} Safely via Genie
          </motion.button>
          <a
            href={`https://sketchfab.com/models/${selected.uid}`}
            target="_blank"
            rel="noreferrer"
            className="neu-button w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-medium text-[#D6D0DF] hover:text-[#F3BF4C]"
          >
            Open on Sketchfab <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Right Interactive 3D Viewport */}
      <div className="neu-surface relative flex flex-col rounded-3xl p-3 lg:col-span-8 overflow-hidden min-h-[380px]">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="font-mono text-xs font-semibold text-[#F4F1F8]">
            {viewMode === 'sketchfab'
              ? `Interactive 3D Model: ${selected.title}`
              : 'Procedural Three.js WebGL Culinary Hologram'}
          </span>
          <span className="rounded-full bg-[#F3BF4C]/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#F3BF4C]">
            Drag to orbit • Scroll to zoom
          </span>
        </div>

        <div className="relative flex-1 overflow-hidden rounded-2xl border border-[#F3BF4C]/20 bg-[#141118] shadow-inner">
          {viewMode === 'sketchfab' ? (
            <iframe
              key={selected.uid}
              title={selected.title}
              src={`https://sketchfab.com/models/${selected.uid}/embed?autostart=1&ui_theme=dark&ui_infos=0&ui_watermark=0`}
              className="h-full w-full min-h-[340px]"
              allow="autoplay; fullscreen; xr-spatial-tracking"
            />
          ) : (
            <div className="h-full w-full min-h-[340px]">
              <ThreeHeroScene activePulse />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
