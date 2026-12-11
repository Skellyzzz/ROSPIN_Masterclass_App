// Where the 3D tiles of an area are: META.areas[area].tiles from export_app.py (areas.json -> tiles_url), a path
// next to index.html ("tiles/porto_cristo/") or a URL on another server. Without it: "tiles/" (east_coast).
export function tilesBase(meta, area) {
  const a = (meta && meta.areas && meta.areas[area]) || {};
  return typeof a.tiles === "string" && a.tiles ? a.tiles : "tiles/";
}
