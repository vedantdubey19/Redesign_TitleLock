export function findParcels(parcels, query, recent) {
  const term = query.trim().toLowerCase();
  if (!term) {
    const byId = new Map(parcels.map(parcel => [parcel.ulpin, parcel]));
    return recent.map(id => byId.get(id)).filter(Boolean);
  }
  return parcels.filter(parcel =>
    [parcel.ulpin, parcel.locality, parcel.survey_number, ...parcel.owners.map(owner => owner.name)]
      .some(value => value?.toLowerCase().includes(term))
  ).sort((a, b) => a.locality.localeCompare(b.locality, "en", { numeric: true }));
}

export function recentParcels(userId) {
  try {
    const ids = JSON.parse(sessionStorage.getItem("registrar:parcels:" + userId));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

export function rememberParcel(userId, ulpin) {
  const ids = [ulpin, ...recentParcels(userId).filter(id => id !== ulpin)];
  try {
    sessionStorage.setItem("registrar:parcels:" + userId, JSON.stringify(ids.slice(0, 10)));
  } catch {
    // Searching still works when browser storage is disabled.
  }
}
