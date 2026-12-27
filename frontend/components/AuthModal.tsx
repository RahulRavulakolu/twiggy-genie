import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
  Sparkles,
  User,
  UserCheck,
  X,
} from 'lucide-react';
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
const DIETS: { value: DietType; label: string; desc: string }[] = [
  { value: 'veg', label: 'Vegetarian', desc: 'Plant & dairy dishes only' },
  { value: 'jain', label: 'Jain', desc: 'Strict Jain-friendly filter' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg + egg dishes allowed' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'All proteins allowed' },
];

export function AuthModal(props: {
  open: boolean;
  user: UserProfile | null;
  token: string | null;
  avatarGender: 'male' | 'female';
  onChangeAvatarGender: (g: 'male' | 'female') => void;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile, token: string) => void;
  onProfileUpdated: (user: UserProfile) => void;
  llmConfig: { provider: string; apiKey: string; model: string };
  onSaveLlmConfig: (cfg: { provider: string; apiKey: string; model: string }) => void;
}) {
  const {
    open,
    user,
    token,
    avatarGender,
    onChangeAvatarGender,
    onClose,
    onAuthSuccess,
    onProfileUpdated,
    llmConfig,
    onSaveLlmConfig,
  } = props;
  const [mode, setMode] = useState<'profile' | 'login' | 'signup' | 'llm'>(user ? 'profile' : 'login');
  const [signupStep, setSignupStep] = useState<1 | 2 | 3>(1);
  const [showPassword, setShowPassword] = useState(false);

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
    setSignupStep(1);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/35 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="neu-surface w-full max-w-lg rounded-3xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="neu-button flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-white p-0.5">
              <img src="/genie-logo.png" alt="Twiggy Genie" className="h-full w-full rounded-full object-contain" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#F4F1F8]">
                {user ? 'Safety Guardrails & Identity' : 'Sign in to Twiggy Genie'}
              </h2>
              <p className="text-[11px] text-[#A8A0B5]">Neumorphic profile &amp; Firebase Auth</p>
            </div>
          </div>
          {user && (
            <button onClick={onClose} className="neu-button rounded-xl p-1.5 text-[#B6B0BF] hover:text-[#F4F1F8]">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="neu-inset mx-6 mt-3 flex gap-1 rounded-2xl p-1 text-xs font-semibold">
          {user && (
            <button
              onClick={() => setMode('profile')}
              className={`flex-1 rounded-xl px-3 py-1.5 transition ${mode === 'profile'
                ? 'bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] text-white shadow-xs'
                : 'text-[#B6B0BF] hover:text-[#F4F1F8]'
                }`}
            >
              Safety Profile
            </button>
          )}
          {!user && (
            <>
              <button
                onClick={() => setMode('login')}
                className={`flex-1 rounded-xl px-3 py-1.5 transition ${mode === 'login'
                  ? 'bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] text-white shadow-xs'
                  : 'text-[#B6B0BF] hover:text-[#F4F1F8]'
                  }`}
              >
                Log In
              </button>
              <button
                onClick={() => {
                  setMode('signup');
                  setSignupStep(1);
                }}
                className={`flex-1 rounded-xl px-3 py-1.5 transition ${mode === 'signup'
                  ? 'bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] text-white shadow-xs'
                  : 'text-[#B6B0BF] hover:text-[#F4F1F8]'
                  }`}
              >
                Sign Up
              </button>
            </>
          )}
          <button
            onClick={() => setMode('llm')}
            className={`flex-1 rounded-xl px-3 py-1.5 transition ${mode === 'llm'
              ? 'bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] text-white shadow-xs'
              : 'text-[#B6B0BF] hover:text-[#F4F1F8]'
              }`}
          >
            LLM Engine
          </button>
        </div>

        <div className="p-6 h-[min(630px,76vh)] overflow-y-auto">
          {error && (
            <div className="mb-4 rounded-xl bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-300">
              {error}
            </div>
          )}

          {mode === 'login' && (
            <div className="neu-surface rounded-[28px] overflow-hidden">
              {/* Top Welcome Back Banner */}
              <div className="relative bg-[#F5F1FC]">
                <img
                  src="/welcome-banner.jpg"
                  alt="Welcome Back — Login to continue your food journey"
                  className="w-full h-auto block object-cover"
                />
              </div>

              {/* Overlapping Lower Neumorphic Form Card */}
              <form
                onSubmit={handleLogin}
                className="neu-surface relative z-20 -mt-3 rounded-t-[28px] px-5 pt-6 pb-5 space-y-3.5"
              >
                <div className="visme-input flex items-center gap-2.5 rounded-full p-1.5 pr-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B5BFF] to-[#5E3DF5] text-white shadow-[0_4px_10px_rgba(109,74,255,0.35)]">
                    <User className="h-4 w-4" />
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full bg-transparent text-sm text-[#F4F1F8] placeholder-[#938B9F] focus:outline-none"
                  />
                </div>

                <div className="visme-input flex items-center gap-2.5 rounded-full p-1.5 pr-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B5BFF] to-[#5E3DF5] text-white shadow-[0_4px_10px_rgba(109,74,255,0.35)]">
                    <Lock className="h-4 w-4" />
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full bg-transparent text-sm text-[#F4F1F8] placeholder-[#938B9F] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="rounded-full p-1.5 text-[#A8A0B5] hover:text-[#F3BF4C]"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <div className="flex items-center justify-between px-1 text-[11px]">
                  <span className="text-[#A8A0B5]">
                    Demo: <code className="font-mono text-[#F3BF4C]">demo@twiggy.in</code> /{' '}
                    <code className="font-mono text-[#F3BF4C]">twiggy123</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('demo@twiggy.in');
                      setPassword('twiggy123');
                    }}
                    className="font-semibold text-[#F3BF4C] hover:underline flex items-center gap-1"
                  >
                    <UserCheck className="h-3 w-3" /> Fill Demo
                  </button>
                </div>

                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(109,74,255,0.38)] hover:brightness-110 disabled:opacity-50"
                >
                  {busy ? 'Signing in...' : 'Login'}
                  <ArrowRight className="h-4 w-4" />
                </motion.button>

                {isFirebaseConfigured() && (
                  <>
                    <div className="flex items-center gap-3 pt-1">
                      <div className="h-px flex-1 bg-white/15" />
                      <span className="text-[11px] font-medium text-[#A8A0B5]">or continue with</span>
                      <div className="h-px flex-1 bg-white/15" />
                    </div>
                    <div className="flex justify-center">
                      <motion.button
                        whileTap={{ scale: 0.95 }}
                        type="button"
                        disabled={busy}
                        onClick={handleGoogleSignIn}
                        title="Continue with Google (Firebase)"
                        className="neu-button flex h-11 w-11 items-center justify-center rounded-full"
                      >
                        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-label="Google">
                          <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
                        </svg>
                      </motion.button>
                    </div>
                  </>
                )}

                <p className="pt-1 text-center text-xs text-[#A8A0B5]">
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setSignupStep(1);
                    }}
                    className="font-bold text-[#F3BF4C] hover:underline"
                  >
                    Sign Up
                  </button>
                </p>
              </form>
            </div>
          )}

          {/* 3D Neumorphic Multi-Step Signup Card */}
          {mode === 'signup' && (
            <div className="neu-surface min-h-full flex flex-col rounded-[28px] overflow-hidden">
              <div className="relative flex items-center justify-between gap-2 bg-gradient-to-b from-[#36313C] to-[#28242D] px-5 pt-3 pb-4">
                <div className="relative z-10 h-28 w-28 shrink-0 flex items-center justify-center rounded-3xl bg-[#F6F3FC] p-1.5 shadow-[8px_8px_18px_rgba(162,150,196,0.42),-8px_-8px_18px_rgba(255,255,255,0.95)]">
                  <img
                    src="/genie-logo.png"
                    alt="Twiggy Genie"
                    className="h-full w-full object-contain drop-shadow-[0_10px_14px_rgba(94,61,245,0.32)]"
                  />
                </div>
                <div className="flex-1 flex flex-col items-center text-center">
                  <div className="flex items-center gap-1.5 text-amber-500">
                    <Sparkles className="h-3.5 w-3.5" />
                    <Crown className="h-5 w-5 fill-amber-400 text-amber-500 drop-shadow-xs" />
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#F3BF4C] drop-shadow-[0_2px_4px_rgba(109,74,255,0.18)]">
                    Create Account
                  </h3>
                  <p className="text-xs font-medium text-[#A8A0B5]">
                    Step {signupStep} of 3 • {signupStep === 1 ? 'Credentials' : signupStep === 2 ? 'Identity & City' : 'Guardrails'}
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleSignup}
                className="neu-surface relative z-20 -mt-3 flex-1 flex flex-col justify-between rounded-t-[28px] px-5 pt-6 pb-5 space-y-4"
              >
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#6D4AFF] to-emerald-500 transition-all duration-300"
                    style={{ width: `${(signupStep / 3) * 100}%` }}
                  />
                </div>

                <AnimatePresence mode="wait">
                  {signupStep === 1 && (
                    <motion.div
                      key="step1"
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      className="space-y-3"
                    >
                      <div className="visme-input flex items-center gap-2.5 rounded-full p-1.5 pr-4">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B5BFF] to-[#5E3DF5] text-white shadow-[0_4px_10px_rgba(109,74,255,0.35)]">
                          <User className="h-4 w-4" />
                        </span>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Full Name (e.g. Priya)"
                          className="w-full bg-transparent text-sm text-[#F4F1F8] placeholder-[#938B9F] focus:outline-none"
                        />
                      </div>

                      <div className="visme-input flex items-center gap-2.5 rounded-full p-1.5 pr-4">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B5BFF] to-[#5E3DF5] text-white shadow-[0_4px_10px_rgba(109,74,255,0.35)]">
                          <Sparkles className="h-4 w-4" />
                        </span>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Email address"
                          className="w-full bg-transparent text-sm text-[#F4F1F8] placeholder-[#938B9F] focus:outline-none"
                        />
                      </div>

                      <div className="visme-input flex items-center gap-2.5 rounded-full p-1.5 pr-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B5BFF] to-[#5E3DF5] text-white shadow-[0_4px_10px_rgba(109,74,255,0.35)]">
                          <Lock className="h-4 w-4" />
                        </span>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Password"
                          className="w-full bg-transparent text-sm text-[#F4F1F8] placeholder-[#938B9F] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="rounded-full p-1.5 text-[#A8A0B5] hover:text-[#F3BF4C]"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSignupStep(2)}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] py-3 text-sm font-bold text-white shadow-[0_8px_20px_rgba(109,74,255,0.38)] hover:brightness-110"
                      >
                        Next: Identity &amp; City <ArrowRight className="h-4 w-4" />
                      </button>

                      <p className="pt-1 text-center text-xs text-[#A8A0B5]">
                        Already have an account?{' '}
                        <button
                          type="button"
                          onClick={() => setMode('login')}
                          className="font-bold text-[#F3BF4C] hover:underline"
                        >
                          Log In
                        </button>
                      </p>
                    </motion.div>
                  )}

                  {signupStep === 2 && (
                    <motion.div
                      key="step2"
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      className="space-y-3"
                    >
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">
                          Gender (Sets Your Chat Avatar)
                        </label>
                        <div className="mt-1.5 grid grid-cols-2 gap-2">
                          {(['male', 'female'] as const).map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => onChangeAvatarGender(g)}
                              className={`rounded-xl py-2 text-xs font-semibold capitalize transition ${avatarGender === g
                                ? 'bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] text-white shadow-xs'
                                : 'neu-button text-[#D6D0DF]'
                                }`}
                            >
                              {g === 'male' ? '♂ Male' : '♀ Female'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">City</label>
                        <div className="mt-1.5 grid grid-cols-3 gap-2">
                          {CITIES.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setCity(c)}
                              className={`rounded-xl py-2 text-xs font-semibold transition ${city === c
                                ? 'bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] text-white shadow-xs'
                                : 'neu-button text-[#D6D0DF]'
                                }`}
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Delivery Address</label>
                        <input
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Leave blank for city default"
                          className="visme-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSignupStep(1)}
                          className="neu-button inline-flex items-center gap-1 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#D6D0DF]"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" /> Back
                        </button>
                        <button
                          type="button"
                          onClick={() => setSignupStep(3)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(109,74,255,0.35)]"
                        >
                          Next: Safety Guardrails <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {signupStep === 3 && (
                    <motion.div
                      key="step3"
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      className="space-y-4"
                    >
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Diet Guardrail</label>
                        <div className="mt-1.5 grid grid-cols-2 gap-2">
                          {DIETS.map((d) => (
                            <button
                              key={d.value}
                              type="button"
                              onClick={() => setDiet(d.value)}
                              className={`rounded-xl p-2.5 text-left transition ${diet === d.value
                                ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-200'
                                : 'neu-button text-[#D6D0DF]'
                                }`}
                            >
                              <div className="text-xs font-bold">{d.label}</div>
                              <div className="text-[10px] text-[#A8A0B5]">{d.desc}</div>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-600" /> Hard-Blocked Allergens
                        </label>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {ALLERGENS.map((a) => {
                            const active = allergens.includes(a);
                            return (
                              <button
                                key={a}
                                type="button"
                                onClick={() => toggleAllergen(a)}
                                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${active
                                  ? 'bg-red-500/20 text-red-300 border border-red-400/40'
                                  : 'neu-button text-[#D6D0DF]'
                                  }`}
                              >
                                {active ? `✕ ${a}` : a}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] font-semibold text-[#B6B0BF]">
                          <span>DEFAULT BUDGET</span>
                          <span className="font-mono text-[#F3BF4C]">₹{budget}</span>
                        </div>
                        <input
                          type="range"
                          min={150}
                          max={2500}
                          step={50}
                          value={budget}
                          onChange={(e) => setBudget(Number(e.target.value))}
                          className="mt-1.5 w-full accent-[#6D4AFF]"
                        />
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSignupStep(2)}
                          className="neu-button inline-flex items-center gap-1 rounded-full px-4 py-2.5 text-xs font-semibold text-[#D6D0DF]"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" /> Back
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] py-2.5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(109,74,255,0.38)]"
                        >
                          <CheckCircle2 className="h-4 w-4" /> {busy ? 'Creating...' : 'Create Account & Start'}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </form>
            </div>
          )}

          {mode === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="visme-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="visme-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">
                  Gender (Chat Avatar)
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {(['male', 'female'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => onChangeAvatarGender(g)}
                      className={`rounded-xl py-2 text-xs font-semibold capitalize transition ${avatarGender === g
                        ? 'bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] text-white shadow-xs'
                        : 'neu-button text-[#D6D0DF]'
                        }`}
                    >
                      {g === 'male' ? '♂ Male' : '♀ Female'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Delivery Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="visme-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Diet Guardrail</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="visme-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                  >
                    {DIETS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Default Budget (₹)</label>
                  <input
                    type="number"
                    min={100}
                    max={10000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="visme-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" /> Hard-Blocked Allergens
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${active
                          ? 'bg-red-500/20 text-red-300 border border-red-400/40'
                          : 'neu-button text-[#D6D0DF]'
                          }`}
                      >
                        {active ? `✕ ${a}` : a}
                      </button>
                    );
                  })}
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(109,74,255,0.35)] hover:brightness-110 disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Guardrail Profile'}
              </motion.button>
            </form>
          )}

          {mode === 'llm' && (
            <div className="min-h-full flex flex-col justify-between space-y-4">
              <div className="space-y-4">
              <p className="text-xs text-[#B6B0BF] leading-relaxed">
                By default, Genie uses the server's configured LLM or built-in deterministic smart planner over MCP.
                Optionally override with your own Gemini, Groq, OpenRouter, or OpenAI key.
              </p>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Provider</label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  className="visme-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
                >
                  <option value="gemini">Google Gemini (OpenAI-compat)</option>
                  <option value="groq">Groq</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="openai">OpenAI</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Leave blank to use server default"
                  className="visme-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#B6B0BF]">Model Override</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. openai/gpt-oss-120b"
                  className="visme-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
                />
              </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSaveLlmConfig({ provider, apiKey, model });
                  onClose();
                }}
                className="w-full rounded-xl bg-gradient-to-r from-[#6D4AFF] to-[#876AFF] py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_rgba(109,74,255,0.35)] hover:brightness-110"
              >
                Apply LLM Settings
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
