export function openLinkedSpot(hash, features, available, open) {
  const match = /^#punct-(\d+)$/.exec(hash);
  if (!match) return "none";
  const feature = features.find(f => String(f.properties.id) === match[1]);
  if (!feature) return "not-found";
  if (!available) return "unavailable";
  open(feature.properties);
  return "opened";
}