import "./style.css";
import {
  MAP_MODES,
  HOME_VIEW,
  createMap,
  addSocietyLayers,
  addVectorBaseLayers,
  applyMapMode,
  applyHighlights,
  startGlowPulse,
  setSocietyStates,
  setSelectedSociety,
  maplibregl,
} from "./map.js";
import {
  STATUS_RANK,
  DEFAULT_FILTERS,
  NEARBY_OPTIONS,
  searchSocieties,
  matchUnit,
  roomMeetsDims,
  getStartingPrice,
  evaluateSociety,
  formatFeet,
  formatINR,
} from "./filters.js";

const el = (id) => document.getElementById(id);
const esc = (str) =>
  String(str ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const isMobile = matchMedia("(max-width: 700px)").matches;
const params = new URLSearchParams(location.search);

const storage = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage errors
    }
  },
};

const PROPERTY_KINDS = [
  ["apartment", "Apartments", '<path d="M5 21V4h9v17M14 9h5v12M8 7h3M8 11h3M8 15h3"/>'],
  ["builder floor", "Builder floors", '<path d="M4 21V8l8-5 8 5v13M4 13h16M4 17h16"/>'],
  ["villa", "Villas", '<path d="M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-5h4v5"/>'],
  ["plot", "Plots", '<path d="M4 6l8-3 8 3v12l-8 3-8-3zM12 3v18M4 6l16 12"/>'],
];

const AMENITY_LABELS = {
  squash: "Squash",
  pool: "Pool",
  gym: "Gym",
  club: "Clubhouse",
  tennis: "Tennis",
  badminton: "Badminton",
  jogging: "Jogging track",
  kids: "Kids play",
};

const VERDICT_LABELS = {
  match: "Matches your search",
  likely: "Likely match",
  probable: "Probably fits (estimated)",
  unknown: "Not checked yet",
  no: "Does not match",
};

let filters = structuredClone(DEFAULT_FILTERS);
let mapMode = MAP_MODES.includes(params.get("map")) ? params.get("map") : "light";
let roomMode = "off";
let areaUnit = "gaj";
let sortBy = "best";
let cityData;
let societiesById;
let map;
let selectedId = null;
let statusById = new Map();
let tourTimer = null;
let cityId = "gurgaon";
let detailsCache = null;
let savedIds = [];
let is3D = true;
let userMarker = null;

const highlights = {
  glow: true,
  bounds: true,
  labels: true,
  ...storage.get("titlelock-highlights", {}),
};

const SUN_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="1.8"/></svg>';
const MOON_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

async function init() {
  const cities = await fetch("/data/cities.json")
    .then((r) => r.json())
    .catch(() => ({ gurgaon: { name: "Gurugram" } }));

  cityId = cities[params.get("city")] ? params.get("city") : "gurgaon";
  const [data, shapes] = await Promise.all([
    fetch(`/data/${cityId}.json`).then((r) => r.json()),
    fetch(`/data/${cityId}-shapes.geojson`).then((r) => r.json()),
  ]);

  cityData = data;
  HOME_VIEW.center = data.city.center;
  HOME_VIEW.zoom = data.city.zoom || HOME_VIEW.zoom;
  societiesById = new Map(data.societies.map((s) => [s.id, s]));

  el("city-pick").replaceChildren(
    ...Object.entries(cities).map(([id, info]) => new Option(info.name, id, false, id === cityId))
  );
  el("city-pick").onchange = () => {
    location.search = `?city=${el("city-pick").value}`;
  };

  savedIds = params.get("list")
    ? params.get("list").split(",").filter((id) => societiesById.has(id))
    : storage.get(`titlelock-list-${cityId}`, []).filter((id) => societiesById.has(id));

  const counts = data.counts;
  const priceModel = data.price_model || {};
  const ratedCount = data.societies.filter((s) => s.rating).length;

  el("note").textContent = `${counts.on_map.toLocaleString()} societies · ${(counts.for_sale || 0).toLocaleString()} homes for sale, ${(counts.for_rent || 0).toLocaleString()} for rent on Magicbricks · ${counts.verified} verified from brochures and HRERA plans`;
  el("about-prices").innerHTML = `Prices and rents are medians of live Magicbricks listings. <b>~</b> marks our estimate: rent is about ${((priceModel.city_yield || 0.025) * 100).toFixed(1)}% of the price per year here (measured on ${priceModel.pairs || 0} society and BHK pairs, correlation ${priceModel.log_price_rent_correlation ?? "n/a"}). "Probably fits" uses a cautious bedroom size estimated from unit size (${data.room_model?.n || 0} verified unit types). Resident ratings exist for ${ratedCount.toLocaleString()} societies.`;

  el("dl-all").href = `/data/${cityId}-societies.csv`;
  el("dl-units").href = `/data/${cityId}-units.csv`;
  el("dl-results").onclick = exportResultsCsv;

  setupFiltersUi();
  setupSearchBox();
  setupMyList();
  setupMapControls();
  setupOnboarding();
  setupMobileTabs();
  setupTiltHint();

  try {
    map = createMap("map", { mobile: isMobile });
    window.__map = map;
  } catch {
    el("note").textContent =
      "Your browser could not start WebGL, so the 3D map is off. Filters and results still work.";
    applyFilters();
    return;
  }

  const pointsGeoJson = {
    type: "FeatureCollection",
    features: data.societies.map((s) => ({
      type: "Feature",
      properties: { sid: s.id, name: s.name, show: 1 },
      geometry: { type: "Point", coordinates: [s.lng, s.lat] },
    })),
  };

  map.once("style.load", () => {
    addSocietyLayers(map, shapes, pointsGeoJson);
    addVectorBaseLayers(map);
    applyMapMode(map, mapMode);
    applyHighlights(map, highlights);
    startGlowPulse(map);

    for (const evt of ["dragstart", "wheel", "touchstart"]) {
      map.on(evt, (e) => {
        if (e.originalEvent) stopTour();
      });
    }
    for (const layerId of ["bld", "site-fill", "glow"]) {
      map.on("click", layerId, (e) => {
        stopTour();
        openSociety(e.features[0].properties.sid);
      });
      map.on("mouseenter", layerId, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", layerId, () => (map.getCanvas().style.cursor = ""));
    }
    runIntro();
  });
}

function runIntro() {
  closeSociety();
  if (params.get("open")) {
    map.jumpTo(HOME_VIEW);
    applyFilters();
    setTimeout(() => openSociety(params.get("open")), 300);
    return;
  }
  if (isMobile || params.has("nointro")) {
    if (!isMobile) map.jumpTo(HOME_VIEW);
    applyFilters(true);
    return;
  }
  setSocietyStates(
    map,
    cityData.societies.map((s) => [s.id, "no"])
  );
  map.jumpTo({ center: [78.5, 22.5], zoom: 2.2, pitch: 0, bearing: 0 });
  setTimeout(() => {
    map.flyTo({ ...HOME_VIEW, duration: 8500, curve: 1.6, essential: true });
  }, 500);
  map.once("moveend", () => applyFilters(true));
}

function makeButton(html, active, onClick, className = "chip") {
  const btn = document.createElement("button");
  btn.className = className + (active ? " on" : "");
  btn.innerHTML = html;
  btn.onclick = onClick;
  return btn;
}

const toggleInArray = (arr, item) => {
  const idx = arr.indexOf(item);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(item);
};

function createDualSlider(container, { min, max, step, fmt, onChange }) {
  container.classList.add("dual");
  container.innerHTML =
    '<div class="track"><i></i></div><input type="range" class="lo" aria-label="Lowest"><input type="range" class="hi" aria-label="Highest"><b class="bubble blo"></b><b class="bubble bhi"></b>';
  const lo = container.querySelector(".lo");
  const hi = container.querySelector(".hi");
  const trackFill = container.querySelector(".track i");

  const api = {
    cfg: { min, max, step, fmt },
    set(a, b) {
      lo.value = a;
      hi.value = b;
      api.paint();
    },
    get() {
      return [+lo.value, +hi.value];
    },
    reconfig(nextCfg) {
      Object.assign(api.cfg, nextCfg);
      for (const input of [lo, hi]) {
        input.min = api.cfg.min;
        input.max = api.cfg.max;
        input.step = api.cfg.step;
      }
    },
    paint() {
      const { min: minV, max: maxV, fmt: formatter } = api.cfg;
      const pctLo = ((+lo.value - minV) / (maxV - minV)) * 100;
      const pctHi = ((+hi.value - minV) / (maxV - minV)) * 100;
      trackFill.style.left = `${pctLo}%`;
      trackFill.style.width = `${pctHi - pctLo}%`;
      const [bubbleLo, bubbleHi] = container.querySelectorAll(".bubble");
      bubbleLo.style.left = `${pctLo}%`;
      bubbleHi.style.left = `${pctHi}%`;
      bubbleLo.textContent = formatter(+lo.value, "lo");
      bubbleHi.textContent = formatter(+hi.value, "hi");
    },
  };

  api.reconfig({});
  const handleInput = (which) => () => {
    if (+lo.value > +hi.value) {
      (which === "lo" ? lo : hi).value = which === "lo" ? hi.value : lo.value;
    }
    container.classList.add("active");
    api.paint();
    onChange(...api.get());
  };

  lo.oninput = handleInput("lo");
  hi.oninput = handleInput("hi");
  for (const input of [lo, hi]) {
    input.onpointerup = input.onblur = () => container.classList.remove("active");
  }
  return api;
}

let renderFilters = () => {};
let sizeSlider;
let priceSlider;

function setupFiltersUi() {
  sizeSlider = createDualSlider(el("f-size"), {
    min: 0,
    max: 8000,
    step: 50,
    fmt: (val, edge) =>
      edge === "hi" && val >= 8000 ? "Any" : `${val.toLocaleString()} sq ft · ${Math.round(val / 9)} gaj`,
    onChange: (lo, hi) => {
      filters.minSqft = lo;
      filters.maxSqft = hi >= 8000 ? null : hi;
      updateSliderLabels();
      applyFilters();
    },
  });

  priceSlider = createDualSlider(el("f-price"), {
    min: 0,
    max: 20,
    step: 0.25,
    fmt: (v, edge) => (edge === "hi" && v >= 20 ? "Any" : v ? formatINR(v * 1e7) : "₹0"),
    onChange: (lo, hi) => {
      filters.minPrice = lo > 0 ? lo * 1e7 : null;
      filters.maxPrice = hi >= 20 ? null : hi * 1e7;
      updateSliderLabels();
      applyFilters();
    },
  });

  renderFilters = () => {
    el("f-kind").replaceChildren(
      ...PROPERTY_KINDS.map(([kind, label, svg]) =>
        makeButton(
          `<svg viewBox="0 0 24 24">${svg}</svg><span>${label}</span>`,
          filters.kinds.includes(kind),
          () => {
            toggleInArray(filters.kinds, kind);
            renderFilters();
            applyFilters();
          },
          "tile"
        )
      )
    );

    el("f-bhk").replaceChildren(
      ...[1, 2, 3, 4, 5].map((bhk) =>
        makeButton(bhk === 5 ? "5+" : String(bhk), filters.bhk.includes(bhk), () => {
          toggleInArray(filters.bhk, bhk);
          if (bhk === 5) toggleInArray(filters.bhk, 6);
          renderFilters();
          applyFilters();
        })
      )
    );

    el("f-near").replaceChildren(
      ...Object.entries(NEARBY_OPTIONS).map(([key, cfg]) =>
        makeButton(
          `${cfg.label} <small>${cfg.m >= 1000 ? `${cfg.m / 1000} km` : `${cfg.m} m`}</small>`,
          filters.near.includes(key),
          () => {
            toggleInArray(filters.near, key);
            renderFilters();
            applyFilters();
          }
        )
      )
    );

    document.querySelectorAll("#f-room-mode button").forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.r === roomMode);
    });
    document.querySelectorAll("#f-area-unit button").forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.u === areaUnit);
    });

    el("f-area").hidden = roomMode !== "area";
    el("room-hint").hidden = roomMode === "off";
    el("f-est").parentElement.hidden = roomMode === "off";
    el("f-est").checked = filters.estimates !== false;
    if (filters.roomArea) el("f-area-range").value = filters.roomArea / 9;

    sizeSlider.set(filters.minSqft || 0, filters.maxSqft ?? 8000);
    priceSlider.set((filters.minPrice || 0) / 1e7, filters.maxPrice ? filters.maxPrice / 1e7 : 20);

    el("f-ready").checked = filters.ready;
    el("f-only").checked = !!filters.only;
    updateSliderLabels();
  };

  function updateRoomArea() {
    filters.room = null;
    filters.roomArea = roomMode === "area" ? Math.round(+el("f-area-range").value * 9) : null;
    updateSliderLabels();
    applyFilters();
  }

  function updateSliderLabels() {
    const formatRange = (lo, hi, formatter) =>
      lo && hi
        ? `${formatter(lo)} to ${formatter(hi)}`
        : lo
          ? `from ${formatter(lo)}`
          : hi
            ? `up to ${formatter(hi)}`
            : "Any";

    el("v-size").textContent = formatRange(filters.minSqft, filters.maxSqft, (v) => `${v.toLocaleString()} sq ft`);
    el("v-price").textContent = formatRange(filters.minPrice, filters.maxPrice, formatINR);
    el("l-price").textContent = "Budget";

    const gajVal = +el("f-area-range").value;
    el("v-area").textContent =
      areaUnit === "gaj"
        ? `at least ${gajVal.toFixed(2).replace(/\.?0+$/, "")} gaj (${Math.round(gajVal * 9)} sq ft)`
        : `at least ${Math.round(gajVal * 9)} sq ft (${gajVal.toFixed(1)} gaj)`;
    el("room-hint").textContent = "Every bedroom must be at least this big (length × width).";
  }

  document.querySelectorAll("#f-room-mode button").forEach((btn) => {
    btn.onclick = () => {
      roomMode = btn.dataset.r;
      renderFilters();
      updateRoomArea();
    };
  });
  document.querySelectorAll("#f-area-unit button").forEach((btn) => {
    btn.onclick = () => {
      areaUnit = btn.dataset.u;
      renderFilters();
    };
  });

  el("f-area-range").oninput = updateRoomArea;
  el("f-est").onchange = () => {
    filters.estimates = el("f-est").checked;
    applyFilters();
  };
  el("f-ready").onchange = () => {
    filters.ready = el("f-ready").checked;
    applyFilters();
  };
  el("f-sort").onchange = () => {
    sortBy = el("f-sort").value;
    renderResults();
  };
  el("btn-replay").onclick = runIntro;
  el("btn-tour").onclick = toggleTour;
  el("btn-hide").onclick = () => document.body.classList.toggle("bare");

  renderFilters();
}

let rippleTimer = null;

function applyFilters(animateRipple = false) {
  const nextStatus = new Map(cityData.societies.map((s) => [s.id, evaluateSociety(s, filters)]));
  const changed = [...nextStatus].filter(([id, st]) => statusById.get(id) !== st);
  statusById = nextStatus;
  clearInterval(rippleTimer);

  if (animateRipple && map) {
    const center = HOME_VIEW.center;
    changed.sort((a, b) => distSq(societiesById.get(a[0]), center) - distSq(societiesById.get(b[0]), center));
    let idx = 0;
    const batchSize = Math.ceil(changed.length / 30);
    rippleTimer = setInterval(() => {
      setSocietyStates(map, changed.slice(idx, idx + batchSize));
      idx += batchSize;
      if (idx >= changed.length) clearInterval(rippleTimer);
    }, 50);
  } else if (map?.getSource?.("shapes")) {
    setSocietyStates(map, changed);
  }

  renderResults();
  if (selectedId) renderSocietyCard(societiesById.get(selectedId));
}

const distSq = (society, [lng, lat]) => (society.lng - lng) ** 2 + (society.lat - lat) ** 2;

function sortSocieties(list) {
  const getPrice = (s) => getStartingPrice(s, filters.mode, filters.bhk)?.value ?? Infinity;
  const sorters = {
    best: (a, b) =>
      STATUS_RANK[statusById.get(b.id)] - STATUS_RANK[statusById.get(a.id)] ||
      b.verified - a.verified ||
      (b.score || 0) - (a.score || 0),
    score: (a, b) => (b.score || 0) - (a.score || 0),
    rating: (a, b) => (b.rating || 0) - (a.rating || 0) || (b.rating_count || 0) - (a.rating_count || 0),
    price: (a, b) => getPrice(a) - getPrice(b),
    listings: (a, b) => (b.sale_count || 0) + (b.rent_count || 0) - ((a.sale_count || 0) + (a.rent_count || 0)),
  };
  return list.sort(sorters[sortBy]);
}

function getMatchingSocieties() {
  return sortSocieties(
    cityData.societies.filter((s) => ["match", "likely", "probable"].includes(statusById.get(s.id)))
  );
}

const resultLimits = { match: 25, likely: 25, probable: 25 };

function renderResults() {
  const tally = { match: 0, likely: 0, probable: 0, unknown: 0 };
  for (const st of statusById.values()) {
    if (st in tally) tally[st]++;
  }
  animateNumber(el("count"), tally.match + tally.likely + tally.probable);

  const hasRoomFilter = filters.room || filters.roomArea;
  const subParts = [];
  if (hasRoomFilter) {
    subParts.push(`${tally.match} verified`, `${tally.likely} likely`, `${tally.probable} probably fit`);
  }
  if (tally.unknown) subParts.push(`${tally.unknown.toLocaleString()} not checked yet`);
  el("count-sub").textContent = subParts.join(" · ");
  el("v-list").textContent = savedIds.length ? `${savedIds.length} saved` : "empty";

  const groups = hasRoomFilter
    ? [
        ["match", "Rooms read from floor plans: every bedroom passes"],
        ["likely", "Likely: rooms read so far pass"],
        ["probable", "Probably fits: estimated from unit size, plans not read yet"],
      ]
    : [["match", null]];

  const matched = getMatchingSocieties();
  el("results").replaceChildren(
    ...groups.flatMap(([key, heading]) => {
      const items = hasRoomFilter ? matched.filter((s) => statusById.get(s.id) === key) : matched;
      if (!items.length) return [];
      const nodes = [];
      if (heading) {
        const hdr = document.createElement("div");
        hdr.className = `group ${key}`;
        hdr.textContent = `${heading} (${items.length})`;
        nodes.push(hdr);
      }
      const ol = document.createElement("ol");
      ol.className = "results";
      ol.replaceChildren(...items.slice(0, resultLimits[key]).map(renderResultItem));
      nodes.push(ol);
      if (items.length > resultLimits[key]) {
        nodes.push(
          makeButton(
            `Show more (${items.length - resultLimits[key]} left)`,
            false,
            () => {
              resultLimits[key] += 50;
              renderResults();
            },
            "linkbtn"
          )
        );
      }
      return nodes;
    })
  );
}

function renderResultItem(society) {
  const li = document.createElement("li");
  const st = statusById.get(society.id);
  const price = getStartingPrice(society, filters.mode, filters.bhk);
  const priceText = price
    ? `${price.estimated ? "~" : ""}${formatINR(price.value)}${filters.mode === "rent" ? "/mo" : ""}`
    : "";
  const badgeNote = society.verified
    ? " · checked by hand"
    : society.ai_read
      ? " · AI-read plans"
      : "";

  li.innerHTML = `<span class="nm">${savedIds.includes(society.id) ? "★ " : ""}${esc(society.name)}<small>${esc(society.locality || "")}${badgeNote}</small></span>
    <span class="tag ${st}">${priceText}${society.score != null ? `<small>score ${society.score}</small>` : ""}</span>`;
  li.onclick = () => {
    stopTour();
    openSociety(society.id);
  };
  return li;
}

function animateNumber(targetEl, targetValue) {
  const startValue = +targetEl.textContent.replace(/,/g, "") || 0;
  const startTime = performance.now();
  const step = (now) => {
    const t = Math.max(0, Math.min(1, (now - startTime) / 700));
    targetEl.textContent = Math.round(startValue + (targetValue - startValue) * (1 - (1 - t) ** 3)).toLocaleString();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function openSociety(sid, { fly = true } = {}) {
  const society = societiesById.get(sid);
  if (!society) return;
  if (map) setSelectedSociety(map, sid, selectedId);
  selectedId = sid;
  if (fly && map) {
    map.flyTo({
      center: [society.lng, society.lat],
      zoom: isMobile ? 15.4 : 16.2,
      pitch: is3D ? 55 : 0,
      bearing: 0,
      duration: 2600,
      essential: true,
      offset: isMobile ? [0, -80] : [-180, 0],
    });
  }
  document.body.classList.add("has-card");
  if (isMobile) switchMobileTab("society");
  renderSocietyCard(society);
}

function closeSociety() {
  el("card").hidden = true;
  document.body.classList.remove("has-card");
  if (isMobile) switchMobileTab("search");
  if (map && selectedId) setSelectedSociety(map, null, selectedId);
  selectedId = null;
}

const formatDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);

function renderSocietyCard(society) {
  const status = statusById.get(society.id);
  const hasRoomFilter = filters.room || filters.roomArea;

  const unitsHtml = society.unit_types
    .filter((u) => !filters.bhk.length || filters.bhk.includes(u.bhk))
    .slice(0, 14)
    .map((u) => {
      const verdict = hasRoomFilter || filters.minSqft ? matchUnit(u, filters) : null;
      const roomFails = (dims) =>
        filters.roomArea ? dims[0] * dims[1] < filters.roomArea : filters.room && !roomMeetsDims(dims, filters.room);

      const aiSummary =
        u.ai &&
        [
          u.ai.min_short != null && `narrowest bedroom ${formatFeet(u.ai.min_short)}`,
          u.ai.long_lb != null && `every bedroom at least ${formatFeet(u.ai.long_lb)} long`,
          u.ai.area_lb != null && `at least ${u.ai.area_lb} sq ft`,
        ]
          .filter(Boolean)
          .join(", ");

      const bedroomsHtml = u.ai
        ? `${aiSummary || "partly read"} <span class="fine">(AI estimate from the plan, not confirmed)</span>`
        : u.bedrooms?.length
          ? u.bedrooms
              .map(
                (dims) =>
                  `<span class="${roomFails(dims) ? "fail" : ""}">${formatFeet(dims[0])} × ${formatFeet(dims[1])}</span>`
              )
              .join(", ") +
            (u.rooms_complete ? "" : ' <span class="fine">(not all rooms read)</span>') +
            (u.confidence === "ocr"
              ? ` <span class="fine">(read from the plan by ${esc(u.checked_by || "OCR")})</span>`
              : "")
          : u.est_short
            ? `<span class="fine">plans not read · estimated at least ${formatFeet(u.est_short)} wide, ~${u.est_area} sq ft</span>`
            : '<span class="fine">room sizes not read yet</span>';

      const sourceLabel =
        u.confidence === "ai" || u.confidence === "ocr"
          ? "plan image"
          : u.confidence === "primary"
            ? `plan${u.page ? ` p.${esc(u.page)}` : ""}`
            : `portal${u.page ? ` p.${esc(u.page)}` : ""}`;
      const sourceLink = u.source
        ? `<a href="${esc(u.source)}" target="_blank" rel="noopener">${sourceLabel}</a>`
        : "";
      const areaLabel = u.super_sqft
        ? `${u.super_sqft.toLocaleString()} super`
        : u.carpet_sqft
          ? `${u.carpet_sqft.toLocaleString()} carpet`
          : u.size_sqft
            ? `${u.size_sqft.toLocaleString()}`
            : "";
      const badgeText = { unknown: "unread", probable: "probably" }[verdict] || verdict;

      return `<tr><td>${esc(u.label)}<div class="fine">${areaLabel ? `${areaLabel} sq ft` : ""}</div></td><td>${bedroomsHtml}</td><td>${verdict ? `<span class="badge ${verdict}">${badgeText}</span>` : ""}</td><td>${sourceLink}</td></tr>`;
    })
    .join("");

  const fmtPriceCell = (actual, est, monthly) =>
    actual
      ? `<b>${formatINR(actual.median)}${monthly ? "/mo" : ""}</b><div class="fine">${actual.n > 1 ? `${formatINR(actual.min)} to ${formatINR(actual.max)} · ` : ""}${actual.n} listing${actual.n > 1 ? "s" : ""}</div>`
      : est
        ? `<b class="est" title="${esc(est.basis)}">~${formatINR(est.value)}${monthly ? "/mo" : ""}</b><div class="fine">our estimate: ${esc(est.basis)}</div>`
        : '<span class="fine">no data</span>';

  const pricesHtml = Object.entries(society.prices || {})
    .filter(([bhk]) => !filters.bhk.length || filters.bhk.includes(+bhk))
    .map(
      ([bhk, row]) =>
        `<tr><td>${bhk} BHK${row.psf ? `<div class="fine">₹${row.psf.toLocaleString()}/sq ft</div>` : ""}</td><td>${fmtPriceCell(row.buy, row.buy_est)}</td><td>${fmtPriceCell(row.rent, row.rent_est, true)}</td></tr>`
    )
    .join("");

  const details = detailsCache?.[society.id];
  const amenFactsHtml = Object.entries(society.amen_facts || {})
    .map(
      ([k, fact]) =>
        `<span class="hit">${esc(AMENITY_LABELS[k] || k)}: ${esc(fact.value)} (<a href="${esc(fact.source)}" target="_blank" rel="noopener">p.${esc(fact.page)}</a>)</span>`
    )
    .join("");
  const amenitiesHtml = society.amenities.map((a) => `<span>${esc(a)}</span>`).join("");

  const planLinksHtml = Object.entries(society.plan_links || {})
    .map(([bhk, urls]) =>
      urls
        .slice(0, 2)
        .map(
          (url, idx) =>
            `<a href="${esc(url)}" target="_blank" rel="noopener">${bhk} BHK plan${urls.length > 1 ? ` ${idx + 1}` : ""}</a>`
        )
        .join(" ")
    )
    .join(" ");

  const summaryMeta = [
    society.towers && `${society.towers} towers`,
    society.units && `${Number(society.units).toLocaleString()} units`,
    society.acres && `${society.acres} acres`,
    society.status,
    society.possession && `possession ${society.possession}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const listingCounts =
    society.sale_count || society.rent_count
      ? `${(society.sale_count || 0).toLocaleString()} for sale · ${(society.rent_count || 0).toLocaleString()} for rent now`
      : "No live listings";

  const sp = society.score_parts || {};
  const scoreHtml =
    society.score != null
      ? `<div class="score"><div class="big">${society.score}<small>/10</small></div><div class="parts">
      ${sp.residents != null ? `<span>Residents <b>${sp.residents}</b></span>` : '<span class="fine">No resident ratings yet</span>'}
      <span>Nearby <b>${sp.nearby}</b></span><span>Amenities <b>${sp.amenities}</b></span>
      <span class="fine">TitleLock score: residents' rating 50%, what is nearby 30%, amenities 20%</span></div></div>`
      : "";

  const near = society.nearby || {};
  const nearbyHtml = [
    ["park", "Park"],
    ["metro", "Metro"],
    ["rail", "Rail station"],
    ["school", "School"],
    ["hospital", "Hospital"],
    ["shopping", "Mall or supermarket"],
  ]
    .filter(([k]) => near[k])
    .map(
      ([k, label]) =>
        `<div><span>${label}</span><b>${formatDist(near[k].m)}</b><small>${esc(near[k].name || "")}${near[k].n > 1 ? ` · ${near[k].n} within 1 km` : ""}</small></div>`
    )
    .join("");

  const barsHtml =
    details && Object.keys(details.ratings || {}).length
      ? `<div class="bars">${Object.entries(details.ratings)
          .map(
            ([k, val]) =>
              `<div><span>${esc(k)}</span><i style="--w:${(val / 5) * 100}%"></i><b>${val}</b></div>`
          )
          .join("")}</div>`
      : "";

  const reviewsHtml = details?.reviews?.length
    ? `<div class="reviews">${details.reviews
        .slice(0, 3)
        .map(
          (rev) =>
            `<blockquote>${esc(rev.text)}<cite>${esc(rev.by || "Resident")}${rev.date ? ` · ${esc(rev.date)}` : ""}</cite></blockquote>`
        )
        .join("")}</div>`
    : "";

  const trendHtml = (details?.trend?.length || 0) > 1 ? renderSparkline(details.trend) : "";
  const descHtml = details?.description
    ? `<details><summary>About this project</summary><p class="fine">${esc(details.description)}</p></details>`
    : "";
  const starred = savedIds.includes(society.id);
  const photosHtml = details?.images?.length
    ? `<div class="photos">${details.images
        .map(
          (img) =>
            `<a href="${esc(img.full)}" target="_blank" rel="noopener"><img src="${esc(img.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.remove()"></a>`
        )
        .join("")}</div><div class="fine">Photos: Magicbricks, opens full size</div>`
    : "";

  el("card").innerHTML = `
    <div class="card-head">
      <div><span class="badge ${status}">${VERDICT_LABELS[status]}</span> ${society.verified ? '<span class="badge match">checked by hand</span>' : ""}${society.ai_read ? '<span class="badge likely">AI-read plans</span>' : ""}</div>
      <div class="row-gap"><button class="iconbtn star ${starred ? "on" : ""}" id="c-star" title="${starred ? "Remove from my list" : "Add to my list"}">${starred ? "★" : "☆"}</button><button class="iconbtn" id="c-close" aria-label="Close">×</button></div>
    </div>
    ${photosHtml}
    <h2>${esc(society.name)}</h2>
    <div class="meta">${esc(society.developer || "")}${society.locality ? ` · ${esc(society.locality)}` : ""} · ${esc(society.config_text || society.kind)}${society.kind_inferred ? ' <span class="fine">(type inferred from name)</span>' : ""}</div>
    <div class="meta">${esc(summaryMeta)}</div>
    ${scoreHtml}
    <div class="meta">${society.rating ? `<span class="stars">★ ${society.rating.toFixed(1)}</span> ${society.rating_count || 0} resident ratings · ${society.review_count || 0} reviews · ` : ""}${listingCounts}</div>
    ${society.note ? `<div class="fine">${esc(society.note)}</div>` : ""}
    <h4>Buy and rent</h4>
    ${pricesHtml ? `<table class="prices"><tr><th>Home</th><th>Buy</th><th>Rent</th></tr>${pricesHtml}</table>` : '<div class="fine">No price data.</div>'}
    ${trendHtml}
    <h4>Bedrooms</h4>
    ${unitsHtml ? `<table><tr><th>Unit</th><th>Bedrooms</th><th></th><th>Source</th></tr>${unitsHtml}</table>` : '<div class="fine">No unit types listed.</div>'}
    ${nearbyHtml ? `<h4>Nearby</h4><div class="near">${nearbyHtml}</div>` : ""}
    ${barsHtml ? `<h4>What residents rate</h4>${barsHtml}` : ""}${reviewsHtml}
    ${amenFactsHtml || amenitiesHtml ? `<h4>Amenities (${society.amenities.length})</h4><div class="amen">${amenFactsHtml}${amenitiesHtml}</div>` : ""}
    ${descHtml}
    <div class="links">
      <a class="btnlink" href="${esc(society.gmaps)}" target="_blank" rel="noopener">Google Maps and reviews</a>
      <a class="btnlink" href="https://www.google.com/maps/dir/?api=1&destination=${society.lat},${society.lng}" target="_blank" rel="noopener">Directions</a>
      <a href="${esc(society.url)}" target="_blank" rel="noopener">Magicbricks page</a>
      ${society.brochure_url ? `<a href="${esc(society.brochure_url)}" target="_blank" rel="noopener">Brochure</a>` : ""}
      ${planLinksHtml}
    </div>
    <div class="fine">${society.rera_id ? `RERA ${esc(society.rera_id)} · ` : ""}${society.shape === "osm" ? "Buildings from OpenStreetMap" : society.shape === "osm-site" ? "Boundary from OpenStreetMap, towers drawn approximately" : "Approximate shape: towers drawn from the listed tower count"}</div>`;

  el("card").hidden = false;
  el("c-close").onclick = () => {
    stopTour();
    closeSociety();
  };
  el("c-star").onclick = () => {
    toggleInArray(savedIds, society.id);
    saveMyList();
    renderSocietyCard(society);
    renderResults();
  };

  if (!detailsCache) {
    loadDetails().then(() => {
      if (selectedId === society.id) renderSocietyCard(society);
    });
  }
}

let detailsPromise = null;
function loadDetails() {
  if (!detailsPromise) {
    detailsPromise = fetch(`/data/${cityId}-details.json`)
      .then((r) => r.json())
      .then((d) => (detailsCache = d))
      .catch(() => (detailsCache = {}));
  }
  return detailsPromise;
}

function renderSparkline(trend) {
  const values = trend.map((pt) => pt[1]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const w = 200;
  const h = 36;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * w},${h - 4 - ((v - min) / (max - min || 1)) * (h - 8)}`)
    .join(" ");
  const pct = ((values.at(-1) - values[0]) / values[0]) * 100;
  return `<div class="trend"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2"/></svg>
    <span class="fine">Average price per sq ft ${trend[0][0]} to ${trend.at(-1)[0]}: ₹${values[0].toLocaleString()} to ₹${values.at(-1).toLocaleString()} (${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%)</span></div>`;
}

function switchMobileTab(tab) {
  document.body.classList.toggle("m-society", tab === "society");
  document.body.classList.remove("m-collapsed");
  document.querySelectorAll("#mtabs [data-t]").forEach((btn) => {
    btn.classList.toggle("on", btn.dataset.t === tab);
  });
  el("mt-society").disabled = !selectedId && tab !== "society";
}

function setupMobileTabs() {
  document.querySelectorAll("#mtabs [data-t]").forEach((btn) => {
    btn.onclick = () => switchMobileTab(btn.dataset.t);
  });
  const toggleCollapse = () => {
    const collapsed = document.body.classList.toggle("m-collapsed");
    el("m-collapse").textContent = collapsed ? "⌃" : "⌄";
    el("btn-mhide").textContent = collapsed ? "Show panel" : "Hide panel";
  };
  el("m-collapse").onclick = toggleCollapse;
  el("btn-mhide").onclick = toggleCollapse;
}

function setupTiltHint() {
  if (storage.get("titlelock-tilt-seen", false)) return;
  const btn = el("ctl-tilt");
  btn.classList.add("pulse");
  btn.dataset.tip = "Flat map or 3D";
  const dismiss = () => {
    btn.classList.remove("pulse");
    storage.set("titlelock-tilt-seen", true);
  };
  btn.addEventListener("click", dismiss, { once: true });
  setTimeout(dismiss, 15000);
}

function saveMyList() {
  storage.set(`titlelock-list-${cityId}`, savedIds);
  if (filters.only) {
    filters.only = [...savedIds];
    applyFilters();
  }
}

function setupMyList() {
  el("f-only").onchange = () => {
    if (el("f-only").checked && !savedIds.length) {
      el("f-only").checked = false;
      showToast("Your list is empty. Star a society or paste names first.");
      return;
    }
    filters.only = el("f-only").checked ? [...savedIds] : null;
    applyFilters();
  };
  el("btn-paste").onclick = () => {
    el("paste").hidden = false;
    el("paste-result").textContent = "";
    el("paste-text").focus();
  };
  el("paste-cancel").onclick = () => (el("paste").hidden = true);
  el("paste-clear").onclick = () => {
    savedIds = [];
    saveMyList();
    filters.only = null;
    renderFilters();
    applyFilters();
    el("paste-result").textContent = "List cleared.";
  };
  el("paste-add").onclick = () => {
    const names = el("paste-text")
      .value.split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const added = [];
    const missed = [];
    for (const rawName of names) {
      const match = searchSocieties(cityData.societies, rawName, 1)[0];
      if (match) {
        if (!savedIds.includes(match.id)) savedIds.push(match.id);
        added.push(`${rawName} → ${match.name}`);
      } else {
        missed.push(rawName);
      }
    }
    saveMyList();
    filters.only = savedIds.length ? [...savedIds] : null;
    renderFilters();
    applyFilters();
    el("paste-result").innerHTML =
      `${added.length ? `<b>Added ${added.length}:</b> ${added.map(esc).join(" · ")}` : ""}${
        missed.length ? `<br><b>Not found:</b> ${missed.map(esc).join(", ")}` : ""
      }`;
    if (map && savedIds.length) {
      const list = savedIds.map((id) => societiesById.get(id));
      const bounds = list.reduce(
        (b, s) => b.extend([s.lng, s.lat]),
        new maplibregl.LngLatBounds([list[0].lng, list[0].lat], [list[0].lng, list[0].lat])
      );
      map.fitBounds(bounds, {
        padding: { top: 80, bottom: 80, left: isMobile ? 40 : 380, right: isMobile ? 40 : 460 },
        maxZoom: 15,
        bearing: 0,
      });
    }
  };
  el("btn-share").onclick = async () => {
    if (!savedIds.length) {
      showToast("Your list is empty.");
      return;
    }
    const shareUrl = `${location.origin}/?city=${cityId}&list=${savedIds.join(",")}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Link to your list copied.");
    } catch {
      prompt("Copy this link", shareUrl);
    }
  };
  if (params.get("list") && savedIds.length) {
    filters.only = [...savedIds];
  }
}

function showToast(msg) {
  el("toast").textContent = msg;
  el("toast").hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => (el("toast").hidden = true), 2600);
}

function exportResultsCsv() {
  const headers = [
    "name",
    "locality",
    "verdict",
    "type",
    filters.mode === "rent" ? "rent_from" : "price_from",
    "estimated",
    "for_sale",
    "for_rent",
    "titlelock_score",
    "resident_rating",
    "towers",
    "units",
    "nearest_park_m",
    "nearest_metro_m",
    "magicbricks_url",
    "google_maps_url",
    "titlelock_url",
  ];
  const csvCell = (val) =>
    val == null ? "" : /[",\n]/.test(String(val)) ? `"${String(val).replace(/"/g, '""')}"` : String(val);

  const rows = getMatchingSocieties().map((s) => {
    const p = getStartingPrice(s, filters.mode, filters.bhk);
    return [
      s.name,
      s.locality,
      statusById.get(s.id),
      s.kind,
      p?.value,
      p ? p.estimated : "",
      s.sale_count,
      s.rent_count,
      s.score,
      s.rating,
      s.towers,
      s.units,
      s.nearby?.park?.m,
      s.nearby?.metro?.m,
      s.url,
      s.gmaps,
      `${location.origin}/?city=${cityId}&open=${s.id}`,
    ];
  });

  const blob = new Blob([[headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\n")], {
    type: "text/csv",
  });
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(blob),
    download: `titlelock-${cityId}-results.csv`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
  showToast(`Downloaded ${rows.length} societies.`);
}

function setMapMode(mode) {
  mapMode = mode;
  document.body.dataset.base = mode;
  if (map?.getLayer?.("st-bg")) applyMapMode(map, mode);
  document.querySelectorAll("#layers button[data-mode]").forEach((btn) => {
    btn.classList.toggle("on", btn.dataset.mode === mode);
  });
  el("btn-theme").innerHTML = mode === "light" ? MOON_ICON : SUN_ICON;
  el("btn-theme").title = mode === "light" ? "Dark mode" : "Light mode";

  const nextParams = new URLSearchParams(location.search);
  if (mode === "light") nextParams.delete("map");
  else nextParams.set("map", mode);
  history.replaceState(null, "", nextParams.toString() ? `?${nextParams}` : location.pathname);
}

function setupMapControls() {
  el("ctl-in").onclick = () => map?.zoomIn();
  el("ctl-out").onclick = () => map?.zoomOut();
  el("ctl-tilt").onclick = () => {
    is3D = !is3D;
    el("ctl-tilt").textContent = is3D ? "2D" : "3D";
    map?.easeTo({ pitch: is3D ? 50 : 0, bearing: 0, duration: 800 });
  };
  el("ctl-home").onclick = () => {
    closeSociety();
    map?.flyTo({ ...HOME_VIEW, pitch: is3D ? HOME_VIEW.pitch : 0, duration: 2000 });
  };
  el("ctl-locate").onclick = () => {
    if (!navigator.geolocation) return;
    el("ctl-locate").classList.add("busy");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        el("ctl-locate").classList.remove("busy");
        const coords = [pos.coords.longitude, pos.coords.latitude];
        if (!userMarker) {
          const dot = document.createElement("div");
          dot.className = "you";
          userMarker = new maplibregl.Marker({ element: dot });
        }
        userMarker.setLngLat(coords).addTo(map);
        map.flyTo({ center: coords, zoom: 15, bearing: 0, duration: 2000 });
      },
      () => {
        el("ctl-locate").classList.remove("busy");
        showToast("Could not get your location.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  el("layers-btn").onclick = () => el("layers").classList.toggle("open");
  document.querySelectorAll("#layers button[data-mode]").forEach((btn) => {
    btn.onclick = () => {
      setMapMode(btn.dataset.mode);
      el("layers").classList.remove("open");
    };
  });
  el("btn-theme").onclick = () => setMapMode(mapMode === "light" ? "streets" : "light");

  for (const key of ["glow", "bounds", "labels"]) {
    const input = el(`hl-${key}`);
    input.checked = highlights[key];
    input.onchange = () => {
      highlights[key] = input.checked;
      storage.set("titlelock-highlights", highlights);
      if (map) applyHighlights(map, highlights);
    };
  }

  setMapMode(mapMode);
}

function setupOnboarding() {
  const pages = [
    [
      "Start with what you cannot live without",
      "Set your budget and home size. Then set the smallest bedroom you can live with, by area in gaj or sq ft, and what you want nearby, like a park within 500 m.",
    ],
    [
      "How to read the map",
      '<span class="lg match"></span> Verified: every bedroom read from builder plans and passes.<br><span class="lg likely"></span> Likely: the rooms read so far pass.<br><span class="lg probable"></span> Probably fits: plans not read yet, estimated from unit size.<br><span class="lg unknown"></span> Not checked yet: no room data, so neither pass nor fail.',
    ],
  ];

  let step = 0;
  const renderStep = () => {
    el("ob-steps").innerHTML = pages.map((_, i) => `<i class="${i === step ? "on" : ""}"></i>`).join("");
    el("ob-body").innerHTML = `<h3>${pages[step][0]}</h3><p>${pages[step][1]}</p>`;
    el("ob-back").hidden = step === 0;
    el("ob-next").textContent = step === pages.length - 1 ? "Start exploring" : "Next";
  };
  const closeModal = () => {
    el("onboard").hidden = true;
    storage.set("titlelock-onboarded", true);
  };

  el("ob-next").onclick = () => (step === pages.length - 1 ? closeModal() : (step++, renderStep()));
  el("ob-back").onclick = () => {
    step = Math.max(0, step - 1);
    renderStep();
  };
  el("ob-skip").onclick = closeModal;
  el("btn-guide").onclick = () => {
    step = 0;
    renderStep();
    el("onboard").hidden = false;
  };

  if (
    !storage.get("titlelock-onboarded", false) &&
    !params.has("nointro") &&
    !params.has("open")
  ) {
    renderStep();
    el("onboard").hidden = false;
  }
}

function setupSearchBox() {
  const input = el("q");
  const listEl = el("q-results");
  let visibleMatches = [];
  let activeIdx = -1;

  const hideDropdown = () => {
    listEl.hidden = true;
    activeIdx = -1;
  };

  const renderDropdown = () => {
    const allMatches = searchSocieties(cityData.societies, input.value, 400);
    visibleMatches = allMatches.slice(0, 8);
    if (!visibleMatches.length) {
      listEl.innerHTML = input.value.trim() ? '<li class="empty">No society by that name</li>' : "";
      listEl.hidden = !input.value.trim();
      return;
    }

    const items = visibleMatches.map((s, idx) => {
      const li = document.createElement("li");
      li.className = idx === activeIdx ? "on" : "";
      li.innerHTML = `<span>${esc(s.name)}</span><span class="tag ${statusById.get(s.id)}">${esc(s.locality || "")}${s.verified ? " · verified" : ""}</span><button class="iconbtn star ${savedIds.includes(s.id) ? "on" : ""}" title="Add to my list">${savedIds.includes(s.id) ? "★" : "☆"}</button>`;
      li.onmousedown = (e) => {
        e.preventDefault();
        if (e.target.closest(".star")) {
          toggleInArray(savedIds, s.id);
          saveMyList();
          renderResults();
          renderDropdown();
          return;
        }
        pickSociety(s);
      };
      return li;
    });

    if (allMatches.length > 1) {
      const showAllLi = document.createElement("li");
      showAllLi.className = "showall";
      showAllLi.innerHTML = `<span>Show all ${allMatches.length} matching "${esc(input.value.trim())}" on the map</span>`;
      showAllLi.onmousedown = (e) => {
        e.preventDefault();
        applyQueryFilter(input.value.trim());
        hideDropdown();
        input.blur();
      };
      items.unshift(showAllLi);
    }

    listEl.replaceChildren(...items);
    listEl.hidden = false;
  };

  const pickSociety = (s) => {
    stopTour();
    input.value = s.name;
    hideDropdown();
    input.blur();
    if (isMobile) window.scrollTo(0, 0);
    openSociety(s.id);
  };

  input.oninput = () => {
    activeIdx = -1;
    renderDropdown();
  };
  input.onfocus = renderDropdown;
  input.onblur = hideDropdown;
  input.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!visibleMatches.length) return;
      activeIdx = (activeIdx + (e.key === "ArrowDown" ? 1 : -1) + visibleMatches.length) % visibleMatches.length;
      renderDropdown();
    } else if (e.key === "Enter" && visibleMatches.length) {
      pickSociety(visibleMatches[Math.max(0, activeIdx)]);
    } else if (e.key === "Escape") {
      hideDropdown();
      input.blur();
    }
  };

  addEventListener("keydown", (e) => {
    if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) {
      e.preventDefault();
      input.focus();
    }
  });
}

function applyQueryFilter(query) {
  filters.q = query;
  el("q-pill").hidden = !query;
  el("q-pill").innerHTML = query
    ? `Showing names matching "<b>${esc(query)}</b>" <button class="iconbtn" aria-label="Clear">×</button>`
    : "";
  el("q-pill").querySelector("button")?.addEventListener("click", () => {
    el("q").value = "";
    applyQueryFilter("");
  });
  applyFilters();

  if (query && map) {
    const matched = cityData.societies.filter((s) => statusById.get(s.id) !== "no");
    if (matched.length) {
      const bounds = matched.reduce(
        (b, s) => b.extend([s.lng, s.lat]),
        new maplibregl.LngLatBounds([matched[0].lng, matched[0].lat], [matched[0].lng, matched[0].lat])
      );
      map.fitBounds(bounds, {
        padding: { top: 80, bottom: 80, left: isMobile ? 40 : 380, right: isMobile ? 40 : 460 },
        maxZoom: 15,
        bearing: 0,
      });
    }
  }
}

let isTouring = false;

function stopTour() {
  if (!isTouring) return;
  isTouring = false;
  clearTimeout(tourTimer);
  map?.stop();
  el("btn-tour").textContent = "Tour";
  el("btn-tour").classList.remove("live");
}

function toggleTour() {
  if (isTouring) {
    stopTour();
    return;
  }
  const topMatches = getMatchingSocieties().slice(0, 10);
  if (!topMatches.length) {
    showToast("No matches to tour. Loosen your filters.");
    return;
  }
  isTouring = true;
  el("btn-tour").textContent = "Stop tour";
  el("btn-tour").classList.add("live");
  let idx = 0;
  const nextStop = () => {
    if (!isTouring) return;
    if (idx >= topMatches.length) {
      stopTour();
      closeSociety();
      map.flyTo({ ...HOME_VIEW, pitch: is3D ? HOME_VIEW.pitch : 0, duration: 4000 });
      return;
    }
    openSociety(topMatches[idx++].id);
    tourTimer = setTimeout(nextStop, 7000);
  };
  nextStop();
}

addEventListener("keydown", (e) => {
  if (e.key === "Escape") stopTour();
});

init().catch((err) => {
  console.error(err);
  document.title = `ERR ${err.message}`;
});
