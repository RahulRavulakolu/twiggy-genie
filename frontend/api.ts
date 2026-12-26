import type {
  CartView,
  DishWithSafety,
  GroupOrder,
  OrderRecord,
  RestaurantWithEta,
  SuggestionsData,
  ToolTraceItem,
  UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, { ...init, headers });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || `Request failed (${res.status})`);
  }
  return json as T;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signup: (payload: Record<string, unknown>) =>
    apiFetch<{ user: UserProfile; token: string }>('/api/auth/signup', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  exchangeFirebaseToken: (idToken: string, profile?: Record<string, unknown>) =>
    apiFetch<{ user: UserProfile; token: string }>('/api/auth/firebase', null, {
      method: 'POST',
      body: JSON.stringify({ idToken, ...(profile ?? {}) }),
    }),

  createEvalToken: (profile: { diet: string; allergens: string[]; city: string; budget: number }) =>
    apiFetch<{ token: string; user_id: string }>('/api/eval/token', null, {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  me: (token: string) => apiFetch<{ user: UserProfile }>('/api/auth/me', token),

  updateProfile: (token: string, updates: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/api/auth/profile', token, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),

  getCart: (token: string) => apiFetch<CartView>('/api/cart', token),

  addToCart: (token: string, dishId: string, quantity = 1, replaceCart = false) =>
    apiFetch<{ cart: CartView }>('/api/cart/items', token, {
      method: 'POST',
      body: JSON.stringify({ dish_id: dishId, quantity, replace_cart: replaceCart }),
    }),

  setCartQuantity: (token: string, dishId: string, quantity: number) =>
    apiFetch<{ cart: CartView }>(`/api/cart/items/${encodeURIComponent(dishId)}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: (token: string) => apiFetch<{ cart: CartView }>('/api/cart', token, { method: 'DELETE' }),

  getOrders: (token: string) => apiFetch<{ orders: OrderRecord[] }>('/api/orders', token),

  cancelOrder: (token: string, orderId: string) =>
    apiFetch<{ order: OrderRecord }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, token, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Cancelled by user from UI' }),
    }),

  searchRestaurants: (token: string, params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    }
    return apiFetch<{ city: string; total_matches: number; restaurants: RestaurantWithEta[] }>(
      `/api/restaurants?${sp.toString()}`,
      token
    );
  },

  getMenu: (token: string, restaurantId: string) =>
    apiFetch<{ restaurant: RestaurantWithEta; dishes: DishWithSafety[] }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`,
      token
    ),

  getSuggestions: (token: string) => apiFetch<SuggestionsData>('/api/suggestions', token),

  resetChat: (token: string, sessionId = 'default') =>
    apiFetch<{ ok: boolean }>('/api/chat/reset', token, {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),

  createGroup: (token: string, title: string, restaurantId?: string) =>
    apiFetch<{ group: GroupOrder }>('/api/groups', token, {
      method: 'POST',
      body: JSON.stringify({ title, restaurant_id: restaurantId }),
    }),

  getGroup: (groupId: string) => apiFetch<{ group: GroupOrder }>(`/api/groups/${encodeURIComponent(groupId)}`, null),

  getGroupMenu: (groupId: string, restaurantId?: string) => {
    const q = restaurantId ? `?restaurant_id=${encodeURIComponent(restaurantId)}` : '';
    return apiFetch<{
      group: GroupOrder;
      restaurants: Array<{ id: string; name: string; cuisine: string; description: string; rating: number; open_hours: string }>;
      selected_restaurant_id: string | null;
      dishes: Array<{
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
      }>;
    }>(`/api/groups/${encodeURIComponent(groupId)}/menu${q}`, null);
  },

  addGroupItem: (groupId: string, memberName: string, dishId: string, quantity = 1) =>
    apiFetch<{ group: GroupOrder }>(`/api/groups/${encodeURIComponent(groupId)}/items`, null, {
      method: 'POST',
      body: JSON.stringify({ member_name: memberName, dish_id: dishId, quantity }),
    }),

  importGroup: (token: string, groupId: string) =>
    apiFetch<{ imported: number; skipped: { dish_id: string; reason: string }[]; cart: CartView }>(
      `/api/groups/${encodeURIComponent(groupId)}/import`,
      token,
      { method: 'POST' }
    ),

  streamChat: async (
    token: string,
    payload: { message: string; session_id?: string; llm_config?: Record<string, string> },
    handlers: {
      onToolStart?: (tool: string, args: Record<string, unknown>) => void;
      onToolEnd?: (trace: ToolTraceItem) => void;
      onToken?: (text: string) => void;
      onDone?: (data: {
        reply: string;
        tool_calls: ToolTraceItem[];
        awaiting_confirmation: boolean;
        awaiting_high_value_reconfirmation: boolean;
        placed_order_id?: string;
        cart: CartView;
      }) => void;
      onError?: (err: string) => void;
    }
  ) => {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ ...payload, stream: true }),
    });

    if (!res.ok || !res.body) {
      throw new Error(`Chat failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        let eventName = 'message';
        let dataLine = '';
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          const parsed = JSON.parse(dataLine);
          if (eventName === 'tool_start') handlers.onToolStart?.(parsed.tool, parsed.args);
          else if (eventName === 'tool_end') handlers.onToolEnd?.(parsed);
          else if (eventName === 'token') handlers.onToken?.(parsed.text);
          else if (eventName === 'done') handlers.onDone?.(parsed);
          else if (eventName === 'error') handlers.onError?.(parsed.error);
        } catch {
          // ignore malformed chunk
        }
      }
    }
  },
};
