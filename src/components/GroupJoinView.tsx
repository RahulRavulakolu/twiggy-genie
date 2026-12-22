import { ArrowLeft, Plus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { GroupOrder } from '../types';

export function GroupJoinView({ groupId }: { groupId: string }) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [memberName, setMemberName] = useState('');
  const [dishId, setDishId] = useState('D0001');
  const [quantity, setQuantity] = useState(1);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getGroup(groupId)
      .then((res) => setGroup(res.group))
      .catch((err) => setError(err instanceof Error ? err.message : 'Group not found'));
  }, [groupId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.addGroupItem(groupId, memberName || 'Friend', dishId, quantity);
      setGroup(res.group);
      setStatusMsg('Added your dish to the group order!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add item');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] p-6 flex flex-col items-center justify-center">
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-orange-600" />
            <h1 className="font-display text-lg font-bold text-stone-900">
              {group ? group.title : 'Group Order'}
            </h1>
          </div>
          <a href="/" className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500 hover:text-stone-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Main App
          </a>
        </div>

        {group && (
          <p className="text-xs text-stone-500">
            Hosted by <strong>{group.host_name}</strong> in <strong>{group.city}</strong>
            {group.restaurant_name ? ` • Locked to ${group.restaurant_name}` : ''}
          </p>
        )}

        {error && <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
        {statusMsg && <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{statusMsg}</div>}

        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-stone-600">Your Name</label>
            <input
              type="text"
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="e.g. Rohan"
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-stone-600">Dish ID (e.g. D0001..D3000)</label>
              <input
                type="text"
                required
                value={dishId}
                onChange={(e) => setDishId(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600">Qty</label>
              <input
                type="number"
                min={1}
                max={20}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
          >
            <Plus className="h-4 w-4" /> Add My Item to Group
          </button>
        </form>

        {group && group.items.length > 0 && (
          <div className="border-t border-stone-100 pt-3 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">Current Group Items</h3>
            {group.items.map((item, i) => (
              <div key={i} className="flex justify-between rounded-lg bg-stone-50 px-3 py-2 text-xs">
                <span>
                  <strong>{item.member_name}</strong>: {item.quantity}× {item.dish_name} ({item.dish_id})
                </span>
                <span className="font-mono font-bold">₹{item.price * item.quantity}</span>
              </div>
            ))}
            <div className="text-right font-mono text-sm font-bold text-stone-900">Total: ₹{group.total}</div>
          </div>
        )}
      </div>
    </div>
  );
}
