import { EventEmitter } from 'node:events';
import {
  storeGetOrderById,
  storeListPendingOrderIds,
  storeUpdateOrderStatus,
} from '../../database/store.js';
import type { OrderRecord, OrderStatus } from '../types.js';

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

export async function scheduleOrderSimulation(orderId: string): Promise<void> {
  // Skip background timers on stateless Vercel serverless (elapsed-time sync handles progression there)
  if (process.env.VERCEL) return;

  stopOrderSimulation(orderId);
  const order = await storeGetOrderById(orderId);
  if (!order || order.status === 'DELIVERED' || order.status === 'CANCELLED') return;

  const currentIdx = ORDER_PROGRESSION.findIndex((s) => s.status === order.status);
  const remainingSteps = ORDER_PROGRESSION.slice(currentIdx + 1);
  if (remainingSteps.length === 0) return;

  let cumulativeDelay = 0;
  const timers: NodeJS.Timeout[] = [];

  for (const step of remainingSteps) {
    const stepDelay = simulatorStepMsOverride !== null ? simulatorStepMsOverride : step.delayMs;
    cumulativeDelay += stepDelay;
    const timer = setTimeout(() => {
      void advanceOrderStatus(orderId, step.status, step.note);
    }, cumulativeDelay);
    timer.unref();
    timers.push(timer);
  }

  activeTimers.set(orderId, timers);
}

export async function advanceOrderStatus(orderId: string, nextStatus: OrderStatus, note: string): Promise<OrderRecord | null> {
  const order = await storeGetOrderById(orderId);
  if (!order) return null;
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
    stopOrderSimulation(orderId);
    return null;
  }

  const now = new Date().toISOString();
  const history = [...order.status_history, { status: nextStatus, timestamp: now, note }];
  await storeUpdateOrderStatus(orderId, nextStatus, history, now);

  if (nextStatus === 'DELIVERED' || nextStatus === 'CANCELLED') {
    stopOrderSimulation(orderId);
  }

  const updated: OrderRecord = {
    ...order,
    status: nextStatus,
    status_history: history,
    updated_at: now,
  };
  emitOrderUpdate(updated);
  return updated;
}

/**
 * Syncs order status based on elapsed time since `created_at` so serverless
 * deployments (like Vercel) still progress through all lifecycle stages cleanly.
 */
export async function syncOrderElapsedStatus(order: OrderRecord): Promise<OrderRecord> {
  if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return order;
  const createdMs = new Date(order.created_at).getTime();
  const elapsedMs = Date.now() - createdMs;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return order;

  const currentIdx = ORDER_PROGRESSION.findIndex((s) => s.status === order.status);
  let cumulative = 0;
  let targetIdx = -1;
  for (let i = 0; i < ORDER_PROGRESSION.length; i++) {
    const stepDelay = simulatorStepMsOverride !== null ? simulatorStepMsOverride : ORDER_PROGRESSION[i].delayMs;
    cumulative += stepDelay;
    if (elapsedMs >= cumulative) targetIdx = i;
  }

  if (targetIdx <= currentIdx) return order;

  const history = [...order.status_history];
  let lastTs = createdMs;
  for (let i = currentIdx + 1; i <= targetIdx; i++) {
    const stepDelay = simulatorStepMsOverride !== null ? simulatorStepMsOverride : ORDER_PROGRESSION[i].delayMs;
    lastTs = Math.min(Date.now(), lastTs + stepDelay);
    history.push({
      status: ORDER_PROGRESSION[i].status,
      timestamp: new Date(lastTs).toISOString(),
      note: ORDER_PROGRESSION[i].note,
    });
  }

  const nextStatus = ORDER_PROGRESSION[targetIdx].status;
  const nowIso = new Date().toISOString();
  await storeUpdateOrderStatus(order.id, nextStatus, history, nowIso);
  return { ...order, status: nextStatus, status_history: history, updated_at: nowIso };
}

export async function resumePendingSimulations(): Promise<void> {
  if (process.env.VERCEL) return;
  const ids = await storeListPendingOrderIds();
  for (const id of ids) {
    await scheduleOrderSimulation(id);
  }
}
