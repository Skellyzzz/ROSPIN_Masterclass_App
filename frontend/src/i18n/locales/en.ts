// English texts. Keys for API codes match backend/scripts/import_spots.py (ISSUE_CODES, SEABED_CODES, ...).
// {{name, number}} is filled from the issue's values and formatted for the language (5.4 / 5,4).
// ro.ts must have exactly the same keys: TypeScript checks it.

const en = {
    language: { en: 'English', ro: 'Română' },
    common: {
        loading: 'Loading…',
        apiUnreachable: 'Cannot reach the server. Is the backend running?',
        error: 'Something went wrong: {{message}}',
    },
    safety: {
        promising: 'Promising',
        caution: 'Caution – check',
        unsafe: 'Unsafe',
    },
    difficulty: {
        1: 'Beginner',
        2: 'Intermediate',
        3: 'Advanced',
        4: 'Expert',
        5: 'Extreme',
    },
    severity: {
        danger: 'Danger',
        warning: 'Warning',
        info: 'Note',
    },
    seabed: {
        sand: 'Sand',
        sand_posidonia: 'Sand and Posidonia',
        posidonia: 'Posidonia',
        cymodocea_sand: 'Cymodocea on sand',
        rock_algae: 'Rock with algae',
        rock_algae_posidonia: 'Rock with algae and Posidonia',
        other: 'Other',
        unmapped: 'Not mapped',
    },
    bottom: {
        unknown: 'Unknown',
        bright_sand_shallow: 'Bright sandy bottom (shallow)',
        visible: 'Bottom visible',
        optically_deep: 'Optically deep (bottom not visible)',
        dark_visible: 'Dark bottom visible (rock or Posidonia)',
    },
    exit: {
        low_rock: 'Low rock',
        flat_shore: 'Low, almost flat shore (beach or platform)',
        none: 'No way out found',
    },
    exposure: {
        sheltered: 'Sheltered',
        moderate: 'Moderately exposed',
        exposed: 'Exposed to waves',
    },
    issues: {
        needs_run_up: 'You need a run-up: the water is about {{horizontal_m, number}} m out ({{run_up_m, number}} m of run-up space)',
        exit_swim: 'The way out of the water is a swim of about {{distance_m, number}} m',
        water_far_base_hazard: 'The water is {{horizontal_m, number}} m out horizontally (ledge or rocks at the base)',
        water_far: 'The water is {{horizontal_m, number}} m out horizontally',
        no_run_up: 'No room for a run-up ({{run_up_m, number}} m) to reach the water',
        ledge_to_clear: 'A ledge to clear about {{height_m, number}} m down, {{width_m, number}} m wide',
        rocky_seabed: 'Rocky seabed at the entry ({{rock_pct, number}}%, Balearic habitat map)',
        crevasse_behind: 'A crack or drop right behind the edge (hard to reach and take off)',
        rocks_at_entry: 'Rocks above the water at the entry ({{area_m2, number}} m²)',
        possible_rocks_at_entry: 'Possible rocks at the entry ({{area_m2, number}} m²)',
        too_shallow: 'Too shallow: about {{depth_m, number}} m (cautious estimate), {{required_m, number}} m needed',
        depth_borderline: 'Borderline depth: about {{depth_m, number}} m (cautious estimate), {{required_m, number}} m needed',
        bottom_visible: 'The bottom is visible from the satellite (check the depth)',
        dark_bottom: 'Dark or rocky bottom visible (depth cannot be measured from the satellite)',
        no_water_observation: 'No clear satellite view of the water (shadow or clouds)',
        surface_rocks: 'Rocks at the surface at the entry, 25 cm aerial photo ({{area_m2, number}} m²)',
        possible_surface_rocks: 'Possible rocks at the surface at the entry, aerial photo ({{area_m2, number}} m²)',
        rock_shelf_at_base: 'A rock shelf at the foot of the cliff to clear, aerial photo ({{area_m2, number}} m²)',
        possible_submerged_rocks: 'Possible underwater rocks on a bright bottom (aerial photo, {{area_m2, number}} m²)',
        breaking_waves: 'Breaking waves at the base in the aerial photo ({{foam_pct, number}}% foam)',
        frequent_foam: 'Foam or waves in {{images_pct, number}}% of satellite images',
        floating_algae: 'Algae or floating objects seen',
        turbid_water: 'Murky water ({{turbidity_fnu, number}} FNU)',
        long_swim_to_exit: 'Long swim to the way out (about {{distance_m, number}} m)',
        no_exit_found: 'No way out of the water found in the analysed area',
    },
}

export type Messages = typeof en
export default en
