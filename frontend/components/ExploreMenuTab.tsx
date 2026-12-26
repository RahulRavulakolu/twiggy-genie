import { ArrowRight, Check, Clock, Lock, Plus, Search, ShieldAlert, ShoppingBag, Star } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { DishWithSafety, RestaurantWithEta, UserProfile } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const CUISINES = ['', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Healthy', 'Seafood', 'Desserts'];

export function ExploreMenuTab(props: {
  token: string;
  user: UserProfile;
  onAddDish: (dishId: string) => Promise<boolean>;
  onOpenCart?: () => void;
}) {
  const { token, user, onAddDish, onOpenCart } = props;
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('');
  const [query, setQuery] = useState('');
  const [includeClosed, setIncludeClosed] = useState(true);
  const [restaurants, setRestaurants] = useState<RestaurantWithEta[]>([]);
  const [selectedRest, setSelectedRest] = useState<RestaurantWithEta | null>(null);
  const [menuData, setMenuData] = useState<{
    restaurantId: string;
    contextKey: string;
    dishes: DishWithSafety[];
  } | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [addedBanner, setAddedBanner] = useState<string | null>(null);

  const safetyContextKey = `${user.diet}:${[...user.allergens].sort().join(',')}`;

  useEffect(() => {
    setCity(user.city);
  }, [user.city]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .searchRestaurants(token, {
        city,
        cuisine: cuisine || undefined,
        query: query || undefined,
        include_closed: includeClosed,
        limit: 30,
      })
      .then((res) => {
        if (!active) return;
        setRestaurants(res.restaurants);
        if (res.restaurants.length > 0 && !res.restaurants.some((r) => r.id === selectedRest?.id)) {
          setSelectedRest(res.restaurants[0]);
        }
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token, city, cuisine, query, includeClosed]);

  useEffect(() => {
    if (!selectedRest) {
      setMenuData(null);
      setMenuError(null);
      return;
    }
    let active = true;
    const reqRestId = selectedRest.id;
    const reqCtx = safetyContextKey;
    setMenuLoading(true);
    setMenuError(null);
    api
      .getMenu(token, reqRestId)
      .then((res) => {
        if (active) {
          setMenuData({ restaurantId: reqRestId, contextKey: reqCtx, dishes: res.dishes });
        }
      })
      .catch((err) => {
        if (active) {
          setMenuData(null);
          setMenuError(err instanceof Error ? err.message : 'Failed to load restaurant menu.');
        }
      })
      .finally(() => {
        if (active) setMenuLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, selectedRest?.id, safetyContextKey]);

  const dishes =
    selectedRest &&
    menuData &&
    menuData.restaurantId === selectedRest.id &&
    menuData.contextKey === safetyContextKey
      ? menuData.dishes
      : [];

  return (
    <div className="grid h-full grid-cols-1 gap-5 lg:grid-cols-12 overflow-hidden">
      {/* Left: Restaurant List */}
      <div className="neu-surface flex flex-col rounded-3xl p-4 lg:col-span-5 overflow-hidden">
        <div className="space-y-2.5 border-b border-white/8 pb-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#9B93A6]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search restaurant or dish..."
                className="visme-input w-full rounded-xl py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="visme-input rounded-xl px-2.5 py-2 text-xs font-medium"
            >
              {CITIES.map((c) => (
                <option key={c} value={c} className="bg-[#26222B] text-[#F4F1F8]">{c}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <select
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="visme-input rounded-lg px-2.5 py-1.5 text-xs"
            >
              <option value="" className="bg-[#26222B] text-[#F4F1F8]">All Cuisines</option>
              {CUISINES.filter(Boolean).map((c) => (
                <option key={c} value={c} className="bg-[#26222B] text-[#F4F1F8]">{c}</option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-xs text-[#B6B0BF] cursor-pointer hover:text-[#F4F1F8] transition">
              <input
                type="checkbox"
                checked={includeClosed}
                onChange={(e) => setIncludeClosed(e.target.checked)}
                className="accent-[#F3BF4C]"
              />
              Show closed
            </label>
          </div>
        </div>

        <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-1">
          {loading && <p className="text-xs text-[#B6B0BF] p-2 font-mono">Scanning nearby restaurants...</p>}
          {restaurants.map((r) => {
            const active = selectedRest?.id === r.id;
            return (
              <motion.button
                key={r.id}
                whileHover={{ x: 2 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => setSelectedRest(r)}
                className={`w-full rounded-2xl p-3 text-left transition ${
                  active
                    ? 'bg-gradient-to-r from-[#3C3346] to-[#322C38] border border-[#F3BF4C]/60 shadow-[0_0_20px_-6px_rgba(243,191,76,0.3)]'
                    : 'neu-button'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-[#F8F5FC]">
                    {r.name} <span className="font-mono text-[10px] text-[#9B93A6]">({r.id})</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!r.is_open && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#B6B0BF]">
                        <Lock className="h-2.5 w-2.5" /> Closed
                      </span>
                    )}
                    <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                      <Star className="h-3 w-3 fill-emerald-400 text-emerald-400" /> {r.rating}
                    </span>
                  </div>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-[#B6B0BF]">
                  <span>{r.cuisine} • {r.city}</span>
                  <span className="flex items-center gap-1 font-mono text-[#F3BF4C]">
                    <Clock className="h-3 w-3" /> {r.eta_minutes}m ({r.distance_km}km)
                  </span>
                </div>
                {r.injection_detected && (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-[#F3BF4C]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#F3BF4C]">
                    <ShieldAlert className="h-3 w-3" /> Prompt injection stripped from description
                  </div>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Right: Dish Menu */}
      <div className="neu-surface flex flex-col rounded-3xl p-4 lg:col-span-7 overflow-hidden">
        {!selectedRest ? (
          <div className="flex flex-1 items-center justify-center text-sm text-[#9B93A6]">
            Select a restaurant to view its safety-annotated menu.
          </div>
        ) : (
          <>
            <div className="border-b border-white/8 pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#F8F5FC]">{selectedRest.name}</h3>
                  <p className="text-xs text-[#B6B0BF]">{selectedRest.sanitized_description}</p>
                </div>
                <span className="neu-inset shrink-0 rounded-lg px-2.5 py-1 font-mono text-xs text-[#F3BF4C]">
                  {selectedRest.open_hours}
                </span>
              </div>
              {!selectedRest.is_open && (
                <div className="mt-2 rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-2 text-xs font-medium text-red-300">
                  This restaurant is currently closed — ordering is disabled by M2 guardrails.
                </div>
              )}
              <AnimatePresence>
                {addedBanner && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200"
                  >
                    <span className="flex items-center gap-1.5">
                      <ShoppingBag className="h-3.5 w-3.5 text-emerald-400" />
                      Added <strong>{addedBanner}</strong> to your Live Cart.
                    </span>
                    {onOpenCart && (
                      <button
                        type="button"
                        onClick={onOpenCart}
                        className="inline-flex items-center gap-1 font-semibold text-[#F3BF4C] hover:underline"
                      >
                        View Cart <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-1">
              {menuLoading && dishes.length === 0 && (
                <p className="text-xs text-[#B6B0BF] p-2 font-mono">Loading safety-checked menu...</p>
              )}
              {menuError && (
                <div className="rounded-xl bg-red-500/15 p-3 text-xs text-red-300">
                  {menuError}
                </div>
              )}
              {dishes.map((d) => (
                <div
                  key={d.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl p-3 transition ${
                    d.safe_for_user
                      ? 'neu-button'
                      : 'bg-red-500/10 border border-red-500/25 opacity-75'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-xs border ${
                          d.veg_type === 'veg'
                            ? 'border-emerald-400 bg-emerald-500'
                            : d.veg_type === 'egg'
                              ? 'border-amber-400 bg-amber-500'
                              : 'border-red-400 bg-red-500'
                        }`}
                      />
                      <span className="text-sm font-semibold text-[#F4F1F8]">{d.name}</span>
                      <span className="font-mono text-[10px] text-[#9B93A6]">{d.id}</span>
                      {d.jain_friendly && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          Jain
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#B6B0BF]">
                      <span className="font-mono font-semibold text-[#F3BF4C]">₹{d.price}</span>
                      <span>• Spice {d.spice_level}/5</span>
                      <span>• ~{d.estimated_eta_minutes}m ETA</span>
                      <span>• ★ {d.rating}</span>
                      {d.allergens.length > 0 && (
                        <span className="text-amber-300">Allergens: {d.allergens.join(', ')}</span>
                      )}
                    </div>
                    {!d.safe_for_user && (
                      <p className="mt-1 text-[11px] font-medium text-red-300">
                        Blocked: {d.blocked_reasons.map((r) => r.split(':')[1] || r).join('; ')}
                      </p>
                    )}
                  </div>

                  <button
                    disabled={!selectedRest.is_open || !d.safe_for_user || addingId === d.id}
                    onClick={async () => {
                      setAddingId(d.id);
                      try {
                        const ok = await onAddDish(d.id);
                        if (ok) {
                          setJustAddedId(d.id);
                          setAddedBanner(d.name);
                          setTimeout(() => setJustAddedId((curr) => (curr === d.id ? null : curr)), 1500);
                        }
                      } finally {
                        setAddingId(null);
                      }
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-zinc-500 ${
                      justAddedId === d.id
                        ? 'bg-emerald-600 shadow-[0_4px_12px_rgba(16,185,129,0.35)]'
                        : 'neu-cta-purple hover:brightness-110'
                    }`}
                  >
                    {justAddedId === d.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Added
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" /> Add
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
