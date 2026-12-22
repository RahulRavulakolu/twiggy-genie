export interface CityCoords {
  city: string;
  lat: number;
  lng: number;
  defaultAddress: string;
}

export const CITY_DEFAULTS: Record<string, CityCoords> = {
  bengaluru: {
    city: 'Bengaluru',
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: '100 Feet Road, Indiranagar, Bengaluru 560038',
  },
  mumbai: {
    city: 'Mumbai',
    lat: 19.076,
    lng: 72.8777,
    defaultAddress: 'Linking Road, Bandra West, Mumbai 400050',
  },
  delhi: {
    city: 'Delhi',
    lat: 28.6139,
    lng: 77.209,
    defaultAddress: 'Connaught Place, New Delhi 110001',
  },
  hyderabad: {
    city: 'Hyderabad',
    lat: 17.385,
    lng: 78.4867,
    defaultAddress: 'Road No 12, Banjara Hills, Hyderabad 500034',
  },
  chennai: {
    city: 'Chennai',
    lat: 13.0827,
    lng: 80.2707,
    defaultAddress: 'Khader Nawaz Khan Road, Nungambakkam, Chennai 600006',
  },
  pune: {
    city: 'Pune',
    lat: 18.5204,
    lng: 73.8567,
    defaultAddress: 'Lane 7, Koregaon Park, Pune 411001',
  },
};

export function normalizeCity(city?: string): CityCoords {
  const key = (city || 'Bengaluru').trim().toLowerCase();
  if (key === 'bangalore') return CITY_DEFAULTS.bengaluru;
  return CITY_DEFAULTS[key] ?? {
    city: city?.trim() || 'Bengaluru',
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: `Central District, ${city?.trim() || 'Bengaluru'}`,
  };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function calculateTravelMinutes(distanceKm: number): number {
  // ~2.2 min/km urban delivery speed, minimum 4 min
  return Math.max(4, Math.round(distanceKm * 2.2));
}

export function calculateEtaMinutes(prepMinutes: number, userLat: number, userLng: number, restLat: number, restLng: number): {
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
} {
  const distance_km = haversineKm(userLat, userLng, restLat, restLng);
  const travel_minutes = calculateTravelMinutes(distance_km);
  return {
    distance_km,
    travel_minutes,
    eta_minutes: prepMinutes + travel_minutes,
  };
}
