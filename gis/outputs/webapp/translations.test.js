const assert = require("assert");
global.window = {};
require("./spots.js");
require("./translations.js");
const translate = window.translateSpotText;
const fields = ["safety_txt", "difficulty_txt", "issues", "bottom_txt", "seabed_txt", "exit_type", "exposure_txt", "access_txt"];
const unchanged = new Set(["Expert", "-", "Posidonia"]);
const before = JSON.stringify(window.SPOTS);
for (const { properties: p } of window.SPOTS.features) {
  for (const field of fields) {
    for (const value of (field === "issues" ? (p[field] || "").split("; ") : [p[field]])) {
      if (value == null || value === "") continue;
      const result = translate(field, value);
      assert(result !== value || unchanged.has(value), `${field}: untranslated ${value}`);
      assert.deepStrictEqual(result.match(/\d+(?:\.\d+)?/g), value.match(/\d+(?:\.\d+)?/g), `${field}: numbers changed in ${value}`);
    }
  }
}
assert.strictEqual(JSON.stringify(window.SPOTS), before);
assert.strictEqual(translate("issues", "adancime (conservator) ~0 m < 6 m necesari"), "depth (conservative) ~0 m < 6 m required");
assert.strictEqual(translate("open_sector", "NE-SSV"), "NE-SSW");
assert.strictEqual(translate("issues", "malul de iesire atinge marginea zonei analizate; iesirea reala poate fi mai departe decat arata traseul"),
  "the exit shore reaches the edge of the analysed area; the real exit may be farther than the route shows");
assert.strictEqual(translate("open_sector", "inchis"), "closed");
assert.strictEqual(translate("issues", "unknown warning 12 m"), "unknown warning 12 m");
assert.strictEqual(translate("place_name", "nisip"), "nisip");
assert.strictEqual(translate("safety_txt", null), null);
console.log(`Translations verified for ${window.SPOTS.features.length} spots.`);