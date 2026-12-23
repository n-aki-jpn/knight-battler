import { BOSS_DRAW_HEIGHT, ENEMY_DRAW_HEIGHT, HERO_DRAW_HEIGHT } from './types';

import { PLAYER_COLOR_PALETTE } from './types';

export type AssetId =
  | 'ray_idle'
  | 'ray_jump'
  | 'axel_idle'
  | 'axel_jump'
  | 'iris_idle'
  | 'iris_jump'
  | 'kai_idle'
  | 'aegis_idle'
  | 'luna_idle'
  | 'trooper'
  | 'drone'
  | 'boss_titan'
  | 'boss_valkyrie'
  | 'boss_griffon'
  | 'boss_hydra'
  | 'boss_phantom_grav'
  | 'boss_phoenix'
  | 'boss_leviathan'
  | 'boss_shogun'
  | 'boss_omega'
  | 'cyber_city_bg'
  | 'hangar_select_bg';

export type AssetCategory = 'hero' | 'enemy' | 'bg';
export type AssetStatus = 'loading' | 'loaded' | 'fallback';

export interface AssetMeta {
  id: AssetId;
  label: string;
  category: AssetCategory;
  url: string;
  targetHeight: number;
  chromaKey: boolean;
  status: AssetStatus;
  tolerance: number;
  naturalWidth: number;
  naturalHeight: number;
  croppedWidth: number;
  croppedHeight: number;
  prompt: string;
  /** When true, starts in procedural fallback without fetching (prevents 404 until user drops in PNG) */
  skipInitialFetch?: boolean;
}

interface InternalAssetEntry {
  meta: AssetMeta;
  sourceImage: HTMLImageElement | null;
  processedCanvas: HTMLCanvasElement | null;
  bgCanvas: HTMLCanvasElement | null;
}

export const ASSET_REGISTRY: ReadonlyArray<Omit<AssetMeta, 'status' | 'naturalWidth' | 'naturalHeight' | 'croppedWidth' | 'croppedHeight'>> = [
  {
    id: 'ray_idle',
    label: 'RAY (Gunblade Hero)',
    category: 'hero',
    url: '/assets/heroes/ray_idle.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool cute stylized chibi-heroic young male action hero in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, bold dark midnight-blue spiky 3D hair, big bright cyan eyes, compact sleek navy-and-silver futuristic combat coat with flowing split coattails, chunky armored left gauntlet with glowing cyan lines, oversized sturdy tactical boots. Full body facing right in a dynamic 3/4 side-profile side-scrolling combat stance, holding a bold oversized glowing cyan magitek gunblade forward to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'ray_jump',
    label: 'RAY (Jump Pose)',
    category: 'hero',
    url: '/assets/heroes/ray_jump.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool cute stylized chibi-heroic young male action hero in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, bold dark midnight-blue spiky 3D hair, big bright cyan eyes, compact sleek navy-and-silver futuristic combat coat with split coattails billowing dramatically behind and below, chunky armored gauntlet with glowing cyan lines, oversized sturdy tactical boots. Dynamic MID-AIR JUMPING POSE facing right in 3/4 side-profile: front knee bent and tucked high, back leg trailing downward in mid-air, holding an oversized glowing cyan magitek gunblade angled ready for an aerial slash. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'axel_idle',
    label: 'AXEL (Buster Hero)',
    category: 'hero',
    url: '/assets/heroes/axel_idle.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool stylized chibi-heroic young male action hero in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, bold layered silver-white 3D hair, sharp bright crimson eyes, compact white-and-black futuristic trench coat with bright blue inner lining, chunky silver armor pads, oversized sturdy sci-fi boots with cyan soles. Full body facing right in a dynamic 3/4 side-profile side-scrolling combat stance, aiming an oversized sleek glowing cyan energy buster cannon integrated onto his forward arm straight to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'axel_jump',
    label: 'AXEL (Jump Pose)',
    category: 'hero',
    url: '/assets/heroes/axel_jump.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool stylized chibi-heroic young male action hero in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, bold layered silver-white 3D hair, sharp bright crimson eyes, compact white-and-black futuristic trench coat with bright blue inner lining flaring dramatically in mid-air, chunky silver armor pads, oversized sturdy sci-fi boots with cyan soles. Classic Mega Man X MID-AIR JUMPING POSE facing right in 3/4 side-profile: front knee bent up high, back leg angled downward in mid-air, aiming an oversized glowing cyan arm-mounted energy buster cannon forward to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'iris_idle',
    label: 'IRIS (Dual Gunner)',
    category: 'hero',
    url: '/assets/heroes/iris_idle.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool adorable stylized chibi-heroic young female action hero in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, glossy flowing long black 3D hair, big bright golden eyes, compact monochrome white-and-black cropped futuristic combat jacket with flowing ribbon coattails, oversized tactical boots with glowing cyan accents. Full body facing right in an agile 3/4 side-profile side-scrolling combat stance, aiming two chunky futuristic energy handguns crackling with azure plasma energy forward to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'iris_jump',
    label: 'IRIS (Jump Pose)',
    category: 'hero',
    url: '/assets/heroes/iris_jump.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool adorable stylized chibi-heroic young female action hero in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, glossy flowing long black 3D hair sweeping upward and back in the wind, big bright golden eyes, compact monochrome white-and-black cropped futuristic combat jacket with flowing ribbon coattails, oversized tactical boots with glowing cyan accents. Agile acrobatic MID-AIR JUMPING POSE facing right in 3/4 side-profile: one knee tucked up high and the other leg angled back dynamically in mid-air, aiming two chunky futuristic energy handguns crackling with azure plasma energy forward. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'trooper',
    label: 'Mecha Trooper (Enemy A)',
    category: 'enemy',
    url: '/assets/enemies/trooper.png',
    targetHeight: ENEMY_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a menacing yet compact stylized chibi-mecha sci-fi enemy trooper in Japanese 3D action game aesthetic (Mega Man 11 and Super Smash Bros. compact 3D battle model style), pure 3D PBR metallic shaders with NO 2D outlines. Compact 3-head-tall chunky silhouette with an oversized armored helmet, bright glowing red visor, heavy dark gunmetal and crimson red shoulder pads and boots, wielding a chunky oversized sci-fi pulse rifle. Facing left in a 3/4 side-profile combat stance. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'drone',
    label: 'Security Drone (Enemy B)',
    category: 'enemy',
    url: '/assets/enemies/drone.png',
    targetHeight: 42,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'In-game 3D model render of a sleek hovering sci-fi security combat drone in stylized Japanese 3D action game aesthetic, angular crimson red and dark titanium shell, single glowing red optic sensor eye, twin blue thruster vents underneath, facing left. Pure 3D PBR metallic shading with NO 2D outlines. Isolated on a solid pure bright green (#00FF00) background with no shadows.',
  },
  {
    id: 'boss_titan',
    label: 'Crimson Titan (Boss)',
    category: 'enemy',
    url: '/assets/enemies/boss_titan.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a chunky super-deformed chibi armored crimson guardian beetle-golem boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy, Kirby, and Mega Man 11 compact 3D boss style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact stout 2.5-head-tall rounded toy-like silhouette (NOT a realistic Gundam or complex robot), oversized glossy crimson-red shell carapace with smooth dark gunmetal trim, big expressive fierce glowing amber visor-eyes, stubby powerful spider-golem legs, chunky pop-up shoulder missile pods and stubby twin energy blasters. Facing left in a playful yet menacing battle stance. Strong 3D specular highlights and bright rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_valkyrie',
    label: 'Frost Valkyrie (Boss)',
    category: 'enemy',
    url: '/assets/enemies/valkyrie.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool adorable super-deformed chibi Ice Valkyrie boss girl in stylized Japanese 3D action game aesthetic (World of Final Fantasy, Mega Man 11, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact 3-head-tall chibi anime proportions with a large expressive anime face (NOT a robot or mecha), flowing frosty silver-white 3D hair, fierce bright icy-blue anime eyes, winged crystal tiara, stylish glacier-blue and snow-white fur-trimmed valkyrie battle dress and cape with sleek crystal ornaments, oversized boots, floating translucent ice-crystal wing feathers behind her, holding a chunky glowing frost halberd. Facing left in a confident floating aerial combat pose. Strong 3D specular highlights and icy cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_griffon',
    label: 'Volt Griffon (Boss)',
    category: 'enemy',
    url: '/assets/enemies/griffon.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D creature model render of a fierce cute super-deformed chibi Thunder Griffon elemental beast boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy Mirage, Monster Hunter Stories, and Pokemon 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact 2.5-head-tall fluffy stylized mythical beast proportions (organic fantasy creature with light glowing energy accents, NOT a metal robot or mecha), big expressive eagle-griffon head, spiky electric-yellow feather crest, big fierce glowing golden anime eyes, chunky cobalt-blue feathered body and lion paws, oversized crackling golden lightning-bolt wings and chunky thunder talons. Facing left in a dynamic hovering pounce pose. Strong 3D specular highlights and electric-gold rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_hydra',
    label: 'Acid Hydra (Boss)',
    category: 'enemy',
    url: '/assets/enemies/hydra.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D creature model render of a mischievous menacing super-deformed chibi three-headed Acid Dragon Hydra monster boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy Mirage, Dragon Quest, and Kirby 3D boss style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact chunky stylized fantasy monster proportions (organic chibi dragon-slime creature, NOT a mechanical robot), three oversized expressive cute-fierce chibi dragon heads with big glowing amber-gold anime eyes and little fangs, smooth glossy deep slate-teal and dark violet scales (NO bright green #00FF00 on its body), glowing translucent toxic amber-yellow acid sacs along its neck, stout coiled body with stubby clawed feet. Facing left in a lively coiled battle pose. Strong 3D specular highlights and bright rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_phantom_grav',
    label: 'Grav Phantom (Boss)',
    category: 'enemy',
    url: '/assets/enemies/phantom_grav.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a mysterious cute-eerie super-deformed chibi Cosmic Phantom Jester-Mage boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy, Kirby Marx/Magolor, and Super Smash Bros. compact 3D boss style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact 2.5-head-tall floating magical phantom character (NOT a robot or mecha), wearing an oversized pointed dark-indigo starry hood and billowing galaxy-lined mage cloak, huge mischievous glowing violet anime eyes peeking out of the dark shadowed hood, oversized floating white-and-violet gloved hands, chunky glowing lavender gravity rings orbiting a swirling miniature star-core around its body. Facing left in a playful eerie levitating pose. Strong 3D specular highlights and violet rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_phoenix',
    label: 'Solar Phoenix (Boss)',
    category: 'enemy',
    url: '/assets/enemies/phoenix.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D creature model render of a radiant adorable-fierce super-deformed chibi Solar Firebird Phoenix boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy Mirage, Pokemon, and Kirby 3D boss style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact chunky stylized mythical flame bird proportions (lush organic elemental bird, NOT a mechanical robot), big proud expressive avian head with a tiny ornate golden sun-crown, big fierce fiery-orange anime eyes, round fluffy white-and-gold chest plumage, lush oversized stylized translucent golden-orange and vermilion flame-feather wings and sweeping tail plumes. Facing left in a heroic soaring pose. Strong 3D specular highlights and warm golden rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_leviathan',
    label: 'Abyss Leviathan (Boss)',
    category: 'enemy',
    url: '/assets/enemies/leviathan.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D creature model render of a majestic cute-fierce super-deformed chibi Deep-Sea Leviathan Water Dragon boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy Mirage, Monster Hunter Stories, and Pokemon 3D boss style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact chunky stylized sea-serpent dragon proportions (organic aquatic monster, NOT a submarine or robot), big expressive dragon head with bright cyan anime eyes, cute coral-like golden horns, smooth glossy aqua-blue and deep-teal scales with a pearl-white belly, oversized translucent glowing water-crystal fins, stubby fins/arms holding swirling mini-whirlpool water orbs. Facing left in an agile hovering swim pose. Strong 3D specular highlights and aqua rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_shogun',
    label: 'Mirage Shogun (Boss)',
    category: 'enemy',
    url: '/assets/enemies/shogun.png',
    targetHeight: BOSS_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool fierce super-deformed chibi Neon Samurai Shogun boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy, Mega Man 11, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact 3-head-tall chibi anime warrior proportions with a large expressive anime face (NOT a robot or mecha), fierce glowing mint-cyan anime eyes beneath a bold oversized horned crimson-and-obsidian samurai kabuto helmet, flowing crimson scarf and stylized crimson-lacquer & dark-indigo samurai haori coat with chunky gold-trimmed shoulder guards and oversized boots, wielding oversized glowing mint-cyan twin katanas. Facing left in a poised heroic swordsman stance. Strong 3D specular highlights and mint-cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'boss_omega',
    label: 'Omega Sovereign (Final Boss)',
    category: 'enemy',
    url: '/assets/enemies/omega_sovereign.png',
    targetHeight: 132,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a majestic iconic super-deformed chibi Celestial Seraph Sovereign final boss in stylized Japanese 3D action game aesthetic (World of Final Fantasy, Kirby final boss, and Super Smash Bros. compact 3D boss style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact 3-head-tall chibi anime deity proportions with a large expressive royal celestial face (NOT a tall Gundam or realistic robot), radiant fierce golden anime eyes beneath an ornate ivory-and-gold angel-wing circlet crown, floating glowing golden halo ring above the head, flowing ivory-white, imperial-gold, and obsidian royal cape-robes with a blazing crimson-gold star core on the chest, oversized lush stylized radiant golden-crimson crystalline seraph wings. Facing left in a godlike floating final-boss pose. Strong 3D specular highlights and golden rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'kai_idle',
    label: 'KAI (Cyber Ninja)',
    category: 'hero',
    url: '/assets/heroes/kai_idle.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cool agile stylized chibi-heroic young male cyber-ninja action hero in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, spiky dark obsidian hair, sharp glowing crimson eyes peeking above a sleek dark cyber ninja face mask, a long flowing glowing crimson-neon scarf billowing behind, sleek obsidian-and-crimson cyber stealth armor, oversized tactical ninja boots. Full body facing right in a dynamic 3/4 side-profile side-scrolling combat stance, dual-wielding glowing crimson energy cyber-kunai blades ready forward. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'aegis_idle',
    label: 'AEGIS (Paladin Tank)',
    category: 'hero',
    url: '/assets/heroes/aegis_idle.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a heroic stylized chibi-heroic armored sci-fi paladin knight in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, sleek white-and-gold horned cyber paladin visor helmet with glowing golden eyes visible beneath, bulky white-and-gold sculpted sci-fi plate armor, white-and-gold flowing half-cape, chunky golden pauldrons and oversized armored boots. Full body facing right in a sturdy 3/4 side-profile combat stance, holding a glowing golden-cyan energy kite shield and an oversized plasma lance pointed forward to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'luna_idle',
    label: 'LUNA (Techno-Mage)',
    category: 'hero',
    url: '/assets/heroes/luna_idle.png',
    targetHeight: HERO_DRAW_HEIGHT,
    chromaKey: true,
    tolerance: 38,
    prompt:
      'Full-body in-game 3D character model render of a cute graceful stylized chibi-heroic young female sci-fi techno-mage in Japanese 3D action game aesthetic (Mega Man 11, World of Final Fantasy, and Super Smash Bros. compact 3D battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact super-deformed 3-head-tall heroic proportions with a larger expressive head, glossy indigo-and-lavender twin-braid 3D hair, big bright starlight-violet eyes, floating glowing holographic starlight halo behind her head, white-and-indigo futuristic mage cloak with gold star trim, oversized cyber boots with glowing accents. Full body facing right in a poised 3/4 side-profile combat stance, holding a glowing astral star-staff forward with two small floating starlight energy orbs nearby. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.',
  },
  {
    id: 'cyber_city_bg',
    label: 'Cyber City Stage BG',
    category: 'bg',
    url: '/assets/bg/cyber_city_bg.png',
    targetHeight: 450,
    chromaKey: false,
    tolerance: 0,
    prompt:
      'Wide 16:9 side-scrolling 2.5D video game stage background of a moody dark navy futuristic cyberpunk metropolis at night, towering neon skyscrapers with subtle cyan and magenta lights, distant suspended monorail track, searchlights cutting through volumetric atmospheric mist, Unreal Engine 5 stylized 3D game environment art. Clean open horizon composition without foreground characters, UI, or platforms.',
  },
  {
    id: 'hangar_select_bg',
    label: 'Hangar Select BG',
    category: 'bg',
    url: '/assets/bg/hangar_select_bg.png',
    targetHeight: 450,
    chromaKey: false,
    tolerance: 0,
    prompt:
      'Wide 16:9 futuristic sci-fi military hangar bay interior background for a video game character select screen, dark metallic architecture with glowing cyan overhead strips, atmospheric volumetric light beams and subtle floor haze, Unreal Engine 5 stylized 3D game environment art. Empty center stage with no characters and no text.',
  },
];

/**
 * Border-connected flood-fill ChromaKeyProcessor tuned for JPEG-derived
 * green-screen (#00FF00), magenta (#FF00FF), or white (#FFFFFF) backgrounds.
 * Preserves interior cyan/emerald details on heroes, feathers edges by 2px,
 * desaturates green spill on silhouette borders, and tight-crops bounding box.
 */
export class ChromaKeyProcessor {
  public static process(image: HTMLImageElement, tolerance = 38): HTMLCanvasElement {
    const w = image.naturalWidth || image.width;
    const h = image.naturalHeight || image.height;
    const work = document.createElement('canvas');
    work.width = w;
    work.height = h;
    const ctx = work.getContext('2d', { willReadFrequently: true });
    if (!ctx || w === 0 || h === 0) return work;

    ctx.drawImage(image, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // 1. Auto-detect background color from image corners
    const cornerSamples: Array<[number, number, number]> = [];
    const sampleCoords = [
      [2, 2],
      [Math.max(0, w - 3), 2],
      [2, Math.max(0, h - 3)],
      [Math.max(0, w - 3), Math.max(0, h - 3)],
    ];
    for (const [sx, sy] of sampleCoords) {
      const idx = (sy * w + sx) * 4;
      cornerSamples.push([d[idx], d[idx + 1], d[idx + 2]]);
    }
    const avgR = cornerSamples.reduce((a, c) => a + c[0], 0) / cornerSamples.length;
    const avgG = cornerSamples.reduce((a, c) => a + c[1], 0) / cornerSamples.length;
    const avgB = cornerSamples.reduce((a, c) => a + c[2], 0) / cornerSamples.length;

    let bgMode: 'green' | 'magenta' | 'white' | 'color' = 'green';
    if (avgG > 95 && avgG - Math.max(avgR, avgB) > 28) {
      bgMode = 'green';
    } else if (avgR > 120 && avgB > 120 && avgG < Math.min(avgR, avgB) - 35) {
      bgMode = 'magenta';
    } else if (avgR > 215 && avgG > 215 && avgB > 215) {
      bgMode = 'white';
    } else {
      bgMode = 'color';
    }

    const isBgPixel = (r: number, g: number, b: number, a: number): boolean => {
      if (a < 20) return true;
      if (bgMode === 'green') {
        return g > 95 && g - Math.max(r, b) > tolerance;
      }
      if (bgMode === 'magenta') {
        return r > 105 && b > 105 && Math.min(r, b) - g > tolerance;
      }
      if (bgMode === 'white') {
        const dist = Math.abs(r - 255) + Math.abs(g - 255) + Math.abs(b - 255);
        return dist < tolerance * 2.2;
      }
      const dr = r - avgR;
      const dg = g - avgG;
      const db = b - avgB;
      return Math.sqrt(dr * dr + dg * dg + db * db) < tolerance * 1.45;
    };

    // 2. Border-connected flood fill (protects interior cyan/emerald details!)
    const total = w * h;
    const visited = new Uint8Array(total);
    const removed = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const pushIfBg = (x: number, y: number): void => {
      const p = y * w + x;
      if (visited[p]) return;
      visited[p] = 1;
      const idx = p * 4;
      if (isBgPixel(d[idx], d[idx + 1], d[idx + 2], d[idx + 3])) {
        removed[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      pushIfBg(x, 0);
      pushIfBg(x, h - 1);
    }
    for (let y = 1; y < h - 1; y++) {
      pushIfBg(0, y);
      pushIfBg(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) pushIfBg(x - 1, y);
      if (x < w - 1) pushIfBg(x + 1, y);
      if (y > 0) pushIfBg(x, y - 1);
      if (y < h - 1) pushIfBg(x, y + 1);
    }

    // 2b. Conservative interior chroma-hole pass for enclosed pure-green pockets
    // (e.g., between limbs/hair/legs) without touching cyan/blue/emerald character glows.
    if (bgMode === 'green') {
      const holeThreshold = Math.max(tolerance + 15, 50);
      for (let p = 0; p < total; p++) {
        if (removed[p]) continue;
        const idx = p * 4;
        const r = d[idx];
        const g = d[idx + 1];
        const b = d[idx + 2];
        if (g > 145 && r < 115 && b < 115 && g - Math.max(r, b) > holeThreshold) {
          removed[p] = 1;
        }
      }
    }

    // Apply flood-fill + interior pocket removal
    for (let p = 0; p < total; p++) {
      if (removed[p]) {
        d[p * 4 + 3] = 0;
      }
    }

    // 3. 2px smooth alpha feathering + green-spill desaturation on silhouette edges
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (removed[p]) continue;
        const idx = p * 4;
        const r = d[idx];
        const g = d[idx + 1];
        const b = d[idx + 2];

        let adjRemoved1 = 0;
        if (removed[p - 1]) adjRemoved1++;
        if (removed[p + 1]) adjRemoved1++;
        if (removed[p - w]) adjRemoved1++;
        if (removed[p + w]) adjRemoved1++;

        if (adjRemoved1 > 0) {
          // Direct border edge pixel: desaturate green spill & soften alpha
          if (bgMode === 'green' && g > Math.max(r, b)) {
            d[idx + 1] = Math.max(r, b);
          }
          if (bgMode === 'green' && g > 85 && g - Math.max(r, b) > tolerance * 0.55) {
            d[idx + 3] = Math.round(d[idx + 3] * 0.2);
          } else {
            d[idx + 3] = Math.round(d[idx + 3] * (adjRemoved1 >= 2 ? 0.55 : 0.8));
          }
        } else if (x > 1 && x < w - 2 && y > 1 && y < h - 2) {
          // 2px outer ring spill cleanup
          const nearBg2 =
            removed[p - 2] || removed[p + 2] || removed[p - w * 2] || removed[p + w * 2];
          if (nearBg2 && bgMode === 'green' && g > Math.max(r, b)) {
            const maxRB = Math.max(r, b);
            d[idx + 1] = Math.round(maxRB + (g - maxRB) * 0.35);
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // 4. Tight non-transparent bounding-box crop
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = d[(y * w + x) * 4 + 3];
        if (a > 16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return work;
    }

    const cw = Math.max(1, maxX - minX + 1);
    const ch = Math.max(1, maxY - minY + 1);
    const cropped = document.createElement('canvas');
    cropped.width = cw;
    cropped.height = ch;
    const cctx = cropped.getContext('2d');
    if (cctx) {
      cctx.drawImage(work, minX, minY, cw, ch, 0, 0, cw, ch);
    }
    return cropped;
  }
}

export class AssetManager {
  private entries = new Map<AssetId, InternalAssetEntry>();
  private listeners = new Set<() => void>();
  private paletteCache = new Map<string, HTMLCanvasElement>();
  private forceFallback = false;
  private initialized = false;

  constructor() {
    for (const spec of ASSET_REGISTRY) {
      this.entries.set(spec.id, {
        meta: {
          ...spec,
          status: spec.skipInitialFetch ? 'fallback' : 'loading',
          naturalWidth: 0,
          naturalHeight: 0,
          croppedWidth: 0,
          croppedHeight: 0,
        },
        sourceImage: null,
        processedCanvas: null,
        bgCanvas: null,
      });
    }
  }

  public init(): Promise<void> {
    if (this.initialized) return Promise.resolve();
    this.initialized = true;
    const tasks: Promise<void>[] = [];
    for (const [id, entry] of this.entries) {
      if (entry.meta.skipInitialFetch) continue;
      tasks.push(this.loadUrlIntoEntry(id, entry.meta.url));
    }
    return Promise.all(tasks).then(() => undefined);
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const l of this.listeners) {
      l();
    }
  }

  public setForceFallback(enabled: boolean): void {
    this.forceFallback = enabled;
    this.notify();
  }

  public isForceFallback(): boolean {
    return this.forceFallback;
  }

  public getSprite(id: AssetId): HTMLCanvasElement | null {
    if (this.forceFallback) return null;
    const entry = this.entries.get(id);
    if (!entry || entry.meta.status !== 'loaded') return null;
    return entry.processedCanvas;
  }

  /**
   * Returns a cached hue-shifted variant matching PLAYER_COLOR_PALETTE[colorIndex].
   * Skin tones and low-saturation grays/blacks/whites are preserved.
   */
  public getPlayerSprite(id: AssetId, colorIndex: number): HTMLCanvasElement | null {
    const base = this.getSprite(id);
    const opt = PLAYER_COLOR_PALETTE[colorIndex];
    if (!base || !opt || opt.hueDeg === null) return base;
    const key = `${id}:c${colorIndex}`;
    const cached = this.paletteCache.get(key);
    if (cached) return cached;

    const targetHueDeg = opt.hueDeg;
    const canvas = document.createElement('canvas');
    canvas.width = base.width;
    canvas.height = base.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return base;
    ctx.drawImage(base, 0, 0);

    try {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 16) continue;
        const r = d[i] / 255;
        const g = d[i + 1] / 255;
        const b = d[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const delta = max - min;
        if (delta < 0.001) continue;
        const sat = delta / max;
        if (sat < 0.18) continue;

        let hue = 0;
        if (max === r) hue = ((g - b) / delta + 6) % 6;
        else if (max === g) hue = (b - r) / delta + 2;
        else hue = (r - g) / delta + 4;
        hue *= 60;

        // Preserve warm peach skin tones
        if (hue >= 10 && hue <= 42 && sat < 0.52 && max > 0.55) continue;

        const newHue = ((targetHueDeg + (hue - 195) * 0.25) % 360 + 360) % 360;
        const newSat = Math.min(1, sat * 1.05);
        const c = max * newSat;
        const x = c * (1 - Math.abs(((newHue / 60) % 2) - 1));
        const m = max - c;
        let nr = 0;
        let ng = 0;
        let nb = 0;
        if (newHue < 60) [nr, ng, nb] = [c, x, 0];
        else if (newHue < 120) [nr, ng, nb] = [x, c, 0];
        else if (newHue < 180) [nr, ng, nb] = [0, c, x];
        else if (newHue < 240) [nr, ng, nb] = [0, x, c];
        else if (newHue < 300) [nr, ng, nb] = [x, 0, c];
        else [nr, ng, nb] = [c, 0, x];

        d[i] = Math.round((nr + m) * 255);
        d[i + 1] = Math.round((ng + m) * 255);
        d[i + 2] = Math.round((nb + m) * 255);
      }
      ctx.putImageData(img, 0, 0);
    } catch {
      return base;
    }
    this.paletteCache.set(key, canvas);
    return canvas;
  }

  /**
   * Returns a menacing obsidian-indigo & crimson corrupted sprite for Dark Mid-Bosses.
   */
  public getDarkSprite(id: AssetId): HTMLCanvasElement | null {
    const base = this.getSprite(id);
    if (!base) return null;
    const key = `${id}:dark`;
    const cached = this.paletteCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = base.width;
    canvas.height = base.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return base;
    ctx.drawImage(base, 0, 0);

    try {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 16) continue;
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const isBrightAccent = lum > 155 && Math.max(r, g, b) - Math.min(r, g, b) > 55;
        if (isBrightAccent) {
          d[i] = Math.min(255, Math.round(lum * 1.15 + 35));
          d[i + 1] = Math.round(g * 0.22);
          d[i + 2] = Math.min(255, Math.round(b * 0.35 + 48));
        } else {
          d[i] = Math.min(255, Math.round(r * 0.42 + 28));
          d[i + 1] = Math.min(255, Math.round(g * 0.26 + 10));
          d[i + 2] = Math.min(255, Math.round(b * 0.48 + 30));
        }
      }
      ctx.putImageData(img, 0, 0);
    } catch {
      return base;
    }
    this.paletteCache.set(key, canvas);
    return canvas;
  }

  /**
   * Returns a cool steel-cyan recolored sprite for recon_titan (replaces ctx.filter hue-rotate).
   */
  public getReconTitanSprite(id: AssetId): HTMLCanvasElement | null {
    const base = this.getSprite(id);
    if (!base) return null;
    const key = `${id}:recon`;
    const cached = this.paletteCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = base.width;
    canvas.height = base.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return base;
    ctx.drawImage(base, 0, 0);

    try {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 8) continue;
        const r = d[i] / 255;
        const g = d[i + 1] / 255;
        const b = d[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const delta = max - min;
        let h = 0;
        if (delta > 0.0001) {
          if (max === r) h = ((g - b) / delta + 6) % 6;
          else if (max === g) h = (b - r) / delta + 2;
          else h = (r - g) / delta + 4;
          h *= 60;
        }
        const s = max > 0.0001 ? (delta / max) * 0.65 : 0;
        const v = Math.min(1, max * 1.08);
        const nh = (h + 195) % 360;
        const c = v * s;
        const x = c * (1 - Math.abs(((nh / 60) % 2) - 1));
        const m = v - c;
        let nr = 0;
        let ng = 0;
        let nb = 0;
        if (nh < 60) [nr, ng, nb] = [c, x, 0];
        else if (nh < 120) [nr, ng, nb] = [x, c, 0];
        else if (nh < 180) [nr, ng, nb] = [0, c, x];
        else if (nh < 240) [nr, ng, nb] = [0, x, c];
        else if (nh < 300) [nr, ng, nb] = [x, 0, c];
        else [nr, ng, nb] = [c, 0, x];

        d[i] = Math.round((nr + m) * 255);
        d[i + 1] = Math.round((ng + m) * 255);
        d[i + 2] = Math.round((nb + m) * 255);
      }
      ctx.putImageData(img, 0, 0);
    } catch {
      return base;
    }
    this.paletteCache.set(key, canvas);
    return canvas;
  }

  /**
   * Returns a cached hit-flash bright sprite (replaces ctx.filter brightness(2.2)).
   */
  public getBrightSprite(
    id: AssetId,
    variant: 'base' | 'dark' | 'recon' = 'base',
  ): HTMLCanvasElement | null {
    const key = `${id}:bright:${variant}`;
    const cached = this.paletteCache.get(key);
    if (cached) return cached;

    const source =
      variant === 'dark'
        ? this.getDarkSprite(id)
        : variant === 'recon'
          ? this.getReconTitanSprite(id)
          : this.getSprite(id);
    if (!source) return null;

    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return source;
    ctx.drawImage(source, 0, 0);

    try {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 8) continue;
        d[i] = Math.min(255, Math.round(d[i] * 2.2));
        d[i + 1] = Math.min(255, Math.round(d[i + 1] * 2.2));
        d[i + 2] = Math.min(255, Math.round(d[i + 2] * 2.2));
      }
      ctx.putImageData(img, 0, 0);
    } catch {
      return source;
    }
    this.paletteCache.set(key, canvas);
    return canvas;
  }

  private clearPaletteCacheFor(id: AssetId): void {
    const prefix = `${id}:`;
    for (const k of this.paletteCache.keys()) {
      if (k.startsWith(prefix)) this.paletteCache.delete(k);
    }
  }

  public getBg(id: AssetId): HTMLCanvasElement | null {
    if (this.forceFallback) return null;
    const entry = this.entries.get(id);
    if (!entry || entry.meta.status !== 'loaded') return null;
    return entry.bgCanvas;
  }

  public getMeta(id: AssetId): AssetMeta | undefined {
    const e = this.entries.get(id);
    return e ? { ...e.meta } : undefined;
  }

  public getAllMeta(): AssetMeta[] {
    return ASSET_REGISTRY.map((s) => ({ ...this.entries.get(s.id)!.meta }));
  }

  public getStatusSummary(): { loaded: number; total: number; fallback: number; forceFallback: boolean } {
    let loaded = 0;
    let fallback = 0;
    for (const entry of this.entries.values()) {
      if (entry.meta.status === 'loaded') loaded++;
      else if (entry.meta.status === 'fallback') fallback++;
    }
    return { loaded, total: this.entries.size, fallback, forceFallback: this.forceFallback };
  }

  public reprocessChroma(id: AssetId, tolerance: number): void {
    const entry = this.entries.get(id);
    if (!entry || !entry.meta.chromaKey || !entry.sourceImage) return;
    const clamped = Math.max(10, Math.min(90, Math.round(tolerance)));
    entry.meta.tolerance = clamped;
    const processed = ChromaKeyProcessor.process(entry.sourceImage, clamped);
    entry.processedCanvas = processed;
    entry.meta.croppedWidth = processed.width;
    entry.meta.croppedHeight = processed.height;
    entry.meta.status = 'loaded';
    this.clearPaletteCacheFor(id);
    this.notify();
  }

  public async replaceAssetFromFile(id: AssetId, file: File, tolerance?: number): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return;
    const objectUrl = URL.createObjectURL(file);
    try {
      await this.loadUrlIntoEntry(id, objectUrl, tolerance);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  public resetToFallback(id: AssetId): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.meta.status = 'fallback';
    entry.processedCanvas = null;
    entry.bgCanvas = null;
    entry.sourceImage = null;
    entry.meta.croppedWidth = 0;
    entry.meta.croppedHeight = 0;
    this.clearPaletteCacheFor(id);
    this.notify();
  }

  public async reloadDefaultAsset(id: AssetId): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return;
    await this.loadUrlIntoEntry(id, entry.meta.url, entry.meta.tolerance);
  }

  private loadUrlIntoEntry(id: AssetId, url: string, toleranceOverride?: number): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return Promise.resolve();

    entry.meta.status = 'loading';
    this.notify();

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        entry.sourceImage = img;
        entry.meta.naturalWidth = img.naturalWidth;
        entry.meta.naturalHeight = img.naturalHeight;

        if (entry.meta.chromaKey) {
          const tol = toleranceOverride ?? entry.meta.tolerance;
          entry.meta.tolerance = tol;
          const processed = ChromaKeyProcessor.process(img, tol);
          entry.processedCanvas = processed;
          entry.meta.croppedWidth = processed.width;
          entry.meta.croppedHeight = processed.height;
        } else {
          const bg = document.createElement('canvas');
          bg.width = img.naturalWidth;
          bg.height = img.naturalHeight;
          const bctx = bg.getContext('2d');
          if (bctx) {
            bctx.drawImage(img, 0, 0);
          }
          entry.bgCanvas = bg;
          entry.meta.croppedWidth = img.naturalWidth;
          entry.meta.croppedHeight = img.naturalHeight;
        }
        entry.meta.status = 'loaded';
        this.clearPaletteCacheFor(id);
        this.notify();
        resolve();
      };
      img.onerror = () => {
        entry.meta.status = 'fallback';
        entry.processedCanvas = null;
        entry.bgCanvas = null;
        entry.sourceImage = null;
        this.notify();
        resolve();
      };
      const resolvedUrl = url.startsWith('/') ? `./${url.slice(1)}` : url;
      img.src = resolvedUrl;
    });
  }
}
