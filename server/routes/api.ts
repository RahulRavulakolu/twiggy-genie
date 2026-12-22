import { Router, type Response } from 'express';
import {
  AuthError,
  type AuthenticatedRequest,
  createEvalUserAndToken,
  loginUser,
  requireAuth,
  signupUser,
  updateUserProfile,
} from '../services/authService.js';
import {
  CommerceError,
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  getPersonalizedSuggestions,
  listOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  setCartItemQuantity,
  trackOrder,
  viewCart,
} from '../services/commerceService.js';
import {
  addGroupOrderItem,
  createGroupOrder,
  getGroupOrder,
  importGroupToHostCart,
} from '../services/groupOrderService.js';
import {
  clearSessionState,
  getChatHistory,
  runGenieTurn,
} from '../agent/genieAgent.js';
import { orderEvents } from '../services/orderSimulator.js';

export const apiRouter = Router();

function handleError(res: Response, err: unknown): void {
  if (err instanceof AuthError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof CommerceError) {
    res.status(err.status).json({ error: err.message, code: err.code, ...(err.details ?? {}) });
    return;
  }
  console.error('[API Error]', err);
  res.status(500).json({ error: 'Internal server error' });
}

// Required Eval Contract: POST /api/eval/token
apiRouter.post('/eval/token', (req, res) => {
  try {
    const { diet, allergens, city, budget, name, address } = req.body ?? {};
    const { token, user } = createEvalUserAndToken({
      diet,
      allergens,
      city,
      budget,
      name,
      address,
    });
    res.status(201).json({
      token,
      user_id: user.id,
      profile: {
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        address: user.address,
        budget: user.budget,
      },
    });
  } catch (err) {
    handleError(res, err);
  }
});

// Auth endpoints
apiRouter.post('/auth/signup', (req, res) => {
  try {
    const result = signupUser(req.body ?? {});
    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/auth/login', (req, res) => {
  try {
    const result = loginUser(req.body ?? {});
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

apiRouter.patch('/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const updated = updateUserProfile(req.user!.id, req.body ?? {});
    res.json({ user: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// Commerce endpoints
apiRouter.get('/restaurants', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = searchRestaurants(req.user!, {
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      include_closed: q.include_closed === 'true',
      sort_by: (q.sort_by as 'rating' | 'eta' | 'price') || 'rating',
      limit: q.limit ? Number(q.limit) : 15,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/restaurants/:id/menu', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = getMenu(req.user!, String(req.params.id), {
      only_safe: q.only_safe === 'true',
      query: typeof q.query === 'string' ? q.query : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

// Cart endpoints
apiRouter.get('/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(viewCart(req.user!));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/cart/items', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const result = addToCart(req.user!, req.body ?? {});
    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.patch('/cart/items/:dishId', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const qty = Number(req.body?.quantity);
    const cart = setCartItemQuantity(req.user!, String(req.params.dishId), qty);
    res.json({ cart });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.delete('/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json({ cart: clearCart(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

// Order endpoints
apiRouter.post('/orders/preview', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const preview = previewOrder(req.user!, req.body ?? {});
    res.json(preview);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const order = placeOrder(req.user!, req.body ?? {});
    res.status(201).json({ order });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json({ orders: listOrders(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json({ order: trackOrder(req.user!, String(req.params.id)) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const order = cancelOrder(req.user!, String(req.params.id), req.body?.reason);
    res.json({ order });
  } catch (err) {
    handleError(res, err);
  }
});

// Suggestions (G2 memory + time/weather)
apiRouter.get('/suggestions', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const hour = req.query.hour !== undefined ? Number(req.query.hour) : undefined;
    res.json(getPersonalizedSuggestions(req.user!, hour));
  } catch (err) {
    handleError(res, err);
  }
});

// SSE Live Order Status Stream (G3)
apiRouter.get('/events', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (payload: unknown) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  send({ type: 'connected', user_id: userId, orders: listOrders(req.user!, 5) });

  const listener = (payload: unknown) => send(payload);
  orderEvents.on(`user:${userId}`, listener);

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(keepAlive);
    orderEvents.off(`user:${userId}`, listener);
  });
});

// Group Orders (Bonus)
apiRouter.post('/groups', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const group = createGroupOrder(req.user!, req.body ?? {});
    res.status(201).json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/groups/:id', (req, res) => {
  try {
    const group = getGroupOrder(String(req.params.id));
    if (!group) {
      res.status(404).json({ error: 'Group order not found' });
      return;
    }
    res.json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/groups/:id/items', (req, res) => {
  try {
    const group = addGroupOrderItem(String(req.params.id), req.body ?? {});
    res.status(201).json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/groups/:id/import', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const result = importGroupToHostCart(req.user!, String(req.params.id));
    res.json({ ...result, cart: viewCart(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

// Genie Agent Chat (SSE streaming + JSON)
apiRouter.get('/chat/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id : 'default';
  res.json({ messages: getChatHistory(req.user!.id, sessionId) });
});

apiRouter.post('/chat/reset', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = typeof req.body?.session_id === 'string' ? req.body.session_id : 'default';
  clearSessionState(`${req.user!.id}:${sessionId}`);
  clearCart(req.user!);
  res.json({ ok: true });
});

apiRouter.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'message is required' });
    return;
  }

  const sessionId = typeof req.body?.session_id === 'string' ? req.body.session_id : 'default';
  const stream = req.body?.stream !== false && req.headers.accept?.includes('text/event-stream');
  const localPort = req.socket.localPort || Number(process.env.PORT || 3000);
  const mcpUrl = `http://127.0.0.1:${localPort}/mcp`;
  const llmConfig = req.body?.llm_config;

  if (!stream) {
    try {
      const result = await runGenieTurn({
        user: req.user!,
        token: req.token!,
        mcpUrl,
        message,
        sessionId,
        llmConfig,
      });
      res.json({ ...result, cart: viewCart(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await runGenieTurn({
      user: req.user!,
      token: req.token!,
      mcpUrl,
      message,
      sessionId,
      llmConfig,
      callbacks: {
        onToolStart: (tool, args) => sendEvent('tool_start', { tool, args }),
        onToolEnd: (trace) => sendEvent('tool_end', trace),
        onToken: (chunk) => sendEvent('token', { text: chunk }),
      },
    });
    sendEvent('done', { ...result, cart: viewCart(req.user!) });
  } catch (err) {
    sendEvent('error', { error: err instanceof Error ? err.message : 'Agent error' });
  } finally {
    res.end();
  }
});
