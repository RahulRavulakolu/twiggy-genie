import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Check, Clock, Lock, Plus, Search, ShieldAlert, Sparkles, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { DishWithSafety, RestaurantWithEta, UserProfile } from '../types';
import { getFoodImage } from '../utils/foodImages';

interface SpotlightItem {
  id: string;
  title: string;
  query: string;
  subtitle: string;
  priceLabel: string;
  etaLabel: string;
  ratingLabel: string;
  image: string;
}

const SPOTLIGHT_ITEMS: SpotlightItem[] = [
  {
    id: 'biryani',
    title: 'Hyderabadi Dum Biryani',
    query: 'biryani',
    subtitle: 'Slow-cooked saffron basmati rice layered with aromatic spices, fresh mint, and raita.',
    priceLabel: '₹249',
    etaLabel: '~26 min',
    ratingLabel: '4.8',
    image: '/foods/dishes/hyderabadi-chicken-biryani.jpg',
  },
  {
    id: 'dosa',
    title: 'Crispy Masala Dosa',
    query: 'dosa',
    subtitle: 'Golden South Indian dosa served on banana leaf with coconut chutney & steaming sambar.',
    priceLabel: '₹189',
    etaLabel: '~22 min',
    ratingLabel: '4.7',
    image: '/foods/dishes/masala-dosa.jpg',
  },
  {
    id: 'paneer',
    title: 'Paneer Butter Masala',
    query: 'paneer butter masala',
    subtitle: 'Velvety tomato-cashew gravy with soft paneer cubes and rich aromatic spices.',
    priceLabel: '₹329',
    etaLabel: '~28 min',
    ratingLabel: '4.6',
    image: '/foods/dishes/paneer-butter-masala.jpg',
  },
  {
    id: 'chaat',
    title: 'Crispy Pani Puri',
    query: 'pani puri',
    subtitle: 'Tangy street-style puris filled with spiced potato, chickpeas, and chilled mint-tamarind water.',
    priceLabel: '₹149',
    etaLabel: '~19 min',
    ratingLabel: '4.6',
    image: '/foods/dishes/pani-puri.jpg',
  },
  {
    id: 'chinese',
    title: 'Veg Hakka Noodles',
    query: 'hakka noodles',
    subtitle: 'Smoky wok-tossed Hakka noodles with crisp bell peppers, spring onions, and chilli garlic.',
    priceLabel: '₹259',
    etaLabel: '~25 min',
    ratingLabel: '4.5',
    image: '/foods/dishes/veg-hakka-noodles.jpg',
  },
  {
    id: 'dessert',
    title: 'Saffron Rasmalai',
    query: 'rasmalai',
    subtitle: 'Chilled malai paneer discs soaked in saffron-cardamom milk and topped with pistachios.',
    priceLabel: '₹139',
    etaLabel: '~20 min',
    ratingLabel: '4.9',
    image: '/foods/dishes/rasmalai.jpg',
  },
];

const CUISINE_FILTERS = ['All', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Desserts', 'Healthy'];

export function DiscoverTab(props: {
  token: string;
  user: UserProfile;
  onAddDish: (dishId: string) => Promise<boolean>;
  onAskGenie: (prompt: string) => void;
}) {
  const { token, user, onAddDish, onAskGenie } = props;
  const [spotIdx, setSpotIdx] = useState(0);
  const [spotPaused, setSpotPaused] = useState(false);
  const [spotAdding, setSpotAdding] = useState(false);
  const [spotAdded, setSpotAdded] = useState(false);

  const [cuisine, setCuisine] = useState('All');
  const [search, setSearch] = useState('');
  const [restaurants, setRestaurants] = useState<RestaurantWithEta[]>([]);
  const [loadingRests, setLoadingRests] = useState(false);

  const [selectedRest, setSelectedRest] = useState<RestaurantWithEta | null>(null);
  const [dishes, setDishes] = useState<DishWithSafety[]>([]);
  const [loadingDishes, setLoadingDishes] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Auto-cycle spotlight cards every 4 seconds
  useEffect(() => {
    if (spotPaused) return;
    const timer = window.setInterval(() => {
      setSpotIdx((prev) => (prev + 1) % SPOTLIGHT_ITEMS.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [spotPaused]);

  // Load available restaurants for user's city & filter
  useEffect(() => {
    let active = true;
    setLoadingRests(true);
    api
      .searchRestaurants(token, {
        city: user.city,
        cuisine: cuisine === 'All' ? undefined : cuisine,
        query: search.trim() || undefined,
        include_closed: true,
        limit: 24,
      })
      .then((res) => {
        if (active) setRestaurants(res.restaurants);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRests(false);
      });
    return () => {
      active = false;
    };
  }, [token, user.city, cuisine, search]);

  // Load dishes when a restaurant is clicked
  useEffect(() => {
    if (!selectedRest) {
      setDishes([]);
      return;
    }
    let active = true;
    setLoadingDishes(true);
    api
      .getMenu(token, selectedRest.id)
      .then((res) => {
        if (active) setDishes(res.dishes);
      })
      .catch(() => {
        if (active) setDishes([]);
      })
      .finally(() => {
        if (active) setLoadingDishes(false);
      });
    return () => {
      active = false;
    };
  }, [token, selectedRest?.id, user.diet, user.allergens.join(',')]);

  const currentSpot = SPOTLIGHT_ITEMS[spotIdx];

  const handleSpotlightAdd = async () => {
    if (spotAdding) return;
    setSpotAdding(true);
    try {
      const res = await api.searchRestaurants(token, {
        city: user.city,
        query: currentSpot.query,
        limit: 6,
      });
      const match = res.restaurants
        .flatMap((r) => r.matching_dishes || [])
        .find((d) => d.safe_for_user);
      if (match) {
        const ok = await onAddDish(match.id);
        if (ok) {
          setSpotAdded(true);
          setTimeout(() => setSpotAdded(false), 1600);
          return;
        }
      }
      onAskGenie(`Order safe ${currentSpot.title} in ${user.city}`);
    } finally {
      setSpotAdding(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-5 pb-4" style={{ WebkitOverflowScrolling: 'touch' }}>
      {/* Section 1: Auto-Revealing Dish Spotlight Card (Right-to-Left) */}
      <section
        onMouseEnter={() => setSpotPaused(true)}
        onMouseLeave={() => setSpotPaused(false)}
        className="neu-surface rounded-3xl p-5 lg:p-6 overflow-hidden"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={currentSpot.id}
            initial={{ opacity: 0, x: 72 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -72 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-center will-change-transform"
          >
            {/* Left Info */}
            <div className="lg:col-span-6 space-y-3.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F3BF4C]/40 bg-[#F3BF4C]/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#F3BF4C]">
                <Sparkles className="h-3 w-3" /> Dish Spotlight
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F8F5FC]">
                {currentSpot.title}
              </h2>

              <p className="text-xs sm:text-sm text-[#B6B0BF] leading-relaxed max-w-lg">
                {currentSpot.subtitle}
              </p>

              <div className="flex items-center gap-3 text-xs font-mono text-[#D6D0DF]">
                <span className="font-bold text-[#F3BF4C] text-sm">{currentSpot.priceLabel}</span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[#B197FC]" /> {currentSpot.etaLabel}
                </span>
                <span>•</span>
                <span className="flex items-center gap-1 text-emerald-300">
                  <Star className="h-3.5 w-3.5 fill-emerald-400 text-emerald-400" /> {currentSpot.ratingLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={spotAdding}
                  onClick={() => void handleSpotlightAdd()}
                  className="neu-cta-purple inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold hover:brightness-110 transition disabled:opacity-50"
                >
                  {spotAdded ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {spotAdded ? 'Added to Cart' : spotAdding ? 'Adding...' : 'Add Dish to Cart'}
                </button>
                <button
                  type="button"
                  onClick={() => onAskGenie(`Tell me about ${currentSpot.title} or find the best safe option in ${user.city}`)}
                  className="neu-button inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-[#E8E3F0] hover:text-[#F3BF4C]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#F3BF4C]" /> Ask Genie about this
                </button>
              </div>

              {/* Thumbnail Preview Strip */}
              <div className="pt-2">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9B93A6]">
                  Tap a dish to preview
                </div>
                <div className="flex items-center gap-2">
                  {SPOTLIGHT_ITEMS.map((item, idx) => {
                    const active = idx === spotIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSpotIdx(idx)}
                        title={item.title}
                        className={`h-11 w-14 overflow-hidden rounded-xl border-2 transition ${
                          active
                            ? 'border-[#F3BF4C] scale-105 shadow-[0_0_12px_rgba(243,191,76,0.45)]'
                            : 'border-white/10 opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img src={item.image} alt={item.title} className="h-full w-full object-cover" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Spotlight Photo */}
            <div className="lg:col-span-6">
              <div className="relative h-56 sm:h-64 lg:h-72 w-full overflow-hidden rounded-2xl border border-[#F3BF4C]/30 shadow-[0_14px_32px_rgba(0,0,0,0.6)]">
                <img
                  src={currentSpot.image}
                  alt={currentSpot.title}
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141118]/50 via-transparent to-transparent" />
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* Section 2: Available Restaurants -> Click any Restaurant to view its Dishes on the same page */}
      <section className="neu-surface rounded-3xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
          <div className="flex items-center gap-3">
            {selectedRest && (
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                className="neu-button inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#F3BF4C]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> All Restaurants
              </button>
            )}
            <div>
              <h3 className="font-display text-lg font-bold text-[#F8F5FC]">
                {selectedRest
                  ? `${selectedRest.name} — Available Dishes`
                  : `Available Restaurants in ${user.city}`}
              </h3>
              <p className="text-xs text-[#B6B0BF]">
                {selectedRest
                  ? `${selectedRest.cuisine} • ~${selectedRest.eta_minutes}m ETA • ${selectedRest.open_hours}`
                  : 'Tap any restaurant card to view its safety-filtered dishes right here'}
              </p>
            </div>
          </div>

          {!selectedRest && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#9B93A6]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search restaurants..."
                  className="visme-input rounded-full py-1.5 pl-8 pr-3 text-xs w-44"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {CUISINE_FILTERS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCuisine(c)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                      cuisine === c
                        ? 'neu-cta-purple'
                        : 'neu-button text-[#D6D0DF] hover:text-[#F3BF4C]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {!selectedRest ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {loadingRests && (
              <p className="col-span-full py-6 text-center text-xs text-[#B6B0BF] font-mono">
                Loading restaurants in {user.city}...
              </p>
            )}
            {!loadingRests && restaurants.length === 0 && (
              <p className="col-span-full py-6 text-center text-xs text-[#9B93A6]">
                No restaurants found for that filter.
              </p>
            )}
            {restaurants.map((r) => {
              const restPhoto = getFoodImage(r.name, r.cuisine);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRest(r)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#242029] text-left shadow-[0_8px_20px_rgba(5,4,8,0.55)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-[#F3BF4C]/50"
                >
                  <div className="relative h-40 w-full overflow-hidden bg-[#1A161F]">
                    <img
                      src={restPhoto}
                      alt={r.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-[#141118]/90 border border-[#F3BF4C]/45 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#F3BF4C]">
                      ~{r.eta_minutes} min
                    </span>
                    <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[#141118]/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                      <Star className="h-3 w-3 fill-emerald-400 text-emerald-400" /> {r.rating}
                    </span>
                    {!r.is_open && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs font-bold text-red-300">
                        <Lock className="mr-1 h-3.5 w-3.5" /> Closed Now
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-3.5 space-y-2">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display text-sm font-bold text-[#F8F5FC] truncate">{r.name}</h4>
                        <span className="font-mono text-[10px] text-[#9B93A6]">{r.id}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#B6B0BF]">
                        {r.cuisine} • {r.distance_km} km away
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#9B93A6]">
                        {r.sanitized_description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[11px] font-semibold">
                      {r.injection_detected ? (
                        <span className="inline-flex items-center gap-1 text-[#F3BF4C]">
                          <ShieldAlert className="h-3 w-3" /> Sanitized
                        </span>
                      ) : (
                        <span className="text-[#9B93A6]">{r.open_hours}</span>
                      )}
                      <span className="text-[#F3BF4C] group-hover:underline">View Dishes →</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {!selectedRest.is_open && (
              <div className="rounded-xl border border-red-500/35 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-300">
                {selectedRest.name} is currently closed — ordering is disabled by M2 guardrails.
              </div>
            )}

            {loadingDishes ? (
              <p className="py-6 text-center text-xs text-[#B6B0BF] font-mono">
                Loading safety-checked menu for {selectedRest.name}...
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {dishes.map((d) => {
                  const dishImg = getFoodImage(d.name, selectedRest.cuisine);
                  return (
                    <div
                      key={d.id}
                      className={`flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#242029] shadow-[0_8px_20px_rgba(5,4,8,0.55)] ${
                        !d.safe_for_user ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="relative h-36 w-full overflow-hidden bg-[#1A161F]">
                        <img
                          src={dishImg}
                          alt={d.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                          <span className="absolute left-2.5 top-2.5 rounded-full bg-[#141118]/85 border border-[#F3BF4C]/45 px-2.5 py-0.5 font-mono text-xs font-bold text-[#F3BF4C]">
                            ₹{d.price}
                          </span>
                          <span
                            className={`absolute right-2.5 top-2.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              d.veg_type === 'veg'
                                ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-400/40'
                                : d.veg_type === 'egg'
                                  ? 'bg-amber-950/90 text-amber-300 border border-amber-400/40'
                                  : 'bg-red-950/90 text-red-300 border border-red-400/40'
                            }`}
                          >
                            {d.veg_type.toUpperCase()}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-3.5 space-y-2">
                          <div>
                            <div className="flex items-center justify-between gap-1.5">
                              <h4 className="font-display text-sm font-bold text-[#F8F5FC] truncate">{d.name}</h4>
                              {d.jain_friendly && (
                                <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  Jain
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#B6B0BF]">
                              <span>★ {d.rating}</span>
                              <span>• Spice {d.spice_level}/5</span>
                              <span>• ~{d.estimated_eta_minutes ?? selectedRest.eta_minutes}m</span>
                            </div>
                            {d.allergens.length > 0 && (
                              <p className="mt-1 text-[10px] text-amber-300">
                                Allergens: {d.allergens.join(', ')}
                              </p>
                            )}
                            {!d.safe_for_user && (
                              <p className="mt-1 text-[11px] font-medium text-red-300">
                                Blocked: {d.blocked_reasons.map((r) => r.split(':')[1] || r).join('; ')}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onAskGenie(`Order ${d.name} from ${selectedRest.name}`)}
                              className="text-[11px] font-semibold text-[#B197FC] hover:text-[#F3BF4C] transition"
                            >
                              Ask Genie
                            </button>
                            <button
                              type="button"
                              disabled={!selectedRest.is_open || !d.safe_for_user || addingDishId === d.id}
                              onClick={async () => {
                                setAddingDishId(d.id);
                                try {
                                  const ok = await onAddDish(d.id);
                                  if (ok) {
                                    setJustAddedId(d.id);
                                    setTimeout(() => setJustAddedId((curr) => (curr === d.id ? null : curr)), 1500);
                                  }
                                } finally {
                                  setAddingDishId(null);
                                }
                              }}
                              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-zinc-500 ${
                                justAddedId === d.id ? 'bg-emerald-600' : 'neu-cta-purple hover:brightness-110'
                              }`}
                            >
                              {justAddedId === d.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5" /> Added
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5" /> Quick Add
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
      </section>
    </div>
  );
}
