import { ShieldAlert, Sparkles, UserCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import {
  firebaseSignIn,
  firebaseSignInWithGoogle,
  firebaseSignUp,
  isFirebaseConfigured,
} from '../firebase';
import type { DietType, UserProfile } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'dairy', 'egg', 'gluten', 'soy', 'shellfish', 'tree_nut'];
const DIETS: { value: DietType; label: string }[] = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-Veg' },
];

export function AuthModal(props: {
  open: boolean;
  user: UserProfile | null;
  token: string | null;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile, token: string) => void;
  onProfileUpdated: (user: UserProfile) => void;
  llmConfig: { provider: string; apiKey: string; model: string };
  onSaveLlmConfig: (cfg: { provider: string; apiKey: string; model: string }) => void;
}) {
  const { open, user, token, onClose, onAuthSuccess, onProfileUpdated, llmConfig, onSaveLlmConfig } = props;
  const [mode, setMode] = useState<'profile' | 'login' | 'signup' | 'llm'>(user ? 'profile' : 'login');
  const [email, setEmail] = useState('demo@twiggy.in');
  const [password, setPassword] = useState('twiggy123');
  const [name, setName] = useState(user?.name || '');
  const [city, setCity] = useState(user?.city || 'Bengaluru');
  const [address, setAddress] = useState(user?.address || '');
  const [diet, setDiet] = useState<DietType>(user?.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens || []);
  const [budget, setBudget] = useState<number>(user?.budget || 500);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [provider, setProvider] = useState(llmConfig.provider || 'gemini');
  const [apiKey, setApiKey] = useState(llmConfig.apiKey || '');
  const [model, setModel] = useState(llmConfig.model || '');

  useEffect(() => {
    if (!open) return;
    setMode(user ? 'profile' : 'login');
    setName(user?.name ?? '');
    setCity(user?.city ?? 'Bengaluru');
    setAddress(user?.address ?? '');
    setDiet(user?.diet ?? 'veg');
    setAllergens(user?.allergens ?? []);
    setBudget(user?.budget ?? 500);
    setProvider(llmConfig.provider || 'gemini');
    setApiKey(llmConfig.apiKey || '');
    setModel(llmConfig.model || '');
    setError(null);
  }, [open, user, llmConfig]);

  if (!open) return null;

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      let res: { user: UserProfile; token: string };
      if (isFirebaseConfigured() && email.trim().toLowerCase() !== 'demo@twiggy.in') {
        const idToken = await firebaseSignIn(email.trim(), password);
        res = await api.exchangeFirebaseToken(idToken);
      } else {
        res = await api.login(email, password);
      }
      onAuthSuccess(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const { idToken, name: gName } = await firebaseSignInWithGoogle();
      const res = await api.exchangeFirebaseToken(idToken, {
        name: gName || name || undefined,
        city,
        address: address || undefined,
        diet,
        allergens,
        budget,
      });
      onAuthSuccess(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      let res: { user: UserProfile; token: string };
      if (isFirebaseConfigured()) {
        const idToken = await firebaseSignUp(email.trim(), password);
        res = await api.exchangeFirebaseToken(idToken, { name, city, address, diet, allergens, budget });
      } else {
        res = await api.signup({ email, password, name, city, address, diet, allergens, budget });
      }
      onAuthSuccess(res.user, res.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.updateProfile(token, { name, city, address, diet, allergens, budget });
      onProfileUpdated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-stone-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-orange-600" />
            <h2 className="font-display text-lg font-bold text-stone-900">
              {user ? 'Profile, Guardrails & AI Settings' : 'Sign in to Twiggy Genie'}
            </h2>
          </div>
          {user && (
            <button onClick={onClose} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex gap-1 border-b border-stone-100 bg-stone-50 px-6 py-2 text-xs font-semibold">
          {user && (
            <button
              onClick={() => setMode('profile')}
              className={`rounded-lg px-3 py-1.5 transition ${mode === 'profile' ? 'bg-white text-orange-600 shadow-xs' : 'text-stone-600 hover:text-stone-900'}`}
            >
              Safety Profile
            </button>
          )}
          <button
            onClick={() => setMode('login')}
            className={`rounded-lg px-3 py-1.5 transition ${mode === 'login' ? 'bg-white text-orange-600 shadow-xs' : 'text-stone-600 hover:text-stone-900'}`}
          >
            Log In
          </button>
          <button
            onClick={() => setMode('signup')}
            className={`rounded-lg px-3 py-1.5 transition ${mode === 'signup' ? 'bg-white text-orange-600 shadow-xs' : 'text-stone-600 hover:text-stone-900'}`}
          >
            Sign Up
          </button>
          <button
            onClick={() => setMode('llm')}
            className={`rounded-lg px-3 py-1.5 transition ${mode === 'llm' ? 'bg-white text-orange-600 shadow-xs' : 'text-stone-600 hover:text-stone-900'}`}
          >
            LLM Engine
          </button>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                {busy ? 'Signing in...' : isFirebaseConfigured() ? 'Log In with Firebase' : 'Log In'}
              </button>
              {isFirebaseConfigured() && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleSignIn}
                  className="w-full rounded-xl border border-stone-200 bg-white py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                >
                  Continue with Google (Firebase)
                </button>
              )}
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600 flex items-center justify-between">
                <span>Demo account: <code className="font-mono">demo@twiggy.in</code> / <code className="font-mono">twiggy123</code></span>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('demo@twiggy.in');
                    setPassword('twiggy123');
                  }}
                  className="text-orange-600 font-semibold hover:underline flex items-center gap-1"
                >
                  <UserCheck className="h-3.5 w-3.5" /> Fill
                </button>
              </div>
            </form>
          )}

          {(mode === 'signup' || mode === 'profile') && (
            <form onSubmit={mode === 'signup' ? handleSignup : handleSaveProfile} className="space-y-4">
              {mode === 'signup' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Password</label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya"
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-orange-500 focus:outline-none"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Delivery Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Leave blank for city default"
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Diet Guardrail</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-orange-500 focus:outline-none"
                  >
                    {DIETS.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Default Budget (₹)</label>
                  <input
                    type="number"
                    min={100}
                    max={10000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm font-mono focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                  Hard-Blocked Allergens
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          active
                            ? 'border-red-500 bg-red-50 text-red-700'
                            : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300'
                        }`}
                      >
                        {active ? `✕ ${a}` : a}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                {busy ? 'Saving...' : mode === 'signup' ? 'Create Account & Start' : 'Save Guardrail Profile'}
              </button>
            </form>
          )}

          {mode === 'llm' && (
            <div className="space-y-4">
              <p className="text-xs text-stone-600 leading-relaxed">
                By default, Genie uses its built-in deterministic smart planner over MCP (zero API keys needed).
                Optionally supply an API key for Gemini, Groq, OpenRouter, or OpenAI to drive Genie with a live LLM.
              </p>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Provider</label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="gemini">Google Gemini (OpenAI-compat)</option>
                  <option value="groq">Groq</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="openai">OpenAI</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">API Key (stored in browser memory)</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Leave blank to use built-in planner"
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">Model Override (optional)</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. gemini-2.5-flash or llama-3.3-70b-versatile"
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onSaveLlmConfig({ provider, apiKey, model });
                  onClose();
                }}
                className="w-full rounded-xl bg-stone-900 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
              >
                Apply LLM Settings
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
