import { EventEmitter } from 'node:events';
import { getDb } from '../db/database.js';
import type { OrderRecord, OrderStatus, OrderStatusEvent } from '../types.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

const ORDER_PROGRESSION: { status: OrderStatus; delayMs: number; note: string }[] = [
  { status: 'ACCEPTED', delayMs: 4000, note: 'Restaurant accepted your order' },
  { status: 'PREPARING', delayMs: 6000, note: 'Chef is preparing your dishes fresh' },
  { status: 'OUT_FOR_DELIVERY', delayMs: 8000, note: 'Delivery partner picked up your order' },
  { status: 'DELIVERED', delayMs: 9000, note: 'Order delivered! Enjoy your meal' },
];

const activeTimers = new Map<string, NodeJS.Timeout[]>();

let simulatorStepMsOverride: number | null = null;

export function setSimulatorDelayOverride(ms: number | null): void {
  simulatorStepMsOverride = ms;
}

export function emitOrderUpdate(order: OrderRecord): void {
  orderEvents.emit(`user:${order.user_id}`, {
    type: 'order_status',
    order,
  });
}

export function stopOrderSimulation(orderId: string): void {
  const timers = activeTimers.get(orderId);
  if (timers) {
    for (const t of timers) clearTimeout(t);
    activeTimers.delete(orderId);
  }
}

export function stopAllSimulations(): void {
  for (const orderId of activeTimers.keys()) {
    stopOrderSimulation(orderId);
  }
}

export function scheduleOrderSimulation(orderId: string): void {
  stopOrderSimulation(orderId);
  const db = getDb();
  const row = db.prepare('SELECT status FROM orders WHERE id = ?').get(orderId) as
    | { status: OrderStatus }
    | undefined;
  if (!row || row.status === 'DELIVERED' || row.status === 'CANCELLED') return;

  const currentIdx = ORDER_PROGRESSION.findIndex((s) => s.status === row.status);
  const remainingSteps = ORDER_PROGRESSION.slice(currentIdx + 1);
  if (remainingSteps.length === 0) return;

  let cumulativeDelay = 0;
  const timers: NodeJS.Timeout[] = [];

  for (const step of remainingSteps) {
    const stepDelay = simulatorStepMsOverride !== null ? simulatorStepMsOverride : step.delayMs;
    cumulativeDelay += stepDelay;
    const timer = setTimeout(() => {
      advanceOrderStatus(orderId, step.status, step.note);
    }, cumulativeDelay);
    timer.unref();
    timers.push(timer);
  }

  activeTimers.set(orderId, timers);
}

export function advanceOrderStatus(orderId: string, nextStatus: OrderStatus, note: string): OrderRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        restaurant_name: string;
        items_json: string;
        subtotal: number;
        delivery_fee: number;
        total: number;
        delivery_address: string;
        eta_minutes: number;
        status: OrderStatus;
        status_history_json: string;
        confirmation_id: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) return null;
  if (row.status === 'CANCELLED' || row.status === 'DELIVERED') {
    stopOrderSimulation(orderId);
    return null;
  }

  const now = new Date().toISOString();
  const history: OrderStatusEvent[] = JSON.parse(row.status_history_json || '[]');
  history.push({ status: nextStatus, timestamp: now, note });

  db.prepare(`
    UPDATE orders
    SET status = ?, status_history_json = ?, updated_at = ?
    WHERE id = ?
  `).run(nextStatus, JSON.stringify(history), now, orderId);

  if (nextStatus === 'DELIVERED' || nextStatus === 'CANCELLED') {
    stopOrderSimulation(orderId);
  }

  const updated: OrderRecord = {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    items: JSON.parse(row.items_json),
    subtotal: row.subtotal,
    delivery_fee: row.delivery_fee,
    total: row.total,
    delivery_address: row.delivery_address,
    eta_minutes: row.eta_minutes,
    status: nextStatus,
    status_history: history,
    confirmation_id: row.confirmation_id,
    created_at: row.created_at,
    updated_at: now,
  };

  emitOrderUpdate(updated);
  return updated;
}

export function resumePendingSimulations(): void {
  const db = getDb();
  const rows = db
    .prepare("SELECT id FROM orders WHERE status NOT IN ('DELIVERED', 'CANCELLED')")
    .all() as { id: string }[];
  for (const r of rows) {
    scheduleOrderSimulation(r.id);
  }
}
