export const STATUS_RANK = { match: 4, likely: 3, probable: 2, unknown: 1, no: 0 };

export const DEFAULT_FILTERS = {
  kinds: ["apartment"],
  bhk: [],
  room: null,
  roomArea: null,
  estimates: true,
  near: [],
  q: "",
  only: null,
  minSqft: 0,
  maxSqft: null,
  minPrice: null,
  minRent: null,
  mode: "buy",
  maxPrice: null,
  maxRent: null,
  amenities: [],
  ready: false,
};

export const AMENITY_GROUPS = {
  squash: ["squash"],
  pool: ["swimming pool", "pool"],
  gym: ["gym"],
  club: ["club house", "clubhouse"],
  tennis: ["tennis"],
  badminton: ["badminton"],
  jogging: ["jogging"],
  kids: ["kids play", "children's play", "kids club"],
};

export const NEARBY_OPTIONS = {
  park: { label: "Park", kinds: ["park"], m: 500 },
  metro: { label: "Metro or rail", kinds: ["metro", "rail"], m: 1500 },
  school: { label: "School", kinds: ["school"], m: 1000 },
  hospital: { label: "Hospital", kinds: ["hospital"], m: 2000 },
  shopping: { label: "Mall or supermarket", kinds: ["shopping"], m: 1500 },
};

const normalizeText = (value) =>
  (value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function searchSocieties(societies, query, limit = 8) {
  const tokens = normalizeText(query).split(" ").filter(Boolean);
  if (!tokens.length) return [];
  const scored = [];
  for (const society of societies) {
    const nameNorm = normalizeText(society.name);
    const haystack = `${nameNorm} ${normalizeText(society.developer)} ${normalizeText(society.locality)}`;
    if (!tokens.every((token) => haystack.includes(token))) continue;
    const phrase = tokens.join(" ");
    const score =
      (nameNorm.startsWith(phrase) ? 4 : 0) +
      (nameNorm.includes(phrase) ? 2 : 0) +
      (tokens.every((token) => nameNorm.includes(token)) ? 1 : 0) +
      (society.verified ? 0.5 : 0);
    scored.push({ society, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.society.name.length - b.society.name.length)
    .slice(0, limit)
    .map((entry) => entry.society);
}

export function matchesNearby(society, nearbyKey) {
  const spec = NEARBY_OPTIONS[nearbyKey];
  return spec.kinds.some((kind) => (society.nearby?.[kind]?.m ?? Infinity) <= spec.m);
}

export function matchesAmenity(society, amenityKey) {
  if (amenityKey.startsWith("n:")) {
    const target = amenityKey.slice(2);
    return society.amenities.some((item) => item.toLowerCase() === target);
  }
  const fact = society.amen_facts?.[amenityKey];
  if (fact) return fact.value === "yes";
  const keywords = AMENITY_GROUPS[amenityKey] || [amenityKey];
  return society.amenities.some((item) =>
    keywords.some((kw) => item.toLowerCase().includes(kw))
  );
}

export function roomMeetsDims([sideA, sideB], { a, b }) {
  const req = [Math.min(a, b), Math.max(a, b)];
  return sideA + 1e-6 >= req[0] && sideB + 1e-6 >= req[1];
}

export function getUnitSqft(unit) {
  return unit.super_sqft || unit.size_sqft || unit.carpet_sqft || null;
}

function matchAiUnit(unit, filters) {
  const ai = unit.ai;
  let status = "likely";
  if (filters.minSqft > 0 && unit.size_range) {
    if (unit.size_range[1] < filters.minSqft) return "no";
    if (unit.size_range[0] < filters.minSqft) status = "likely";
  }
  if (filters.roomArea) {
    if (ai.area_ub != null && ai.area_ub <= filters.roomArea) return "no";
    if (ai.area_lb != null && ai.area_lb >= filters.roomArea) return status;
    return "unknown";
  }
  if (filters.room) {
    const minSide = Math.min(filters.room.a, filters.room.b);
    const maxSide = Math.max(filters.room.a, filters.room.b);
    if ((ai.min_short != null && ai.min_short < minSide - 1e-6) || (ai.long_ub != null && ai.long_ub <= maxSide)) {
      return "no";
    }
    if (ai.min_short != null && ai.min_short >= minSide - 1e-6 && ai.long_lb != null && ai.long_lb >= maxSide - 1e-6) {
      return status;
    }
    return "unknown";
  }
  return status;
}

export function matchUnit(unit, filters) {
  if (filters.maxSqft) {
    const sqft = getUnitSqft(unit) ?? unit.size_range?.[0];
    if (sqft != null && sqft > filters.maxSqft) return "no";
  }
  if (unit.ai) return matchAiUnit(unit, filters);

  if (filters.minSqft > 0 && unit.size_range && !getUnitSqft(unit)) {
    if (unit.size_range[1] < filters.minSqft) return "no";
  } else if (filters.minSqft > 0) {
    const sqft = getUnitSqft(unit);
    if (sqft == null) return "unknown";
    if (sqft < filters.minSqft) return "no";
  }

  const roomArea = filters.roomArea;
  if (!filters.room && !roomArea) return "match";

  if (unit.bedrooms?.length) {
    const failed = roomArea
      ? unit.bedrooms.some(([w, l]) => w * l < roomArea - 1e-6)
      : unit.bedrooms.some((dims) => !roomMeetsDims(dims, filters.room));
    if (failed) return "no";
    return unit.rooms_complete ? "match" : "likely";
  }

  if (
    filters.estimates !== false &&
    unit.est_short != null &&
    (roomArea
      ? unit.est_area >= roomArea
      : unit.est_short >= Math.min(filters.room.a, filters.room.b) &&
        unit.est_area >= filters.room.a * filters.room.b)
  ) {
    return "probable";
  }

  return "unknown";
}

export function getStartingPrice(society, mode, bhks = []) {
  let best = null;
  for (const [bhkKey, entry] of Object.entries(society.prices || {})) {
    if (bhks.length && !bhks.includes(+bhkKey)) continue;
    const median = entry[mode]?.median;
    const est = entry[`${mode}_est`]?.value;
    const value = median ?? est;
    if (value && (!best || value < best.value)) {
      best = {
        value,
        estimated: median == null,
        bhk: +bhkKey,
        basis: median == null ? entry[`${mode}_est`].basis : null,
        n: entry[mode]?.n,
      };
    }
  }
  if (!best && mode === "buy" && society.price_min && !bhks.length) {
    best = {
      value: society.price_min,
      estimated: false,
      bhk: null,
      basis: "builder price range",
    };
  }
  return best;
}

export function evaluateSociety(society, filters) {
  if (filters.only && !filters.only.includes(society.id)) return "no";
  if (filters.q) {
    const haystack = `${normalizeText(society.name)} ${normalizeText(society.developer)} ${normalizeText(society.locality)}`;
    if (!normalizeText(filters.q).split(" ").every((tok) => haystack.includes(tok))) return "no";
  }
  if (filters.kinds.length && !filters.kinds.includes(society.kind)) return "no";
  for (const near of filters.near || []) {
    if (!matchesNearby(society, near)) return "no";
  }
  if (filters.ready && !/ready/i.test(society.status || "")) return "no";

  const maxBudget = filters.mode === "rent" ? filters.maxRent : filters.maxPrice;
  const minBudget = filters.mode === "rent" ? filters.minRent : filters.minPrice;
  if (maxBudget || minBudget) {
    const price = getStartingPrice(society, filters.mode, filters.bhk);
    if ((price && maxBudget && price.value > maxBudget) || (price && minBudget && price.value < minBudget)) {
      return "no";
    }
  }

  for (const amen of filters.amenities) {
    if (!matchesAmenity(society, amen)) return "no";
  }

  if (!(filters.bhk.length || filters.minSqft > 0 || filters.maxSqft || filters.room || filters.roomArea)) {
    return "match";
  }

  const matchingUnits = society.unit_types.filter(
    (unit) => !filters.bhk.length || filters.bhk.includes(unit.bhk)
  );
  if (!matchingUnits.length) {
    return society.unit_types.length ? "no" : "unknown";
  }

  let bestStatus = "no";
  for (const unit of matchingUnits) {
    const status = matchUnit(unit, filters);
    if (STATUS_RANK[status] > STATUS_RANK[bestStatus]) bestStatus = status;
    if (bestStatus === "match") break;
  }
  return bestStatus;
}

export function formatFeet(feet) {
  let whole = Math.floor(feet + 1e-6);
  let inches = Math.round((feet - whole) * 12);
  if (inches === 12) {
    whole += 1;
    inches = 0;
  }
  return `${whole}'${inches}"`;
}

export function formatINR(amount) {
  if (amount == null) return "";
  if (amount >= 1e7) return `₹${(amount / 1e7).toFixed(2).replace(/\.?0+$/, "")} Cr`;
  if (amount >= 1e5) return `₹${(amount / 1e5).toFixed(1).replace(/\.0$/, "")} L`;
  return `₹${Math.round(amount / 1e3)}k`;
}
