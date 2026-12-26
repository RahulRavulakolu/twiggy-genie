import { ArrowLeft, Check, Plus, Search, Store, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { GroupOrder } from '../types';

type GroupRestaurant = {
  id: string;
  name: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
};

type GroupDish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};

export function GroupJoinView({ groupId }: { groupId: string }) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [memberName, setMemberName] = useState('Friend');
  const [dishId, setDishId] = useState('');
  const [qty, setQty] = useState(1);
  const [restaurants, setRestaurants] = useState<GroupRestaurant[]>([]);
  const [selectedRestId, setSelectedRestId] = useState('');
  const [dishes, setDishes] = useState<GroupDish[]>([]);
  const [dishQuery, setDishQuery] = useState('');
  const [menuLoading, setMenuLoading] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadGroup = async () => {
    try {
      const res = await api.getGroup(groupId);
      setGroup(res.group);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Group not found');
    }
  };

  const loadMenu = async (restId?: string) => {
    setMenuLoading(true);
    try {
      const res = await api.getGroupMenu(groupId, restId);
      setRestaurants(res.restaurants);
      setSelectedRestId(res.selected_restaurant_id ?? '');
      setDishes(res.dishes);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load restaurant menus');
    } finally {
      setMenuLoading(false);
    }
  };

  useEffect(() => {
    loadGroup();
    loadMenu();
  }, [groupId]);

  const addDishById = async (targetDishId: string, quantity: number) => {
    setErr(null);
    setMsg(null);
    setAddingDishId(targetDishId);
    try {
      const res = await api.addGroupItem(groupId, memberName, targetDishId.trim(), quantity);
      setGroup(res.group);
      setMsg(`Added ${quantity}× dish (${targetDishId.trim()}) to group order!`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add item');
    } finally {
      setAddingDishId(null);
    }
  };

  const filteredDishes = dishes.filter((d) => {
    if (!dishQuery.trim()) return true;
    const q = dishQuery.toLowerCase();
    return d.name.toLowerCase().includes(q) || d.id.toLowerCase().includes(q);
  });

  const selectedRestaurant = restaurants.find((r) => r.id === selectedRestId);

  return (
    <div className="min-h-screen bg-[#09090E] text-slate-100 p-4 md:p-8 flex items-center justify-center relative overflow-hidden">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-orange-500/15 blur-[110px]" />
        <div className="absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-cyan-500/15 blur-[110px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel relative z-10 w-full max-w-2xl rounded-3xl p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-[0_0_20px_rgba(255,90,31,0.4)]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-100">
                {group ? group.title : 'Group Order'}
              </h1>
              {group && (
                <p className="text-xs text-slate-400">
                  Hosted by <strong className="text-slate-200">{group.host_name}</strong> in{' '}
                  <strong className="text-cyan-300">{group.city}</strong>
                </p>
              )}
            </div>
          </div>
          <a
            href="/"
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Main App
          </a>
        </div>

        {err && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{err}</div>}
        {msg && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">{msg}</div>}

        {/* Name + Quantity */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="sm:col-span-2">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Your Name</label>
            <input
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              className="visme-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Qty</label>
            <input
              type="number"
              min={1}
              max={10}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="visme-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        {/* Restaurant & Dish Browser */}
        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
            <Store className="h-4 w-4 text-orange-400" />
            <span>Browse Open Hotels & Dishes {group ? `in ${group.city}` : ''}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={selectedRestId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedRestId(nextId);
                loadMenu(nextId);
              }}
              className="visme-input rounded-xl px-3 py-2 text-xs font-medium"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id} className="bg-[#09090E] text-slate-100">
                  {r.name} ({r.cuisine} • ★{r.rating})
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={dishQuery}
                onChange={(e) => setDishQuery(e.target.value)}
                placeholder="Search dish name..."
                className="visme-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          {selectedRestaurant && (
            <p className="text-[11px] text-slate-400">
              {selectedRestaurant.description} • Hours {selectedRestaurant.open_hours}
            </p>
          )}

          <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
            {menuLoading ? (
              <p className="p-2 text-xs text-slate-400 font-mono">Loading menu...</p>
            ) : filteredDishes.length === 0 ? (
              <p className="p-2 text-xs text-slate-500">No dishes match your search.</p>
            ) : (
              filteredDishes.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          d.veg_type === 'veg' ? 'bg-emerald-400' : d.veg_type === 'egg' ? 'bg-amber-400' : 'bg-red-400'
                        }`}
                      />
                      <span className="truncate text-xs font-semibold text-slate-100">{d.name}</span>
                      <span className="font-mono text-[10px] text-slate-500">{d.id}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400 font-mono">
                      ₹{d.price} • Spice {d.spice_level}/5 • Prep {d.prep_minutes}m
                      {d.allergens.length > 0 ? ` • Allergens: ${d.allergens.join(', ')}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={addingDishId === d.id || !memberName.trim()}
                    onClick={() => addDishById(d.id, qty)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-gradient-to-r from-orange-500 to-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {addingDishId === d.id ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {addingDishId === d.id ? 'Added' : 'Add'}
                  </button>
                </div>
              ))
            )}
          </div>

          <details className="pt-1">
            <summary className="cursor-pointer text-[11px] font-medium text-slate-400 hover:text-slate-200">
              Know a Dish ID already? Add directly by ID
            </summary>
            <div className="mt-2 flex gap-2">
              <input
                value={dishId}
                onChange={(e) => setDishId(e.target.value)}
                placeholder="e.g. D0001"
                className="visme-input flex-1 rounded-xl px-3 py-1.5 font-mono text-xs"
              />
              <button
                type="button"
                disabled={!dishId.trim() || !memberName.trim() || addingDishId !== null}
                onClick={() => addDishById(dishId, qty)}
                className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
              >
                Add by ID
              </button>
            </div>
          </details>
        </div>

        {/* Current Group Items */}
        {group && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
            <div className="flex justify-between text-xs font-bold text-slate-200">
              <span>Current Group Items ({group.items.length})</span>
              <span className="font-mono text-emerald-400">₹{group.total}</span>
            </div>
            {group.items.length === 0 ? (
              <p className="text-xs text-slate-500">No items added yet.</p>
            ) : (
              group.items.map((it, idx) => (
                <div key={idx} className="flex justify-between text-xs text-slate-300">
                  <span><strong>{it.member_name}</strong>: {it.quantity}× {it.dish_name}</span>
                  <span className="font-mono">₹{it.price * it.quantity}</span>
                </div>
              ))
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
