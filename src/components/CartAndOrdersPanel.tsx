import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { CartView, OrderRecord, OrderStatus } from '../types';

const STATUS_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
];

export function CartAndOrdersPanel(props: {
  cart: CartView | null;
  orders: OrderRecord[];
  onSetQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onQuickConfirm: () => void;
  onCancelOrder: (orderId: string) => void;
}) {
  const { cart, orders, onSetQty, onClearCart, onQuickConfirm, onCancelOrder } = props;
  const activeOrders = orders.slice(0, 3);
  const budgetPct = cart ? Math.min(100, Math.round((cart.total / Math.max(1, cart.user_budget)) * 100)) : 0;

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      {/* Live Cart Card */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-stone-900">Live Cart</h3>
              <p className="text-[11px] text-stone-500">
                {cart?.restaurant ? `${cart.restaurant.name} • ${cart.eta_minutes}m ETA` : 'Empty cart'}
              </p>
            </div>
          </div>
          {cart && cart.items.length > 0 && (
            <button
              onClick={onClearCart}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-400 hover:bg-red-50 hover:text-red-600"
              title="Clear cart"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>

        {!cart || cart.items.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-stone-500">Nothing in your cart yet</p>
            <p className="mt-1 text-xs text-stone-400">
              Ask Genie to find dishes, or pick from Explore Menu.
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Allergen &amp; Diet Guardrails Verified
            </div>

            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50/70 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-xs border ${
                          item.veg_type === 'veg'
                            ? 'border-emerald-600 bg-emerald-500'
                            : item.veg_type === 'egg'
                              ? 'border-amber-600 bg-amber-500'
                              : 'border-red-600 bg-red-500'
                        }`}
                      />
                      <p className="truncate text-xs font-semibold text-stone-900">{item.name}</p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      ₹{item.unit_price} each • Spice {item.spice_level}/5
                      {item.added_by ? ` • by ${item.added_by}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onSetQty(item.dish_id, item.quantity - 1)}
                      className="flex h-6 w-6 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-5 text-center font-mono text-xs font-semibold">{item.quantity}</span>
                    <button
                      onClick={() => onSetQty(item.dish_id, item.quantity + 1)}
                      className="flex h-6 w-6 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <span className="ml-1 w-12 text-right font-mono text-xs font-bold text-stone-900">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Budget Bar */}
            <div className="rounded-xl bg-stone-50 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium">
                <span className="text-stone-500">Budget ₹{cart.user_budget}</span>
                <span className={cart.within_budget ? 'text-emerald-700' : 'text-amber-700 font-semibold'}>
                  {cart.within_budget ? 'Within budget' : `₹${cart.total - cart.user_budget} over budget`}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                <div
                  className={`h-full transition-all ${cart.within_budget ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {cart.exceeds_2000 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>Total exceeds ₹2,000 — Genie will require an extra confirmation step before placing.</span>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-stone-100 pt-2.5">
              <div>
                <div className="text-[11px] text-stone-500">Total (Free delivery)</div>
                <div className="font-mono text-lg font-bold text-stone-900">₹{cart.total}</div>
              </div>
              <button
                onClick={onQuickConfirm}
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition shadow-xs"
              >
                Place Order via Genie
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Live Order Tracker (SSE G3) */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-stone-100 text-stone-700">
              <Bike className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-stone-900">Live Order Tracker</h3>
              <p className="text-[11px] text-stone-500">Real-time SSE lifecycle updates</p>
            </div>
          </div>
        </div>

        {activeOrders.length === 0 ? (
          <p className="py-6 text-center text-xs text-stone-400">No recent orders yet.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {activeOrders.map((order) => {
              const stepIdx = STATUS_STEPS.findIndex((s) => s.key === order.status);
              const isCancelled = order.status === 'CANCELLED';
              const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);

              return (
                <div key={order.id} className="rounded-xl border border-stone-200 bg-stone-50/50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-stone-900">{order.id}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isCancelled
                              ? 'bg-red-100 text-red-700'
                              : order.status === 'DELIVERED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-orange-100 text-orange-700'
                          }`}
                        >
                          {order.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-stone-700">
                        {order.restaurant_name} • <span className="font-mono">₹{order.total}</span>
                      </p>
                    </div>
                    {canCancel && (
                      <button
                        onClick={() => onCancelOrder(order.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                      >
                        <XCircle className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </div>

                  {!isCancelled && (
                    <div className="mt-3 grid grid-cols-5 gap-1">
                      {STATUS_STEPS.map((st, idx) => {
                        const done = idx <= stepIdx;
                        return (
                          <div key={st.key} className="flex flex-col items-center text-center">
                            <div
                              className={`h-1.5 w-full rounded-full transition-all ${
                                done ? 'bg-orange-500' : 'bg-stone-200'
                              }`}
                            />
                            <span
                              className={`mt-1 text-[9px] leading-tight ${
                                done ? 'font-semibold text-stone-800' : 'text-stone-400'
                              }`}
                            >
                              {st.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-between text-[11px] text-stone-500">
                    <span className="flex items-center gap-1">
                      {order.status === 'DELIVERED' ? (
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                      ) : order.status === 'PREPARING' ? (
                        <ChefHat className="h-3 w-3 text-orange-600" />
                      ) : (
                        <Clock className="h-3 w-3 text-stone-400" />
                      )}
                      {order.status_history[order.status_history.length - 1]?.note || order.status}
                    </span>
                    <span className="font-mono">{order.eta_minutes}m ETA</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
