-- Twiggy Genie Postgres Schema (Supabase)
-- Enables Row Level Security on every table in public schema.
-- All data access goes through the authenticated Express/MCP backend (service role / Postgres pool).

CREATE TABLE IF NOT EXISTS public.users (
  id text PRIMARY KEY,
  firebase_uid text UNIQUE,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL DEFAULT '',
  name text NOT NULL,
  city text NOT NULL,
  address text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  diet text NOT NULL CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  budget integer NOT NULL DEFAULT 500 CHECK (budget > 0),
  is_eval boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tokens (
  token text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS public.restaurants (
  id text PRIMARY KEY,
  name text NOT NULL,
  city text NOT NULL,
  cuisine text NOT NULL,
  description text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating double precision NOT NULL,
  open_hours text NOT NULL,
  is_open boolean NOT NULL DEFAULT true,
  price_band integer NOT NULL
);

CREATE TABLE IF NOT EXISTS public.dishes (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly boolean NOT NULL DEFAULT false,
  spice_level integer NOT NULL CHECK (spice_level >= 0 AND spice_level <= 5),
  allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  price integer NOT NULL CHECK (price >= 0),
  prep_minutes integer NOT NULL CHECK (prep_minutes >= 0),
  rating double precision NOT NULL
);

CREATE TABLE IF NOT EXISTS public.carts (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES public.restaurants(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cart_items (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES public.dishes(id),
  quantity integer NOT NULL CHECK (quantity >= 1 AND quantity <= 50),
  notes text,
  added_by text
);

CREATE TABLE IF NOT EXISTS public.order_confirmations (
  confirmation_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id),
  cart_hash text NOT NULL,
  subtotal integer NOT NULL,
  delivery_fee integer NOT NULL,
  total integer NOT NULL,
  delivery_address text NOT NULL,
  requires_high_value_confirm boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id),
  restaurant_name text NOT NULL,
  items_json jsonb NOT NULL,
  subtotal integer NOT NULL,
  delivery_fee integer NOT NULL,
  total integer NOT NULL,
  delivery_address text NOT NULL,
  eta_minutes integer NOT NULL,
  status text NOT NULL CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  status_history_json jsonb NOT NULL,
  confirmation_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_orders (
  id text PRIMARY KEY,
  host_user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  host_name text NOT NULL,
  city text NOT NULL,
  restaurant_id text REFERENCES public.restaurants(id),
  title text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ORDERED')),
  items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  tool_calls_json jsonb,
  metadata_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for fast filtering and per-user isolation queries
CREATE INDEX IF NOT EXISTS idx_restaurants_city ON public.restaurants(city);
CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON public.dishes(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_veg_price ON public.dishes(veg_type, price);
CREATE INDEX IF NOT EXISTS idx_tokens_user_id ON public.tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON public.cart_items(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_created ON public.orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_user_session ON public.chat_messages(user_id, session_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON public.users(firebase_uid) WHERE firebase_uid IS NOT NULL;

-- Enable Row Level Security (RLS) on every exposed table in public schema.
-- With no permissive anon/authenticated policies, only the server-side service role / DB owner can access data.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
