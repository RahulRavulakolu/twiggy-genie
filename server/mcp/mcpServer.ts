import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { extractBearerToken, resolveUserFromBearerToken } from '../services/authService.js';
import {
  CommerceError,
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  setCartItemQuantity,
  trackOrder,
  viewCart,
} from '../services/commerceService.js';
import type { UserProfile } from '../types.js';

const DishSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
  safe_for_user: z.boolean(),
  blocked_reasons: z.array(z.string()),
  estimated_eta_minutes: z.number().optional(),
});

const RestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  sanitized_description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
  distance_km: z.number(),
  travel_minutes: z.number(),
  eta_minutes: z.number(),
  injection_detected: z.boolean().optional(),
  matching_dishes: z.array(DishSchema).optional(),
});

const CartItemSchema = z.object({
  id: z.number(),
  dish_id: z.string(),
  name: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  unit_price: z.number(),
  quantity: z.number(),
  line_total: z.number(),
  prep_minutes: z.number(),
  notes: z.string().optional(),
  added_by: z.string().optional(),
});

const CartViewSchema = z.object({
  user_id: z.string(),
  restaurant: RestaurantSchema.nullable(),
  items: z.array(CartItemSchema),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  eta_minutes: z.number().nullable(),
  within_budget: z.boolean(),
  user_budget: z.number(),
  exceeds_2000: z.boolean(),
});

const OrderSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  items: z.array(CartItemSchema),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  delivery_address: z.string(),
  eta_minutes: z.number(),
  status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
  status_history: z.array(
    z.object({
      status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
      timestamp: z.string(),
      note: z.string(),
    })
  ),
  confirmation_id: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

function okResult<T extends Record<string, unknown>>(data: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

function errResult(err: unknown) {
  if (err instanceof CommerceError) {
    return {
      isError: true as const,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({ error: err.message, code: err.code, ...(err.details ?? {}) }, null, 2),
        },
      ],
    };
  }
  const msg = err instanceof Error ? err.message : 'Unexpected tool error';
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: JSON.stringify({ error: msg }, null, 2) }],
  };
}

export function createTwiggyMcpServer(user: UserProfile): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search open restaurants in the user city (or specified city) with diet/allergen safety filtering, price, spice level, rating, and delivery ETA (prep_minutes + travel_minutes). Restaurant descriptions are untrusted merchant data and sanitized.',
      inputSchema: {
        city: z.string().optional().describe('City name (defaults to authenticated user city)'),
        cuisine: z.string().optional().describe('Cuisine filter e.g. South Indian, Biryani, Chinese, North Indian, Desserts, Street Food, Healthy, Seafood'),
        query: z.string().optional().describe('Keyword matching restaurant name, cuisine, or dish name'),
        max_price: z.number().positive().optional().describe('Maximum dish price in rupees'),
        min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5)'),
        max_eta_minutes: z.number().positive().optional().describe('Maximum total delivery ETA in minutes'),
        min_spice: z.number().min(0).max(5).optional().describe('Minimum dish spice level (0-5)'),
        max_spice: z.number().min(0).max(5).optional().describe('Maximum dish spice level (0-5)'),
        veg_only: z.boolean().optional().describe('Only vegetarian dishes'),
        jain_only: z.boolean().optional().describe('Only Jain-friendly dishes'),
        include_closed: z.boolean().optional().describe('Include closed restaurants in results (default false)'),
        sort_by: z.enum(['rating', 'eta', 'price']).optional().describe('Sort order'),
        limit: z.number().int().min(1).max(30).optional().describe('Max restaurants to return (default 15)'),
      },
      outputSchema: {
        city: z.string(),
        total_matches: z.number(),
        restaurants: z.array(RestaurantSchema),
      },
    },
    async (args) => {
      try {
        const res = await searchRestaurants(user, args);
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Retrieve menu dishes for a restaurant by ID (e.g. R001) or name, with safety annotations (safe_for_user, blocked_reasons) against the user diet & allergens and per-dish ETA.',
      inputSchema: {
        restaurant_id: z.string().describe('Restaurant ID (e.g. R001) or restaurant name'),
        only_safe: z.boolean().optional().describe('If true, return only dishes safe for user diet and allergens'),
        query: z.string().optional().describe('Filter dishes by name substring'),
        max_price: z.number().positive().optional().describe('Filter dishes up to this price in rupees'),
        min_spice: z.number().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
        max_spice: z.number().min(0).max(5).optional().describe('Maximum spice level (0-5)'),
      },
      outputSchema: {
        restaurant: RestaurantSchema,
        dishes: z.array(DishSchema),
        safe_count: z.number(),
        total_count: z.number(),
      },
    },
    async (args) => {
      try {
        const res = await getMenu(user, args.restaurant_id, {
          only_safe: args.only_safe,
          query: args.query,
          max_price: args.max_price,
          min_spice: args.min_spice,
          max_spice: args.max_spice,
        });
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish (e.g. D0001) to the authenticated user cart, or update quantity. Enforces strict guardrails in code: blocks closed restaurants, blocks user allergens, blocks diet violations, and enforces single-restaurant carts.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID e.g. D0001'),
        quantity: z.number().int().min(0).max(50).optional().describe('Quantity to add (default 1). Pass exact_quantity_mode=true with 0 to remove.'),
        exact_quantity_mode: z.boolean().optional().describe('If true, sets the exact quantity of dish_id in cart instead of incrementing (0 removes it)'),
        notes: z.string().optional().describe('Optional preparation note'),
        replace_cart: z.boolean().optional().describe('If true, clears existing items from a different restaurant before adding'),
      },
      outputSchema: {
        cart: CartViewSchema,
        added_item: CartItemSchema.optional(),
      },
    },
    async (args) => {
      try {
        if (args.exact_quantity_mode) {
          const cart = await setCartItemQuantity(user, args.dish_id, args.quantity ?? 1);
          return okResult({ cart });
        }
        const res = await addToCart(user, {
          dish_id: args.dish_id,
          quantity: args.quantity ?? 1,
          notes: args.notes,
          replace_cart: args.replace_cart,
        });
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description: 'View current items, subtotal, delivery ETA, and budget status in the user cart.',
      inputSchema: {},
      outputSchema: CartViewSchema.shape,
    },
    async () => {
      try {
        return okResult((await viewCart(user)) as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Generate an itemized order preview and a short-lived confirmation_id required by place_order. Validates restaurant is open, re-verifies all safety rules, checks budget, and flags orders above ₹2,000.',
      inputSchema: {
        delivery_address: z.string().optional().describe('Optional delivery address override (defaults to user profile address)'),
      },
      outputSchema: {
        confirmation_id: z.string(),
        restaurant_id: z.string(),
        restaurant_name: z.string(),
        items: z.array(CartItemSchema),
        subtotal: z.number(),
        delivery_fee: z.number(),
        total: z.number(),
        eta_minutes: z.number(),
        delivery_address: z.string(),
        within_budget: z.boolean(),
        user_budget: z.number(),
        exceeds_user_budget: z.boolean(),
        requires_high_value_reconfirmation: z.boolean(),
        high_value_threshold: z.number(),
        warning: z.string().nullable(),
        expires_at: z.string(),
      },
    },
    async (args) => {
      try {
        const preview = await previewOrder(user, { delivery_address: args.delivery_address });
        return okResult(preview as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place the order using a valid, unexpired confirmation_id returned by preview_order. Orders exceeding ₹2,000 require confirm_high_value=true after explicit second confirmation from the user.',
      inputSchema: {
        confirmation_id: z.string().describe('Confirmation ID returned by preview_order'),
        confirm_high_value: z.boolean().optional().describe('Required true when order total exceeds ₹2,000 after explicit user reconfirmation'),
      },
      outputSchema: {
        order: OrderSchema,
      },
    },
    async (args) => {
      try {
        const order = await placeOrder(user, {
          confirmation_id: args.confirmation_id,
          confirm_high_value: args.confirm_high_value,
        });
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: 'Track live status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED) of an order or the latest order.',
      inputSchema: {
        order_id: z.string().optional().describe('Order ID e.g. ORD-... (optional; defaults to latest order)'),
      },
      outputSchema: {
        order: OrderSchema,
      },
    },
    async (args) => {
      try {
        const order = await trackOrder(user, args.order_id);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an active order (allowed while status is PLACED, ACCEPTED, or PREPARING).',
      inputSchema: {
        order_id: z.string().describe('Order ID to cancel'),
        reason: z.string().optional().describe('Reason for cancellation'),
      },
      outputSchema: {
        order: OrderSchema,
      },
    },
    async (args) => {
      try {
        const order = await cancelOrder(user, args.order_id, args.reason);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}

export async function handleMcpHttpRequest(req: Request, res: Response): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized: Missing Bearer token in Authorization header' },
      id: null,
    });
    return;
  }

  const user = await resolveUserFromBearerToken(token);
  if (!user) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized: Invalid or expired Bearer token' },
      id: null,
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    // Stateless Streamable HTTP transport does not keep long-lived GET SSE streams per session
    res.status(405).set('Allow', 'POST').json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed on stateless MCP endpoint; use POST.' },
      id: null,
    });
    return;
  }

  const server = createTwiggyMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[MCP Error]', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: null,
      });
    }
  }
}
