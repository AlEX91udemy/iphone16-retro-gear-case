import type { FilamentFinish, SocketStandard } from './lampSpecs';
import type { ConstructivismBuildingId } from './constructivismArchive';
import type { CustomMaterialRole } from './cadStudioEngine';

export type FilamentPlasticId =
  | 'pla_white'
  | 'pla_ivory'
  | 'pla_concrete'
  | 'pla_graphite'
  | 'pla_signal_red'
  | 'pla_terracotta'
  | 'pla_rose_plaster'
  | 'pla_limestone'
  | 'pla_granite'
  | 'pla_copper_green'
  | 'pla_desert_tan'
  | 'pla_charcoal'
  | 'pla_safety_orange'
  | 'petg_clear'
  | 'petg_opal'
  | 'petg_carbon';

export interface FilamentPlasticSpec {
  id: FilamentPlasticId;
  shortNameRu: string;
  polymerBadge: string;
  hex: string;
  roughness: number;
  metalness?: number;
  nozzleTempC: string;
  bedTempC: string;
  purposeRu: string;
}

export const FILAMENT_PLASTIC_CATALOG: Record<FilamentPlasticId, FilamentPlasticSpec> = {
  pla_white: {
    id: 'pla_white',
    shortNameRu: 'Белый матовый (Chalk)',
    polymerBadge: 'PLA Matte',
    hex: '#F3F2EC',
    roughness: 0.56,
    metalness: 0.04,
    nozzleTempC: '205°C',
    bedTempC: '60°C',
    purposeRu: 'Оштукатуренные фасады конструктивизма и башни маяков',
  },
  pla_ivory: {
    id: 'pla_ivory',
    shortNameRu: 'Слоновая кость (Ivory)',
    polymerBadge: 'PLA Silk/Matte',
    hex: '#F3E5AB',
    roughness: 0.44,
    metalness: 0.05,
    nozzleTempC: '210°C',
    bedTempC: '60°C',
    purposeRu: 'Тёплое свечение тонкостенных оболочек и фасадов',
  },
  pla_concrete: {
    id: 'pla_concrete',
    shortNameRu: 'Серый бетон (Concrete)',
    polymerBadge: 'PLA Matte',
    hex: '#93979E',
    roughness: 0.78,
    metalness: 0.06,
    nozzleTempC: '205–215°C',
    bedTempC: '60°C',
    purposeRu: 'Железобетонный каркас, перекрытия, мосты и пилоны',
  },
  pla_graphite: {
    id: 'pla_graphite',
    shortNameRu: 'Графит / Сталь (Anthracite)',
    polymerBadge: 'PLA Tough',
    hex: '#3E4652',
    roughness: 0.48,
    metalness: 0.24,
    nozzleTempC: '210°C',
    bedTempC: '60°C',
    purposeRu: 'Стальные фермы, оконные переплёты, галереи и чугунные купола',
  },
  pla_signal_red: {
    id: 'pla_signal_red',
    shortNameRu: 'Красный сигнальный',
    polymerBadge: 'PLA Basic',
    hex: '#C83228',
    roughness: 0.45,
    metalness: 0.05,
    nozzleTempC: '205°C',
    bedTempC: '60°C',
    purposeRu: 'Сигнальные пояса маяков, фонарные купола и супрематизм',
  },
  pla_terracotta: {
    id: 'pla_terracotta',
    shortNameRu: 'Терракота / Кирпич',
    polymerBadge: 'PLA Matte',
    hex: '#B3523C',
    roughness: 0.72,
    metalness: 0.04,
    nozzleTempC: '210°C',
    bedTempC: '60°C',
    purposeRu: 'Кирпичная кладка фабрик, клубов и старинных маяков',
  },
  pla_rose_plaster: {
    id: 'pla_rose_plaster',
    shortNameRu: 'Терракотово-розовая штукатурка',
    polymerBadge: 'PLA Matte',
    hex: '#C47378',
    roughness: 0.68,
    metalness: 0.03,
    nozzleTempC: '205°C',
    bedTempC: '60°C',
    purposeRu: 'Аутентичная цветная штукатурка авангардных клубов и жилых комплексов',
  },
  pla_limestone: {
    id: 'pla_limestone',
    shortNameRu: 'Известняк / Песчаник',
    polymerBadge: 'PLA Matte',
    hex: '#E2D8BF',
    roughness: 0.66,
    metalness: 0.03,
    nozzleTempC: '205°C',
    bedTempC: '60°C',
    purposeRu: 'Цоколи из тёсаного камня, портики и классические башни',
  },
  pla_granite: {
    id: 'pla_granite',
    shortNameRu: 'Гранит / Морская скала',
    polymerBadge: 'PLA Rock',
    hex: '#595550',
    roughness: 0.85,
    metalness: 0.05,
    nozzleTempC: '210°C',
    bedTempC: '60°C',
    purposeRu: 'Скальные основания, молы и береговые фундаменты',
  },
  pla_copper_green: {
    id: 'pla_copper_green',
    shortNameRu: 'Медная патина / Сланцевый',
    polymerBadge: 'PLA Matte',
    hex: '#4A6E74',
    roughness: 0.56,
    metalness: 0.12,
    nozzleTempC: '205°C',
    bedTempC: '60°C',
    purposeRu: 'Медные купола планетария, фонари и морские акценты',
  },
  petg_clear: {
    id: 'petg_clear',
    shortNameRu: 'Прозрачное стекло (Clear)',
    polymerBadge: 'PETG Clear',
    hex: '#BCE3FF',
    roughness: 0.14,
    metalness: 0.02,
    nozzleTempC: '240°C',
    bedTempC: '75–80°C',
    purposeRu: 'Объёмные окна, витражи и линзы Френеля (светопровод)',
  },
  petg_opal: {
    id: 'petg_opal',
    shortNameRu: 'Молочный рассеиватель (Opal)',
    polymerBadge: 'PETG / PLA Opal',
    hex: '#FFF3D6',
    roughness: 0.25,
    metalness: 0.02,
    nozzleTempC: '235°C',
    bedTempC: '75°C',
    purposeRu: 'Внутренняя LED-шахта и мягкий матовый рассеиватель',
  },
  petg_carbon: {
    id: 'petg_carbon',
    shortNameRu: 'Термостойкий цоколь',
    polymerBadge: 'PETG-CF / ABS',
    hex: '#22262B',
    roughness: 0.62,
    metalness: 0.18,
    nozzleTempC: '255°C',
    bedTempC: '85°C',
    purposeRu: 'Гнездо патрона E14/E27/USB и кабель-канал (защита от нагрева)',
  },
  pla_desert_tan: {
    id: 'pla_desert_tan',
    shortNameRu: 'Бежевый ретро (Desert Tan)',
    polymerBadge: 'PLA / PETG Matte',
    hex: '#C9C1B0',
    roughness: 0.68,
    metalness: 0.02,
    nozzleTempC: '205°C',
    bedTempC: '60°C',
    purposeRu: 'Основной корпус и подставка чехла iPhone 16',
  },
  pla_charcoal: {
    id: 'pla_charcoal',
    shortNameRu: 'Тёмно-серый (Charcoal)',
    polymerBadge: 'PETG / PLA Tough',
    hex: '#52565C',
    roughness: 0.56,
    metalness: 0.08,
    nozzleTempC: '215°C',
    bedTempC: '65°C',
    purposeRu: 'Сдвижная шторка камеры с рейкой и внутренняя пластина',
  },
  pla_safety_orange: {
    id: 'pla_safety_orange',
    shortNameRu: 'Оранжевый ретро-акцент (Orange)',
    polymerBadge: 'PETG / PLA Tough',
    hex: '#E25824',
    roughness: 0.46,
    metalness: 0.06,
    nozzleTempC: '215°C',
    bedTempC: '65°C',
    purposeRu: 'Шестерни Z=22 + 2×Z=12, боковая кнопка-слайдер и рамка камер',
  },
};

export interface MonumentColorScheme {
  shell: FilamentPlasticId;
  accent: FilamentPlasticId;
  plinth: FilamentPlasticId;
  dome: FilamentPlasticId;
  stripe?: FilamentPlasticId;
  glazing: FilamentPlasticId;
  baseHardware: FilamentPlasticId;
  stripedRedWhite?: boolean;
}

const ARCHIVE_COLOR_SCHEMES: Record<ConstructivismBuildingId, MonumentColorScheme> = {
  'white-tower': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_concrete',
    dome: 'pla_white',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  narkomfin: {
    shell: 'pla_white',
    accent: 'pla_concrete',
    plinth: 'pla_granite',
    dome: 'pla_white',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  rusakov: {
    shell: 'pla_white',
    accent: 'pla_concrete',
    plinth: 'pla_concrete',
    dome: 'pla_concrete',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'melnikov-house': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_limestone',
    dome: 'pla_white',
    stripe: 'pla_terracotta',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  bakhmetevsky: {
    shell: 'pla_terracotta',
    accent: 'pla_white',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    stripe: 'pla_terracotta',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'zuev-club': {
    shell: 'pla_rose_plaster',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'shukhov-tower': {
    shell: 'pla_graphite',
    accent: 'pla_copper_green',
    plinth: 'pla_concrete',
    dome: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'zil-palace': {
    shell: 'pla_limestone',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_concrete',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  derzhprom: {
    shell: 'pla_concrete',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_concrete',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'red-banner': {
    shell: 'pla_limestone',
    accent: 'pla_concrete',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    stripe: 'pla_terracotta',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'tatlin-tower': {
    shell: 'pla_terracotta',
    accent: 'pla_terracotta',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'unovis-tribune': {
    shell: 'pla_graphite',
    accent: 'pla_signal_red',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'moscow-planetarium': {
    shell: 'pla_limestone',
    accent: 'pla_graphite',
    plinth: 'pla_concrete',
    dome: 'pla_copper_green',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'iset-gorodok': {
    shell: 'pla_white',
    accent: 'pla_concrete',
    plinth: 'pla_concrete',
    dome: 'pla_white',
    stripe: 'pla_rose_plaster',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'gorky-palace': {
    shell: 'pla_limestone',
    accent: 'pla_concrete',
    plinth: 'pla_granite',
    dome: 'pla_concrete',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  wolkenbugel: {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  // === 16 LIGHTHOUSES WITH AUTHENTIC MARITIME COLORS ===
  'lh-aniva': {
    shell: 'pla_concrete',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    stripe: 'pla_concrete',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-tolbukhin': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-pillau': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_limestone',
    dome: 'pla_signal_red',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
    stripedRedWhite: true,
  },
  'lh-tokarevsky': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-shepelevsky': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_copper_green',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
    stripedRedWhite: true,
  },
  'lh-osinovetsky': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
    stripedRedWhite: true,
  },
  'lh-storozhensky': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
    stripedRedWhite: true,
  },
  'lh-petropavlovsky': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    stripe: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
    stripedRedWhite: true,
  },
  'lh-nikolaevsky': {
    shell: 'pla_signal_red',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-roter-sand': {
    shell: 'pla_white',
    accent: 'pla_signal_red',
    plinth: 'pla_graphite',
    dome: 'pla_graphite',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
    stripedRedWhite: true,
  },
  'lh-lindesnes': {
    shell: 'pla_white',
    accent: 'pla_signal_red',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-ar-men': {
    shell: 'pla_limestone',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-la-jument': {
    shell: 'pla_limestone',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-peggys-cove': {
    shell: 'pla_white',
    accent: 'pla_signal_red',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    stripe: 'pla_signal_red',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
  'lh-st-augustine': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_granite',
    dome: 'pla_signal_red',
    stripe: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
    stripedRedWhite: true,
  },
  'lh-tarkhankut': {
    shell: 'pla_white',
    accent: 'pla_graphite',
    plinth: 'pla_limestone',
    dome: 'pla_graphite',
    glazing: 'petg_clear',
    baseHardware: 'petg_carbon',
  },
};

export function getMonumentColorScheme(id: ConstructivismBuildingId): MonumentColorScheme {
  return ARCHIVE_COLOR_SCHEMES[id] || ARCHIVE_COLOR_SCHEMES['white-tower'];
}

export interface ModuleFilamentRecommendation {
  primary: FilamentPlasticSpec;
  secondary?: FilamentPlasticSpec;
  socketNoteRu?: string;
}

/**
 * Returns explicit recommended 3D printing plastic & color swatch for any built-in module.
 */
export function getModuleFilamentRecommendation(
  buildingId: ConstructivismBuildingId | 'iphone-16-case',
  moduleId: string,
  materialType: 'shell' | 'accent' | 'transparent_led',
  isBaseModule: boolean,
  socketType: SocketStandard,
  finish: FilamentFinish = 'architectural_color'
): ModuleFilamentRecommendation {
  if (buildingId === 'iphone-16-case') {
    if (moduleId === 'part_2_shutter' || moduleId === 'part_3_inner_plate') {
      return {
        primary: FILAMENT_PLASTIC_CATALOG.pla_charcoal,
        socketNoteRu: 'Тёмно-серый (#6E7175), сопло 0.4 мм, слой 0.16 мм',
      };
    }
    if (
      moduleId === 'part_4_camera_bezel' ||
      moduleId === 'part_5_slider_button' ||
      moduleId === 'part_6_gears'
    ) {
      return {
        primary: FILAMENT_PLASTIC_CATALOG.pla_safety_orange,
        socketNoteRu: 'Оранжевый (#E85D2A), модуль зуба 0.8 мм, 100% заполнение',
      };
    }
    return {
      primary: FILAMENT_PLASTIC_CATALOG.pla_desert_tan,
      socketNoteRu: 'Бежевый Desert Tan (#D8D2C5), стенка 2.2 мм',
    };
  }
  if (finish === 'white_pla') {
    if (materialType === 'transparent_led' || moduleId === 'cylinder_windows') {
      return {
        primary: FILAMENT_PLASTIC_CATALOG.petg_clear,
        socketNoteRu: 'Ваза-режим или 100% заполнение для оптики',
      };
    }
    if (moduleId === 'inner_diffuser') {
      return { primary: FILAMENT_PLASTIC_CATALOG.petg_opal };
    }
    return {
      primary: FILAMENT_PLASTIC_CATALOG.pla_white,
      secondary: isBaseModule ? FILAMENT_PLASTIC_CATALOG.petg_carbon : undefined,
      socketNoteRu: isBaseModule ? `Гнездо ${socketType}: PETG-CF / ABS` : undefined,
    };
  }

  if (finish === 'ivory_petg') {
    if (materialType === 'transparent_led' || moduleId === 'cylinder_windows') {
      return { primary: FILAMENT_PLASTIC_CATALOG.petg_clear };
    }
    return {
      primary: FILAMENT_PLASTIC_CATALOG.pla_ivory,
      secondary: isBaseModule ? FILAMENT_PLASTIC_CATALOG.petg_carbon : undefined,
    };
  }

  if (finish === 'concrete_matte') {
    if (materialType === 'transparent_led' || moduleId === 'cylinder_windows') {
      return { primary: FILAMENT_PLASTIC_CATALOG.petg_clear };
    }
    return {
      primary: FILAMENT_PLASTIC_CATALOG.pla_concrete,
      secondary: FILAMENT_PLASTIC_CATALOG.pla_graphite,
    };
  }

  if (finish === 'translucent_lithophane') {
    return {
      primary:
        materialType === 'transparent_led'
          ? FILAMENT_PLASTIC_CATALOG.petg_clear
          : FILAMENT_PLASTIC_CATALOG.petg_opal,
      secondary: isBaseModule ? FILAMENT_PLASTIC_CATALOG.petg_carbon : undefined,
    };
  }

  // Default: rich multi-color architectural plastics
  const scheme = getMonumentColorScheme(buildingId);

  if (moduleId === 'inner_diffuser') {
    return { primary: FILAMENT_PLASTIC_CATALOG.petg_opal };
  }
  if (materialType === 'transparent_led' || moduleId === 'cylinder_windows') {
    return {
      primary: FILAMENT_PLASTIC_CATALOG.petg_clear,
      socketNoteRu: 'Прозрачный PETG Clear без поддержек',
    };
  }
  if (isBaseModule) {
    return {
      primary: FILAMENT_PLASTIC_CATALOG[scheme.plinth],
      secondary: FILAMENT_PLASTIC_CATALOG[scheme.baseHardware],
      socketNoteRu: `Гнездо ${socketType} — рекомендуется ${FILAMENT_PLASTIC_CATALOG[scheme.baseHardware].polymerBadge}`,
    };
  }
  if (moduleId.includes('dome') || moduleId.includes('cupola') || moduleId === 'watchtower_roof') {
    return {
      primary: FILAMENT_PLASTIC_CATALOG[scheme.dome],
      secondary: FILAMENT_PLASTIC_CATALOG[scheme.accent],
    };
  }
  if (materialType === 'accent') {
    return {
      primary: FILAMENT_PLASTIC_CATALOG[scheme.accent],
      secondary: FILAMENT_PLASTIC_CATALOG[scheme.shell],
    };
  }
  return {
    primary: FILAMENT_PLASTIC_CATALOG[scheme.shell],
    secondary:
      (scheme.stripedRedWhite && moduleId.includes('shaft')) || scheme.stripe
        ? FILAMENT_PLASTIC_CATALOG[scheme.stripe || scheme.accent]
        : undefined,
  };
}

export function getCustomRoleFilamentSpec(role: CustomMaterialRole): FilamentPlasticSpec {
  switch (role) {
    case 'transparent_plastic':
      return FILAMENT_PLASTIC_CATALOG.petg_clear;
    case 'led_glow':
      return FILAMENT_PLASTIC_CATALOG.petg_opal;
    case 'accent_trim':
      return FILAMENT_PLASTIC_CATALOG.pla_graphite;
    case 'white_pla':
    default:
      return FILAMENT_PLASTIC_CATALOG.pla_white;
  }
}

export function getMonumentPlasticLegend(
  id: ConstructivismBuildingId,
  finish: FilamentFinish = 'architectural_color'
): FilamentPlasticSpec[] {
  if (finish === 'white_pla') {
    return [
      FILAMENT_PLASTIC_CATALOG.pla_white,
      FILAMENT_PLASTIC_CATALOG.petg_clear,
      FILAMENT_PLASTIC_CATALOG.petg_carbon,
    ];
  }
  if (finish === 'ivory_petg') {
    return [FILAMENT_PLASTIC_CATALOG.pla_ivory, FILAMENT_PLASTIC_CATALOG.petg_clear];
  }
  if (finish === 'concrete_matte') {
    return [
      FILAMENT_PLASTIC_CATALOG.pla_concrete,
      FILAMENT_PLASTIC_CATALOG.pla_graphite,
      FILAMENT_PLASTIC_CATALOG.petg_clear,
    ];
  }
  if (finish === 'translucent_lithophane') {
    return [FILAMENT_PLASTIC_CATALOG.petg_opal, FILAMENT_PLASTIC_CATALOG.petg_clear];
  }
  const scheme = getMonumentColorScheme(id);
  const seen = new Set<FilamentPlasticId>();
  const out: FilamentPlasticSpec[] = [];
  for (const pid of [
    scheme.shell,
    scheme.stripe,
    scheme.accent,
    scheme.plinth,
    scheme.dome,
    scheme.glazing,
    scheme.baseHardware,
  ]) {
    if (pid && !seen.has(pid)) {
      seen.add(pid);
      out.push(FILAMENT_PLASTIC_CATALOG[pid]);
    }
  }
  return out;
}
