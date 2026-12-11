(function (root) {
  const entries = {
    difficulty_txt: [ ["Extrem", "Extreme"], ["Expert", "Expert"], ["Avansat", "Advanced"], ["Intermediar", "Intermediate"], ["Incepator", "Beginner"] ],
    safety_txt: [ ["Nesigur", "Unsafe"], ["Atentie - verifica", "Caution - check"], ["Promitator", "Promising"] ],
    bottom_txt: [ ["fund de nisip luminos (putin adanc)", "bright sandy bottom (shallow)"], ["fund vizibil", "bottom visible"], ["necunoscut", "unknown"], ["optic adanc (fundul nu se vede)", "optically deep (bottom not visible)"], ["fund intunecat vizibil (stanca/Posidonia)", "dark bottom visible (rock/Posidonia)"] ],
    seabed_txt: [ ["nisip", "sand"], ["stanca cu alge", "rock with algae"], ["stanca cu alge + Posidonia", "rock with algae + Posidonia"], ["nisip + Posidonia", "sand + Posidonia"], ["Posidonia", "Posidonia"], ["Cymodocea pe nisip", "Cymodocea on sand"], ["alt tip", "other type"], ["necartografiat", "not mapped"] ],
    exit_type: [ ["stanca joasa", "low rock"], ["mal jos, aproape plat (plaja / platforma)", "low, nearly flat shore (beach / platform)"], ["nicio iesire gasita in zona LiDAR", "no exit found in the LiDAR area"] ],
    issues: [
      ["fund stancos/intunecat vizibil (adancime nemasurabila din satelit)", "rocky/dark bottom visible (depth cannot be measured from satellite)"],
      ["stanci emerse in zona de intrare (# m2)", "exposed rocks in the entry area (# m2)"],
      ["adancime (conservator) ~# m < # m necesari", "depth (conservative) ~# m < # m required"],
      ["iesirea din apa e la ~# m de inot", "water exit is ~# m away by swimming"],
      ["fund stancos in zona de intrare (#%, harta bionomica GOIB)", "rocky bottom in the entry area (#%, GOIB bionomic map)"],
      ["posibile stanci in zona de intrare (# m2)", "possible rocks in the entry area (# m2)"],
      ["inot lung pana la iesire (~# m)", "long swim to the exit (~# m)"],
      ["stanci la suprafata in zona de intrare, ortofoto # cm (# m2)", "rocks at the surface in the entry area, # cm orthophoto (# m2)"],
      ["crapatura/hau imediat in spatele buzei (acces si desprindere dificile)", "crevice/chasm immediately behind the edge (difficult access and takeoff)"],
      ["prag de stanca la baza peretelui in ortofoto (# m2) - trebuie depasit", "rock ledge at the base of the wall in the orthophoto (# m2) - must be cleared"],
      ["valuri sparte la baza in ortofoto (#% spuma)", "breaking waves at the base in the orthophoto (#% foam)"],
      ["nu exista loc de elan (pista # m) pentru a ajunge la apa", "not enough room for a run-up (runway # m) to reach the water"],
      ["apa la # m pe orizontala", "water # m away horizontally"],
      ["trebuie sarit cu elan ~# m pe orizontala (pista # m)", "a running jump of ~# m horizontally is required (runway # m)"],
      ["fara observatie valida a apei (umbra/nori)", "no valid water observation (shadow/clouds)"],
      ["posibile stanci la suprafata in zona de intrare, ortofoto (# m2)", "possible rocks at the surface in the entry area, orthophoto (# m2)"],
      ["apa tulbure (# FNU)", "turbid water (# FNU)"],
      ["adancime (conservator) ~# m, la limita (# m necesari)", "depth (conservative) ~# m, borderline (# m required)"],
      ["posibile roci submerse pe fund luminos (ortofoto, # m2)", "possible submerged rocks on a bright bottom (orthophoto, # m2)"],
      ["apa la # m pe orizontala (prag/stanci la baza)", "water # m away horizontally (ledge/rocks at the base)"],
      ["pervaz la ~# m, # m lat, de depasit", "ledge at ~# m, # m wide, must be cleared"],
      ["nicio iesire din apa gasita in zona analizata", "no water exit found in the analysed area"],
      ["nicio iesire in zona analizata; iesirea poate fi mai departe, dincolo de marginea zonei analizate", "no exit in the analysed area; the exit may be farther, beyond the edge of the analysed area"],
      ["malul de iesire atinge marginea zonei analizate; iesirea reala poate fi mai departe decat arata traseul", "the exit shore reaches the edge of the analysed area; the real exit may be farther than the route shows"]
    ],
    exposure_txt: [ ["expunere moderata; vara #% din zile calme", "moderate exposure; #% of summer days calm"], ["expus la valuri; vara #% din zile calme", "exposed to waves; #% of summer days calm"], ["adapostit; vara #% din zile calme", "sheltered; #% of summer days calm"] ],
    access_txt: [ ["poteca langa punct; traseu de la parcare necunoscut (poteci OSM neconectate)", "path near the spot; route from parking unknown (OSM paths disconnected)"], ["poteca langa punct; ~# km de la parcare (~# min)", "path near the spot; ~# km from parking (~# min)"], ["cea mai apropiata poteca la ~# m; ~# km de la parcare (~# min)", "nearest path ~# m away; ~# km from parking (~# min)"], ["cea mai apropiata poteca la ~# m; traseu de la parcare necunoscut (poteci OSM neconectate)", "nearest path ~# m away; route from parking unknown (OSM paths disconnected)"] ]
  };
  const patterns = Object.fromEntries(Object.entries(entries).map(([field, pairs]) => [field, pairs.map(([source, target]) => [
    new RegExp("^" + source.split("#").map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(\\d+(?:\\.\\d+)?)") + "$"), target
  ])]));
  function translate(field, value) {
    if (value == null) return value;
    if (field === "open_sector") return value === "inchis" ? "closed" : value.replace(/SSV/g, "SSW");
    for (const [pattern, target] of patterns[field] || []) {
      const match = pattern.exec(value);
      if (match) { let i = 1; return target.replace(/#/g, () => match[i++]); }
    }
    return value;
  }
  root.translateSpotText = translate;
})(typeof window !== "undefined" ? window : globalThis);