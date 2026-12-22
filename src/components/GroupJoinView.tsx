import { ArrowLeft, Check, Plus, Search, Store, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { GroupOrder } from '../types';

interface GroupRestaurant {
  id: string;
  name: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
}

interface GroupDish {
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
}

export function GroupJoinView({ groupId }: { groupId: string }) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [restaurants, setRestaurants] = useState<GroupRestaurant[]>([]);
  const [selectedRestId, setSelectedRestId] = useState<string>('');
  const [dishes, setDishes] = useState<GroupDish[]>([]);
  const [dishSearch, setDishSearch] = useState('');
  const [memberName, setMemberName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMenu = (restId?: string) => {
    api
      .getGroupMenu(groupId, restId)
      .then((res) => {
        setGroup(res.group);
        setRestaurants(res.restaurants);
        if (res.selected_restaurant_id) setSelectedRestId(res.selected_restaurant_id);
        setDishes(res.dishes);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Group not found'));
  };

  useEffect(() => {
    loadMenu();
  }, [groupId]);

  const handleSelectRestaurant = (restId: string) => {
    setSelectedRestId(restId);
    loadMenu(restId);
  };

  const handleAddDish = async (dish: GroupDish) => {
    if (!memberName.trim()) {
      setError('Please enter your name first before adding a dish.');
      return;
    }
    setError(null);
    setStatusMsg(null);
    setAddingId(dish.id);
    try {
      const res = await api.addGroupItem(groupId, memberName.trim(), dish.id, quantity);
      setGroup(res.group);
      setJustAddedId(dish.id);
      setStatusMsg(`Added ${quantity}× ${dish.name} for ${memberName.trim()}!`);
      setTimeout(() => setJustAddedId((curr) => (curr === dish.id ? null : curr)), 1500);
      loadMenu(dish.restaurant_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add item');
    } finally {
      setAddingId(null);
    }
  };

  const filteredDishes = dishes.filter((d) =>
    dishSearch.trim() ? d.name.toLowerCase().includes(dishSearch.trim().toLowerCase()) : true
  );

  return (
    <div className="min-h-screen bg-[#FAF7F2] p-4 sm:p-6 flex flex-col items-center">
      <div className="w-full max-w-4xl rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-lg space-y-5">
        <div className="flex items-center justify-between border-b border-stone-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-stone-900">
                {group ? group.title : 'Group Order'}
              </h1>
              {group && (
                <p className="text-xs text-stone-500">
                  Hosted by <strong>{group.host_name}</strong> in <strong>{group.city}</strong>
                  {group.restaurant_name ? ` • Locked to ${group.restaurant_name}` : ' • Pick any open restaurant'}
                </p>
              )}
            </div>
          </div>
          <a href="/" className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500 hover:text-stone-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Main App
          </a>
        </div>

        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">{error}</div>}
        {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">{statusMsg}</div>}

        {/* Name + Qty + Restaurant Picker */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-stone-600">Your Name</label>
            <input
              type="text"
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="e.g. Sai Tarun"
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-6">
            <label className="block text-xs font-semibold text-stone-600">
              <Store className="mr-1 inline h-3.5 w-3.5 text-orange-600" />
              Restaurant in {group?.city || 'City'}
            </label>
            <select
              value={selectedRestId}
              disabled={Boolean(group?.restaurant_id)}
              onChange={(e) => handleSelectRestaurant(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.cuisine} • ★ {r.rating})
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-stone-600">Qty</label>
            <input
              type="number"
              min={1}
              max={20}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 font-mono text-sm"
            />
          </div>
        </div>

        {/* Dish Browser + Current Group Items */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
              <input
                type="text"
                value={dishSearch}
                onChange={(e) => setDishSearch(e.target.value)}
                placeholder="Search dishes in this restaurant..."
                className="w-full rounded-xl border border-stone-200 pl-9 pr-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {filteredDishes.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/40 p-3"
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
                      {d.jain_friendly && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          Jain
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                      <span className="font-mono font-semibold text-stone-800">₹{d.price}</span>
                      <span>• Spice {d.spice_level}/5</span>
                      <span>• ★ {d.rating}</span>
                      {d.allergens.length > 0 && (
                        <span className="text-amber-700">Allergens: {d.allergens.join(', ')}</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={addingId === d.id || group?.status === 'ORDERED'}
                    onClick={() => void handleAddDish(d)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition disabled:opacity-40 ${
                      justAddedId === d.id ? 'bg-emerald-600' : 'bg-orange-600 hover:bg-orange-700'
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
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-stone-50/60 p-4 space-y-3 h-fit">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Current Group Items ({group?.items.length ?? 0})
            </h3>
            {!group || group.items.length === 0 ? (
              <p className="text-xs text-stone-400 py-4 text-center">
                No items yet — pick a restaurant and click + Add on any dish!
              </p>
            ) : (
              <div className="space-y-2">
                {group.items.map((item, i) => (
                  <div key={i} className="flex justify-between rounded-xl bg-white border border-stone-100 px-3 py-2 text-xs">
                    <span>
                      <strong>{item.member_name}</strong>: {item.quantity}× {item.dish_name}
                    </span>
                    <span className="font-mono font-bold">₹{item.price * item.quantity}</span>
                  </div>
                ))}
                <div className="border-t border-stone-200 pt-2 flex justify-between font-mono text-sm font-bold text-stone-900">
                  <span>Group Total</span>
                  <span>₹{group.total}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
