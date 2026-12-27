import { AnimatePresence, motion } from 'framer-motion';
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
    <div className="flex h-full flex-col gap-4 overflow-y-auto pr-0.5">
      {/* Live Cart Card */}
      <section className="neu-surface rounded-3xl p-4">
        <div className="flex items-center justify-between border-b border-white/8 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="neu-cta-purple flex h-9 w-9 items-center justify-center rounded-xl">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-[#F8F5FC]">Live Cart</h3>
              <p className="text-[11px] text-[#B6B0BF]">
                {cart?.restaurant ? `${cart.restaurant.name} • ${cart.eta_minutes}m ETA` : 'Empty cart'}
              </p>
            </div>
          </div>
          {cart && cart.items.length > 0 && (
            <button
              onClick={onClearCart}
              className="neu-button inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-medium text-[#D6D0DF] hover:text-red-400 transition"
              title="Clear cart"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>

        {!cart || cart.items.length === 0 ? (
          <div className="py-7 text-center">
            <p className="text-sm font-medium text-[#D6D0DF]">Nothing in your cart yet</p>
            <p className="mt-1 text-xs text-[#9B93A6]">
              Ask Genie, use the Craving Form, or add dishes from Discover.
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Allergen &amp; Diet Guardrails Verified
            </div>

            <div className="space-y-2">
              <AnimatePresence>
                {cart.items.map((item) => (
                  <motion.div
                    key={item.dish_id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    className="neu-button flex items-center justify-between gap-2 rounded-2xl p-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-xs border ${
                            item.veg_type === 'veg'
                              ? 'border-emerald-400 bg-emerald-500'
                              : item.veg_type === 'egg'
                                ? 'border-amber-400 bg-amber-500'
                                : 'border-red-400 bg-red-500'
                          }`}
                        />
                        <p className="truncate text-xs font-semibold text-[#F4F1F8]">{item.name}</p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#B6B0BF]">
                        ₹{item.unit_price} each • Spice {item.spice_level}/5
                        {item.added_by ? ` • by ${item.added_by}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onSetQty(item.dish_id, item.quantity - 1)}
                        className="neu-button flex h-6 w-6 items-center justify-center rounded-lg text-[#E8E3F0]"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-mono text-xs font-semibold text-[#F8F5FC]">{item.quantity}</span>
                      <button
                        onClick={() => onSetQty(item.dish_id, item.quantity + 1)}
                        className="neu-button flex h-6 w-6 items-center justify-center rounded-lg text-[#E8E3F0]"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <span className="ml-1 w-12 text-right font-mono text-xs font-bold text-[#A78BFA]">
                        ₹{item.line_total}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* Budget Bar */}
            <div className="neu-inset rounded-xl p-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium">
                <span className="text-[#D6D0DF]">Budget ₹{cart.user_budget}</span>
                <span className={cart.within_budget ? 'text-emerald-400 font-semibold' : 'text-[#F3BF4C] font-semibold'}>
                  {cart.within_budget ? 'Within budget' : `₹${cart.total - cart.user_budget} over budget`}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full transition-all duration-300 ${
                    cart.within_budget ? 'bg-gradient-to-r from-emerald-400 to-[#7C5CFF]' : 'bg-[#F3BF4C]'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {cart.exceeds_2000 && (
              <div className="flex items-start gap-2 rounded-xl border border-[#F3BF4C]/35 bg-[#F3BF4C]/12 p-2.5 text-[11px] text-[#FFE29A]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#F3BF4C]" />
                <span>Total exceeds ₹2,000 — Genie will require an extra confirmation step before placing.</span>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-white/8 pt-2.5">
              <div>
                <div className="text-[11px] text-[#B6B0BF]">Total (Free delivery)</div>
                <div className="font-mono text-lg font-bold text-[#F8F5FC]">₹{cart.total}</div>
              </div>
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={onQuickConfirm}
                className="neu-cta-purple rounded-xl px-4 py-2 text-xs font-bold hover:brightness-110 transition"
              >
                Place Order via Genie →
              </motion.button>
            </div>
          </div>
        )}
      </section>

      {/* Live Order Tracker (SSE G3) */}
      <section className="neu-surface rounded-3xl p-4">
        <div className="flex items-center justify-between border-b border-white/8 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="neu-cta-purple flex h-9 w-9 items-center justify-center rounded-xl">
              <Bike className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-[#F8F5FC]">Live Order Tracker</h3>
              <p className="text-[11px] text-[#B6B0BF]">Real-time lifecycle telemetry</p>
            </div>
          </div>
        </div>

        {activeOrders.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#9B93A6]">
            <span className="text-[#F3BF4C]">⏳</span> No recent orders yet.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {activeOrders.map((order) => {
              const stepIdx = STATUS_STEPS.findIndex((s) => s.key === order.status);
              const isCancelled = order.status === 'CANCELLED';
              const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);

              return (
                <motion.div
                  key={order.id}
                  layout
                  className="neu-button rounded-2xl p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#F8F5FC]">{order.id}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isCancelled
                              ? 'bg-red-500/20 text-red-300'
                              : order.status === 'DELIVERED'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-[#F3BF4C]/20 text-[#F3BF4C]'
                          }`}
                        >
                          {order.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-[#D6D0DF]">
                        {order.restaurant_name} • <span className="font-mono text-[#F3BF4C]">₹{order.total}</span>
                      </p>
                    </div>
                    {canCancel && (
                      <button
                        onClick={() => onCancelOrder(order.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-500/15 px-2 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/25"
                      >
                        <XCircle className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </div>

                  {!isCancelled && (() => {
                    const progressMap = [12, 35, 58, 82, 100];
                    const progressPct = progressMap[Math.max(0, Math.min(stepIdx, 4))] ?? 12;
                    const isDelivered = order.status === 'DELIVERED';
                    return (
                      <div className="mt-14 space-y-2">
                        {/* Road Track + Moving Realistic Delivery Rider Above the Line */}
                        <div className="relative h-2 w-full rounded-full bg-white/10">
                          {/* Animated Gradient Progress Line */}
                          <motion.div
                            initial={false}
                            animate={{ width: `${progressPct}%` }}
                            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                            className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#7138F5] via-[#B197FC] to-[#F3BF4C] shadow-[0_0_10px_rgba(243,191,76,0.55)]"
                          >
                            {!isDelivered && (
                              <motion.span
                                aria-hidden="true"
                                animate={{ x: ['-100%', '200%'] }}
                                transition={{ repeat: Infinity, duration: 1.6, ease: 'linear' }}
                                className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-transparent via-white/50 to-transparent"
                              />
                            )}
                          </motion.div>

                          {/* Realistic 3D-Framed Delivery Rider — strictly ABOVE the line and clamped inside bar bounds */}
                          <motion.div
                            initial={false}
                            animate={{
                              left: `clamp(0px, calc(${progressPct}% - 26px), calc(100% - 52px))`,
                            }}
                            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                            className="pointer-events-none absolute bottom-full mb-1 z-10 flex items-end"
                          >
                            <motion.div
                              animate={{ y: isDelivered ? 0 : [0, -2, 0] }}
                              transition={{ repeat: isDelivered ? 0 : Infinity, duration: 0.48, ease: 'easeInOut' }}
                              className="rounded-2xl border border-[#F3BF4C]/75 bg-gradient-to-b from-[#332C3E] via-[#241F2C] to-[#17131D] p-1 shadow-[0_6px_14px_rgba(0,0,0,0.88),0_0_12px_rgba(243,191,76,0.32),inset_0_1px_1px_rgba(255,255,255,0.22)]"
                            >
                              <img
                                src="/delivery-rider.png"
                                alt="Delivery rider"
                                className="h-9 w-11 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]"
                              />
                            </motion.div>
                          </motion.div>
                        </div>

                        {/* Stage Labels */}
                        <div className="grid grid-cols-5 gap-1">
                          {STATUS_STEPS.map((st, idx) => {
                            const done = idx <= stepIdx;
                            return (
                              <div key={st.key} className="flex flex-col items-center text-center">
                                <span
                                  className={`text-[9px] leading-tight ${
                                    done ? 'font-semibold text-[#F4F1F8]' : 'text-[#8F879C]'
                                  }`}
                                >
                                  {st.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#B6B0BF]">
                    <span className="flex items-center gap-1">
                      {order.status === 'DELIVERED' ? (
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                      ) : order.status === 'PREPARING' ? (
                        <ChefHat className="h-3 w-3 text-[#F3BF4C]" />
                      ) : (
                        <Clock className="h-3 w-3 text-[#9B93A6]" />
                      )}
                      {order.status_history[order.status_history.length - 1]?.note || order.status}
                    </span>
                    <span className="font-mono text-[#F3BF4C]">{order.eta_minutes}m ETA</span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
