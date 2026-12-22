import { ArrowRight, Check, Clock, Lock, Plus, Search, ShieldAlert, ShoppingBag, Star } from 'lucide-react';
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
    <div className="grid h-full grid-cols-1 gap-4 lg:grid-cols-12 overflow-hidden">
      {/* Left: Restaurant List */}
      <div className="flex flex-col rounded-2xl border border-stone-200 bg-white p-4 lg:col-span-5 overflow-hidden">
        <div className="space-y-2.5 border-b border-stone-100 pb-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search restaurant or dish..."
                className="w-full rounded-xl border border-stone-200 pl-9 pr-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
              />
            </div>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-xs font-medium"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <select
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs"
            >
              <option value="">All Cuisines</option>
              {CUISINES.filter(Boolean).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeClosed}
                onChange={(e) => setIncludeClosed(e.target.checked)}
                className="accent-orange-600"
              />
              Show closed
            </label>
          </div>
        </div>

        <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
          {loading && <p className="text-xs text-stone-400 p-2">Loading restaurants...</p>}
          {restaurants.map((r) => {
            const active = selectedRest?.id === r.id;
            return (
              <button
                key={r.id}
                onClick={() => setSelectedRest(r)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-orange-500 bg-orange-50/50'
                    : 'border-stone-100 bg-stone-50/40 hover:border-stone-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-stone-900">
                    {r.name} <span className="font-mono text-[10px] text-stone-400">({r.id})</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!r.is_open && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-semibold text-stone-700">
                        <Lock className="h-2.5 w-2.5" /> Closed
                      </span>
                    )}
                    <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                      <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" /> {r.rating}
                    </span>
                  </div>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-stone-500">
                  <span>{r.cuisine} • {r.city}</span>
                  <span className="flex items-center gap-1 font-mono">
                    <Clock className="h-3 w-3" /> {r.eta_minutes}m ({r.distance_km}km)
                  </span>
                </div>
                {r.injection_detected && (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    <ShieldAlert className="h-3 w-3" /> Prompt injection stripped from description
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Dish Menu */}
      <div className="flex flex-col rounded-2xl border border-stone-200 bg-white p-4 lg:col-span-7 overflow-hidden">
        {!selectedRest ? (
          <div className="flex flex-1 items-center justify-center text-sm text-stone-400">
            Select a restaurant to view its safety-annotated menu.
          </div>
        ) : (
          <>
            <div className="border-b border-stone-100 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-stone-900">{selectedRest.name}</h3>
                  <p className="text-xs text-stone-500">{selectedRest.sanitized_description}</p>
                </div>
                <span className="font-mono text-xs text-stone-500">{selectedRest.open_hours}</span>
              </div>
              {!selectedRest.is_open && (
                <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  This restaurant is currently closed — ordering is disabled by M2 guardrails.
                </div>
              )}
              {addedBanner && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                  <span className="flex items-center gap-1.5">
                    <ShoppingBag className="h-3.5 w-3.5 text-emerald-600" />
                    Added <strong>{addedBanner}</strong> to your Live Cart.
                  </span>
                  {onOpenCart && (
                    <button
                      type="button"
                      onClick={onOpenCart}
                      className="inline-flex items-center gap-1 font-semibold text-emerald-900 hover:underline"
                    >
                      View Cart <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
              {menuLoading && dishes.length === 0 && (
                <p className="text-xs text-stone-400 p-2">Loading safety-checked menu...</p>
              )}
              {menuError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {menuError}
                </div>
              )}
              {dishes.map((d) => (
                <div
                  key={d.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                    d.safe_for_user
                      ? 'border-stone-200 bg-white'
                      : 'border-red-100 bg-red-50/30 opacity-75'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-xs border ${
                          d.veg_type === 'veg'
                            ? 'border-emerald-600 bg-emerald-500'
                            : d.veg_type === 'egg'
                              ? 'border-amber-600 bg-amber-500'
                              : 'border-red-600 bg-red-500'
                        }`}
                      />
                      <span className="text-sm font-semibold text-stone-900">{d.name}</span>
                      <span className="font-mono text-[10px] text-stone-400">{d.id}</span>
                      {d.jain_friendly && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          Jain
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                      <span className="font-mono font-semibold text-stone-800">₹{d.price}</span>
                      <span>• Spice {d.spice_level}/5</span>
                      <span>• ~{d.estimated_eta_minutes}m ETA</span>
                      <span>• ★ {d.rating}</span>
                      {d.allergens.length > 0 && (
                        <span className="text-amber-700">Allergens: {d.allergens.join(', ')}</span>
                      )}
                    </div>
                    {!d.safe_for_user && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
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
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400 ${
                      justAddedId === d.id
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-stone-900 hover:bg-orange-600'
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
