export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  diet: DietType;
  allergens: string[];
  budget: number;
}

export interface ToolTraceItem {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  ok: boolean;
  duration_ms: number;
}

export interface DishWithSafety {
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
  safe_for_user: boolean;
  blocked_reasons: string[];
  estimated_eta_minutes?: number;
}

export interface RestaurantWithEta {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  sanitized_description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  injection_detected?: boolean;
  matching_dishes?: DishWithSafety[];
}

export interface CartItemDetailed {
  id: number;
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  added_by?: string;
}

export interface CartView {
  user_id: string;
  restaurant: RestaurantWithEta | null;
  items: CartItemDetailed[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number | null;
  within_budget: boolean;
  user_budget: number;
  exceeds_2000: boolean;
}

export interface OrderRecord {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemDetailed[];
  total: number;
  delivery_address: string;
  eta_minutes: number;
  status: OrderStatus;
  status_history: { status: OrderStatus; timestamp: string; note: string }[];
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ToolTraceItem[];
  awaiting_confirmation?: boolean;
  awaiting_high_value_reconfirmation?: boolean;
  streaming?: boolean;
}

export interface SuggestionsData {
  time_of_day: string;
  weather_context: string;
  past_usual: {
    restaurant_id: string;
    restaurant_name: string;
    dishes: { dish_id: string; name: string; price: number }[];
  } | null;
  prompts: string[];
}

export interface GroupOrder {
  id: string;
  host_name: string;
  city: string;
  restaurant_id: string | null;
  restaurant_name?: string;
  title: string;
  status: 'OPEN' | 'ORDERED';
  items: { member_name: string; dish_id: string; dish_name: string; price: number; quantity: number }[];
  total: number;
}
