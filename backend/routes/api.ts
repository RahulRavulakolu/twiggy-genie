import express, { Router, type Response } from 'express';
import { verifyFirebaseIdToken } from '../auth/firebase.js';
import {
  clearSessionState,
  getChatHistory,
  runGenieTurn,
} from '../agent/genieAgent.js';
import {
  AuthError,
  type AuthenticatedRequest,
  createEvalUserAndToken,
  getOrCreateFirebaseUser,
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
  getGroupMenuOptions,
  getGroupOrder,
  importGroupToHostCart,
} from '../services/groupOrderService.js';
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
apiRouter.post('/eval/token', async (req, res) => {
  try {
    const { diet, allergens, city, budget, name, address } = req.body ?? {};
    const { token, user } = await createEvalUserAndToken({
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
apiRouter.post('/auth/signup', async (req, res) => {
  try {
    const result = await signupUser(req.body ?? {});
    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const result = await loginUser(req.body ?? {});
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

// Firebase Auth token exchange -> returns Twiggy profile + session token usable on /api and /mcp
apiRouter.post('/auth/firebase', async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'idToken is required' });
      return;
    }
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Invalid Firebase ID token (check FIREBASE_PROJECT_ID configuration).' });
      return;
    }
    const result = await getOrCreateFirebaseUser({
      uid: verified.uid,
      email: verified.email,
      name: req.body?.name || verified.name,
      city: req.body?.city,
      address: req.body?.address,
      diet: req.body?.diet,
      allergens: req.body?.allergens,
      budget: req.body?.budget,
    });
    res.json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

apiRouter.patch('/auth/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const updated = await updateUserProfile(req.user!.id, req.body ?? {});
    res.json({ user: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// Commerce endpoints
apiRouter.get('/restaurants', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = await searchRestaurants(req.user!, {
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

apiRouter.get('/restaurants/:id/menu', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = await getMenu(req.user!, String(req.params.id), {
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
apiRouter.get('/cart', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.json(await viewCart(req.user!));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/cart/items', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await addToCart(req.user!, req.body ?? {});
    res.status(201).json(result);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.patch('/cart/items/:dishId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const qty = Number(req.body?.quantity);
    const cart = await setCartItemQuantity(req.user!, String(req.params.dishId), qty);
    res.json({ cart });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.delete('/cart', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.json({ cart: await clearCart(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

// Order endpoints
apiRouter.post('/orders/preview', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const preview = await previewOrder(req.user!, req.body ?? {});
    res.json(preview);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const order = await placeOrder(req.user!, req.body ?? {});
    res.status(201).json({ order });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.json({ orders: await listOrders(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/orders/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.json({ order: await trackOrder(req.user!, String(req.params.id)) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/orders/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const order = await cancelOrder(req.user!, String(req.params.id), req.body?.reason);
    res.json({ order });
  } catch (err) {
    handleError(res, err);
  }
});

// Suggestions (G2 memory + time/weather)
apiRouter.get('/suggestions', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const hour = req.query.hour !== undefined ? Number(req.query.hour) : undefined;
    res.json(await getPersonalizedSuggestions(req.user!, hour));
  } catch (err) {
    handleError(res, err);
  }
});

// SSE Live Order Status Stream (G3)
apiRouter.get('/events', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (payload: unknown) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  send({ type: 'connected', user_id: userId, orders: await listOrders(req.user!, 5) });

  const listener = (payload: unknown) => send(payload);
  orderEvents.on(`user:${userId}`, listener);

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  res.on('close', () => {
    clearInterval(keepAlive);
    orderEvents.off(`user:${userId}`, listener);
  });
});

// Group Orders (Bonus)
apiRouter.post('/groups', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const group = await createGroupOrder(req.user!, req.body ?? {});
    res.status(201).json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/groups/:id', async (req, res) => {
  try {
    const group = await getGroupOrder(String(req.params.id));
    if (!group) {
      res.status(404).json({ error: 'Group order not found' });
      return;
    }
    res.json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/groups/:id/menu', async (req, res) => {
  try {
    const restId = typeof req.query.restaurant_id === 'string' ? req.query.restaurant_id : undefined;
    res.json(await getGroupMenuOptions(String(req.params.id), restId));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/groups/:id/items', async (req, res) => {
  try {
    const group = await addGroupOrderItem(String(req.params.id), req.body ?? {});
    res.status(201).json({ group });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/groups/:id/import', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await importGroupToHostCart(req.user!, String(req.params.id));
    res.json({ ...result, cart: await viewCart(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

// Genie Agent Chat (SSE streaming + JSON)
apiRouter.get('/chat/history', requireAuth, async (req: AuthenticatedRequest, res) => {
  const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id : 'default';
  res.json({ messages: await getChatHistory(req.user!.id, sessionId) });
});

apiRouter.post('/chat/reset', requireAuth, async (req: AuthenticatedRequest, res) => {
  const sessionId = typeof req.body?.session_id === 'string' ? req.body.session_id : 'default';
  clearSessionState(`${req.user!.id}:${sessionId}`);
  await clearCart(req.user!);
  res.json({ ok: true });
});

// Voice audio transcription fallback (Groq / OpenAI Whisper)
apiRouter.post(
  '/voice/transcribe',
  requireAuth,
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }),
  async (req: AuthenticatedRequest, res) => {
    const apiKey = (req.headers['x-llm-key'] as string) || process.env.LLM_API_KEY || '';
    const provider = ((req.headers['x-llm-provider'] as string) || process.env.LLM_PROVIDER || 'groq').toLowerCase();
    if (!apiKey || (provider !== 'groq' && provider !== 'openai')) {
      res.status(400).json({ error: 'Whisper fallback requires Groq or OpenAI LLM_API_KEY.' });
      return;
    }

    const audioBuf = req.body as Buffer;
    if (!audioBuf || audioBuf.length < 500) {
      res.status(400).json({ error: 'Recorded audio was empty.' });
      return;
    }

    const contentType = req.headers['content-type'] || 'audio/webm';
    const ext = contentType.includes('mp4') ? 'mp4' : contentType.includes('ogg') ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audioBuf)], { type: contentType }), `voice.${ext}`);
    form.append('model', provider === 'groq' ? 'whisper-large-v3-turbo' : 'whisper-1');
    const requestedLang = typeof req.headers['x-voice-lang'] === 'string' ? req.headers['x-voice-lang'] : '';
    if (requestedLang === 'en' || requestedLang === 'hi') {
      form.append('language', requestedLang);
    }
    form.append(
      'prompt',
      'Twiggy Genie food ordering in English, Hindi, and Hinglish: Hello, Namaste, नमस्ते, biryani, masala dosa, paneer, बिरयानी, पनीर, डोसा, तीखा, कम तीखा, दो प्लेट, हाँ, नहीं'
    );

    const url =
      provider === 'groq'
        ? 'https://api.groq.com/openai/v1/audio/transcriptions'
        : 'https://api.openai.com/v1/audio/transcriptions';

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      const json = (await resp.json()) as { text?: string; error?: { message?: string } };
      if (!resp.ok) {
        res.status(resp.status).json({ error: json.error?.message || 'Transcription failed' });
        return;
      }
      res.json({ text: (json.text || '').trim() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription error' });
    }
  }
);

apiRouter.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'message is required' });
    return;
  }

  const sessionId = typeof req.body?.session_id === 'string' ? req.body.session_id : 'default';
  const stream = req.body?.stream !== false && req.headers.accept?.includes('text/event-stream');
  const localPort = req.socket.localPort || Number(process.env.PORT || 3000);
  const hostHeader = req.get('host');
  const protocol = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const mcpUrl = process.env.VERCEL && hostHeader ? `${protocol}://${hostHeader}/mcp` : `http://127.0.0.1:${localPort}/mcp`;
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
      res.json({ ...result, cart: await viewCart(req.user!) });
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
    sendEvent('done', { ...result, cart: await viewCart(req.user!) });
  } catch (err) {
    sendEvent('error', { error: err instanceof Error ? err.message : 'Agent error' });
  } finally {
    res.end();
  }
});
