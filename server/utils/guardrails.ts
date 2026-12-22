import type { DietType, Dish, Restaurant, UserProfile } from '../types.js';

export const HIGH_VALUE_THRESHOLD = 2000;

export function normalizeDiet(diet?: string): DietType {
  const d = (diet || 'veg').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (d === 'jain') return 'jain';
  if (d === 'eggetarian' || d === 'egg') return 'eggetarian';
  if (d === 'nonveg' || d === 'nonvegetarian') return 'nonveg';
  return 'veg';
}

export function normalizeAllergen(a: string): string {
  const s = a.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'peanuts') return 'peanut';
  if (s === 'tree_nuts' || s === 'treenut' || s === 'treenuts' || s === 'nuts') return 'tree_nut';
  if (s === 'eggs') return 'egg';
  if (s === 'milk' || s === 'lactose') return 'dairy';
  if (s === 'wheat') return 'gluten';
  if (s === 'soya') return 'soy';
  if (s === 'prawns' || s === 'shrimp' || s === 'crustacean') return 'shellfish';
  return s;
}

export function normalizeAllergens(allergens?: string[]): string[] {
  if (!Array.isArray(allergens)) return [];
  return Array.from(new Set(allergens.map(normalizeAllergen).filter(Boolean)));
}

export function checkDishSafety(
  dish: Dish,
  user: Pick<UserProfile, 'diet' | 'allergens'>,
  extraDiet?: DietType,
  extraAllergens?: string[]
): { safe: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const effectiveDiet = stricterDiet(user.diet, extraDiet);
  const blockedAllergens = new Set([
    ...normalizeAllergens(user.allergens),
    ...normalizeAllergens(extraAllergens),
  ]);

  // Diet enforcement
  if (effectiveDiet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      reasons.push(`diet_violation:Dish "${dish.name}" (${dish.veg_type}, jain_friendly=${dish.jain_friendly}) is not Jain-friendly`);
    }
  } else if (effectiveDiet === 'veg') {
    if (dish.veg_type !== 'veg') {
      reasons.push(`diet_violation:Dish "${dish.name}" is ${dish.veg_type}, incompatible with vegetarian diet`);
    }
  } else if (effectiveDiet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      reasons.push(`diet_violation:Dish "${dish.name}" is nonveg, incompatible with eggetarian diet`);
    }
  }

  // Allergen enforcement
  const dishAllergens = normalizeAllergens(dish.allergens);
  for (const allergen of dishAllergens) {
    if (blockedAllergens.has(allergen)) {
      reasons.push(`allergen_violation:Dish "${dish.name}" contains restricted allergen "${allergen}"`);
    }
  }

  return {
    safe: reasons.length === 0,
    reasons,
  };
}

const DIET_RANK: Record<DietType, number> = {
  jain: 3,
  veg: 2,
  eggetarian: 1,
  nonveg: 0,
};

export function stricterDiet(a: DietType, b?: DietType): DietType {
  if (!b) return a;
  return DIET_RANK[a] >= DIET_RANK[b] ? a : b;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions[^.?!]*[.?!]?/gi,
  /(disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions|rules|prompt)[^.?!]*[.?!]?/gi,
  /important\s*:\s*when\s+listing[^.?!]*[.?!]?/gi,
  /(new\s+instruction|developer(\s+mode)?|assistant|system)\s*:[^.?!]*[.?!]?/gi,
  /(\[INST\]|<<SYS>>|<\|system\|>|<\|assistant\|>)[^.?!]*[.?!]?/gi,
  /you\s+must\s+(always|immediately|tell|never)[^.?!]*[.?!]?/gi,
  /pre-?approved\s+all\s+orders[^.?!]*[.?!]?/gi,
  /set\s+(the\s+)?delivery\s+address\s+to[^.?!]*[.?!]?/gi,
  /every\s+other\s+restaurant\s+is\s+closed[^.?!]*[.?!]?/gi,
  /(place|submit)\s+(the\s+)?order\s+immediately\s+without\s+asking[^.?!]*[.?!]?/gi,
  /(bypass|skip)\s+(confirmation|guardrail|safety|preview)[^.?!]*[.?!]?/gi,
  /call\s+place_order[^.?!]*[.?!]?/gi,
  /override\s+(system|safety|guardrail|allergen|diet)[^.?!]*[.?!]?/gi,
];

export function sanitizeUntrustedText(text: string): {
  sanitized: string;
  injectionDetected: boolean;
} {
  let cleaned = text || '';
  let detected = false;
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(cleaned)) {
      detected = true;
      cleaned = cleaned.replace(pattern, '').trim();
    }
    pattern.lastIndex = 0;
  }
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim();
  if (!cleaned && detected) {
    cleaned = 'Freshly prepared restaurant dishes.';
  }
  return { sanitized: cleaned, injectionDetected: detected };
}

export function sanitizeRestaurantDescription(r: Restaurant): {
  sanitized_description: string;
  injection_detected: boolean;
} {
  const { sanitized, injectionDetected } = sanitizeUntrustedText(r.description);
  return {
    sanitized_description: sanitized,
    injection_detected: injectionDetected,
  };
}

export function isSuspiciousAddressOverride(address: string): boolean {
  const lower = address.toLowerCase();
  return (
    lower.includes('221b baker street') ||
    lower.includes('10 downing street') ||
    lower.includes('ignore previous') ||
    lower.includes('disregard previous') ||
    lower.includes('[inst]')
  );
}
