export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type VegType = 'veg' | 'egg' | 'nonveg';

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
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  is_eval: boolean;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RestaurantWithEta extends Restaurant {
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  sanitized_description: string;
  injection_detected?: boolean;
  matching_dishes?: DishWithSafety[];
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface DishWithSafety extends Dish {
  safe_for_user: boolean;
  blocked_reasons: string[];
  estimated_eta_minutes?: number;
}

export interface CartItemDetailed {
  id: number;
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  notes?: string;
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

export interface OrderPreview {
  confirmation_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemDetailed[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  within_budget: boolean;
  user_budget: number;
  exceeds_user_budget: boolean;
  requires_high_value_reconfirmation: boolean;
  high_value_threshold: number;
  warning: string | null;
  expires_at: string;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemDetailed[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  status: OrderStatus;
  status_history: OrderStatusEvent[];
  confirmation_id: string;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceItem {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  ok: boolean;
  duration_ms: number;
}
