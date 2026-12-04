// Texte în română. Aceleași chei ca în en.ts (TypeScript verifică).
import type { Messages } from './en'

const ro: Messages = {
    language: { en: 'English', ro: 'Română' },
    common: {
        loading: 'Se încarcă…',
        apiUnreachable: 'Serverul nu răspunde. Backend-ul este pornit?',
        error: 'A apărut o eroare: {{message}}',
    },
    safety: {
        promising: 'Promițător',
        caution: 'Atenție – verifică',
        unsafe: 'Nesigur',
    },
    difficulty: {
        1: 'Începător',
        2: 'Intermediar',
        3: 'Avansat',
        4: 'Expert',
        5: 'Extrem',
    },
    severity: {
        danger: 'Pericol',
        warning: 'Atenție',
        info: 'Notă',
    },
    seabed: {
        sand: 'Nisip',
        sand_posidonia: 'Nisip și Posidonia',
        posidonia: 'Posidonia',
        cymodocea_sand: 'Cymodocea pe nisip',
        rock_algae: 'Stâncă cu alge',
        rock_algae_posidonia: 'Stâncă cu alge și Posidonia',
        other: 'Alt tip',
        unmapped: 'Necartografiat',
    },
    bottom: {
        unknown: 'Necunoscut',
        bright_sand_shallow: 'Fund de nisip luminos (puțin adânc)',
        visible: 'Fund vizibil',
        optically_deep: 'Optic adânc (fundul nu se vede)',
        dark_visible: 'Fund întunecat vizibil (stâncă sau Posidonia)',
    },
    exit: {
        low_rock: 'Stâncă joasă',
        flat_shore: 'Mal jos, aproape plat (plajă sau platformă)',
        none: 'Nicio ieșire găsită',
    },
    exposure: {
        sheltered: 'Adăpostit',
        moderate: 'Expunere moderată',
        exposed: 'Expus la valuri',
    },
    issues: {
        needs_run_up: 'Trebuie sărit cu elan: apa e la ~{{horizontal_m, number}} m pe orizontală (pistă de {{run_up_m, number}} m)',
        exit_swim: 'Ieșirea din apă e la ~{{distance_m, number}} m de înot',
        water_far_base_hazard: 'Apa e la {{horizontal_m, number}} m pe orizontală (prag sau stânci la bază)',
        water_far: 'Apa e la {{horizontal_m, number}} m pe orizontală',
        no_run_up: 'Nu există loc de elan (pistă de {{run_up_m, number}} m) pentru a ajunge la apă',
        ledge_to_clear: 'Pervaz de depășit la ~{{height_m, number}} m, lat de {{width_m, number}} m',
        rocky_seabed: 'Fund stâncos în zona de intrare ({{rock_pct, number}}%, harta bionomică GOIB)',
        crevasse_behind: 'Crăpătură sau hău imediat în spatele buzei (acces și desprindere dificile)',
        rocks_at_entry: 'Stânci ieșite din apă în zona de intrare ({{area_m2, number}} m²)',
        possible_rocks_at_entry: 'Posibile stânci în zona de intrare ({{area_m2, number}} m²)',
        too_shallow: 'Prea puțin adânc: ~{{depth_m, number}} m (estimare prudentă), necesari {{required_m, number}} m',
        depth_borderline: 'Adâncime la limită: ~{{depth_m, number}} m (estimare prudentă), necesari {{required_m, number}} m',
        bottom_visible: 'Fundul se vede din satelit (adâncimea trebuie verificată)',
        dark_bottom: 'Fund stâncos sau întunecat vizibil (adâncimea nu se poate măsura din satelit)',
        no_water_observation: 'Nicio observație clară a apei din satelit (umbră sau nori)',
        surface_rocks: 'Stânci la suprafață în zona de intrare, ortofoto 25 cm ({{area_m2, number}} m²)',
        possible_surface_rocks: 'Posibile stânci la suprafață în zona de intrare, ortofoto ({{area_m2, number}} m²)',
        rock_shelf_at_base: 'Prag de stâncă la baza peretelui de depășit, ortofoto ({{area_m2, number}} m²)',
        possible_submerged_rocks: 'Posibile roci sub apă pe fund luminos (ortofoto, {{area_m2, number}} m²)',
        breaking_waves: 'Valuri sparte la bază în ortofoto ({{foam_pct, number}}% spumă)',
        frequent_foam: 'Spumă sau valuri în {{images_pct, number}}% din imaginile satelitare',
        floating_algae: 'Alge sau obiecte plutitoare observate',
        turbid_water: 'Apă tulbure ({{turbidity_fnu, number}} FNU)',
        long_swim_to_exit: 'Înot lung până la ieșire (~{{distance_m, number}} m)',
        no_exit_found: 'Nicio ieșire din apă găsită în zona analizată',
    },
}

export default ro
