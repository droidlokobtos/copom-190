import { Place, Pos, distance } from './engine';

export type RoadTier = 'arterial' | 'avenue' | 'street';

export interface RoadNode {
  id: number;
  pos: Pos;
}

export interface RoadEdge {
  id: number;
  a: number;
  b: number;
  street: string;
  tier: RoadTier;
  length: number;
}

export interface LandPolygon {
  name?: string;
  kind: 'park' | 'water' | 'block';
  points: Pos[];
}

export interface LandmarkLabel {
  name: string;
  pos: Pos;
  kind: 'district' | 'park' | 'water';
}

export interface CityPreset {
  id: string;
  name: string;
  state: string;
  region: string;
  center: Pos;
  description: string;
  seed: number;
}

export interface CityMap {
  preset: CityPreset;
  nodes: RoadNode[];
  edges: RoadEdge[];
  adj: Map<number, { to: number; edgeId: number; weight: number }[]>;
  polygons: LandPolygon[];
  landmarks: LandmarkLabel[];
  places: Place[];
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number };
}

export const CITY_PRESETS: CityPreset[] = [
  {
    id: 'sp',
    name: 'São Paulo',
    state: 'SP',
    region: 'Paulista · Jardins · Centro',
    center: [-46.6559, -23.5614],
    description: 'Eixos densos entre a Av. Paulista, 23 de Maio e Consolação.',
    seed: 19011,
  },
  {
    id: 'rj',
    name: 'Rio de Janeiro',
    state: 'RJ',
    region: 'Centro · Botafogo · Copacabana',
    center: [-43.1822, -22.9068],
    description: 'Malha litorânea com corredores entre a Baía de Guanabara e Zona Sul.',
    seed: 19021,
  },
  {
    id: 'cwb',
    name: 'Curitiba',
    state: 'PR',
    region: 'Centro · Batel · Água Verde',
    center: [-49.2733, -25.4284],
    description: 'Corredores estruturais planejados e eixos ortogonais rápidos.',
    seed: 19041,
  },
  {
    id: 'bh',
    name: 'Belo Horizonte',
    state: 'MG',
    region: 'Centro-Sul · Savassi · Contorno',
    center: [-43.9378, -19.9208],
    description: 'Traçado planejado com avenidas diagonais cortando a malha central.',
    seed: 19031,
  },
];

interface PlaceSpec {
  id: string;
  kind: Place['kind'];
  name: string;
  x: number;
  y: number;
  capacity: number;
}

interface CitySpec {
  horizontalStreets: string[];
  verticalStreets: string[];
  diagonalAvenues: { name: string; from: [number, number]; to: [number, number] }[];
  parks: { name: string; cx: number; cy: number; rx: number; ry: number }[];
  waters: { name: string; points: [number, number][] }[];
  districts: { name: string; x: number; y: number }[];
  places: PlaceSpec[];
  gridRotationDeg: number;
}

const CITY_SPECS: Record<string, CitySpec> = {
  sp: {
    gridRotationDeg: -16,
    horizontalStreets: [
      'Av. Ipiranga',
      'R. Maria Antônia',
      'R. Bela Cintra',
      'Al. Santos',
      'Av. Paulista',
      'Al. Itu',
      'Al. Lorena',
      'R. Estados Unidos',
      'Av. Brasil',
      'Av. Pedro Álvares Cabral',
      'Av. República do Líbano',
    ],
    verticalStreets: [
      'Av. Rebouças',
      'R. Haddock Lobo',
      'R. Augusta',
      'R. Frei Caneca',
      'Av. Nove de Julho',
      'R. Pamplona',
      'Av. Brigadeiro Luís Antônio',
      'Av. 23 de Maio',
      'R. Vergueiro',
      'Av. Liberdade',
      'Av. Lins de Vasconcelos',
    ],
    diagonalAvenues: [
      { name: 'R. da Consolação', from: [0, 2], to: [5, 8] },
      { name: 'Av. Bernardino de Campos', from: [6, 3], to: [10, 7] },
      { name: 'Av. São Luís', from: [1, 0], to: [7, 4] },
    ],
    parks: [
      { name: 'Parque Ibirapuera', cx: 520, cy: -860, rx: 460, ry: 280 },
      { name: 'Parque Trianon', cx: -80, cy: 30, rx: 145, ry: 95 },
      { name: 'Praça Buenos Aires', cx: -690, cy: 580, rx: 160, ry: 115 },
    ],
    waters: [
      {
        name: 'Lago do Ibirapuera',
        points: [
          [320, -790],
          [530, -740],
          [710, -820],
          [660, -960],
          [420, -940],
          [280, -880],
        ],
      },
    ],
    districts: [
      { name: 'Jardins', x: -640, y: -360 },
      { name: 'Bela Vista', x: 160, y: 260 },
      { name: 'Consolação', x: -520, y: 420 },
      { name: 'Paraíso', x: 540, y: -220 },
      { name: 'Vila Mariana', x: 860, y: -560 },
    ],
    places: [
      { id: 'H1', kind: 'hospital', name: 'Hospital das Clínicas', x: -780, y: 240, capacity: 6 },
      { id: 'H2', kind: 'hospital', name: 'Hospital Beneficência', x: 480, y: 120, capacity: 6 },
      { id: 'U1', kind: 'upa', name: 'UPA Vergueiro', x: 640, y: -380, capacity: 4 },
      { id: 'U2', kind: 'upa', name: 'UPA Júlio de Mesquita', x: -160, y: 640, capacity: 4 },
      { id: 'E1', kind: 'escola', name: 'E.E. Rodrigues Alves', x: 110, y: -20, capacity: 1 },
      { id: 'E2', kind: 'escola', name: 'E.E. Caetano de Campos', x: -380, y: 510, capacity: 1 },
      { id: 'E3', kind: 'escola', name: 'EMEF Duque de Caxias', x: -510, y: -490, capacity: 1 },
    ],
  },
  rj: {
    gridRotationDeg: 10,
    horizontalStreets: [
      'Av. Presidente Vargas',
      'R. do Ouvidor',
      'Av. Chile',
      'R. da Lapa',
      'R. do Catete',
      'R. Marquês de Abrantes',
      'R. Voluntários da Pátria',
      'R. Real Grandeza',
      'R. Barata Ribeiro',
      'Av. N. Sra. de Copacabana',
      'Av. Atlântica',
    ],
    verticalStreets: [
      'Av. Epitácio Pessoa',
      'R. Jardim Botânico',
      'R. São Clemente',
      'Av. Lauro Sodré',
      'Praia de Botafogo',
      'Av. Rui Barbosa',
      'Av. Beira-Mar',
      'Av. Rio Branco',
      'Av. Primeiro de Março',
      'Av. Infante Dom Henrique',
      'Av. Princesa Isabel',
    ],
    diagonalAvenues: [
      { name: 'Av. Mem de Sá', from: [1, 1], to: [7, 5] },
      { name: 'Túnel Novo', from: [5, 5], to: [9, 9] },
      { name: 'Av. Paulo de Frontin', from: [0, 3], to: [4, 7] },
    ],
    parks: [
      { name: 'Aterro do Flamengo', cx: 680, cy: 120, rx: 220, ry: 520 },
      { name: 'Campo de Santana', cx: -480, cy: 620, rx: 200, ry: 150 },
    ],
    waters: [
      {
        name: 'Baía de Guanabara',
        points: [
          [940, 1250],
          [1650, 1250],
          [1650, -1250],
          [1020, -1250],
          [920, -680],
          [990, -140],
          [880, 420],
          [960, 880],
        ],
      },
      {
        name: 'Lagoa Rodrigo de Freitas',
        points: [
          [-1280, -680],
          [-840, -620],
          [-720, -960],
          [-980, -1180],
          [-1340, -1040],
        ],
      },
    ],
    districts: [
      { name: 'Centro', x: 180, y: 660 },
      { name: 'Lapa', x: -240, y: 380 },
      { name: 'Flamengo', x: 340, y: 40 },
      { name: 'Botafogo', x: -120, y: -320 },
      { name: 'Copacabana', x: 240, y: -780 },
    ],
    places: [
      { id: 'H1', kind: 'hospital', name: 'Hospital Souza Aguiar', x: -310, y: 740, capacity: 6 },
      { id: 'H2', kind: 'hospital', name: 'Hospital Rocha Maia', x: -260, y: -280, capacity: 6 },
      { id: 'U1', kind: 'upa', name: 'UPA Botafogo', x: 190, y: -390, capacity: 4 },
      { id: 'U2', kind: 'upa', name: 'UPA Copacabana', x: 340, y: -790, capacity: 4 },
      { id: 'E1', kind: 'escola', name: 'Colégio Pedro II', x: -80, y: 520, capacity: 1 },
      { id: 'E2', kind: 'escola', name: 'C.E. Amaro Cavalcanti', x: 260, y: 120, capacity: 1 },
      { id: 'E3', kind: 'escola', name: 'E.M. Roma', x: 120, y: -640, capacity: 1 },
    ],
  },
  cwb: {
    gridRotationDeg: -6,
    horizontalStreets: [
      'Av. Manoel Ribas',
      'R. Mateus Leme',
      'Al. Augusto Stellfeld',
      'R. XV de Novembro',
      'Av. Vicente Machado',
      'Av. Visconde de Guarapuava',
      'Av. Sete de Setembro',
      'Av. Silva Jardim',
      'Av. Getúlio Vargas',
      'Av. Iguaçu',
      'Av. Água Verde',
    ],
    verticalStreets: [
      'Av. Nossa Sra. Aparecida',
      'Av. Batel',
      'R. Bispo Dom José',
      'Av. do Batel',
      'R. Buenos Aires',
      'Av. Des. Westphalen',
      'Av. Marechal Floriano',
      'Av. Cândido de Abreu',
      'Av. João Gualberto',
      'R. Mariano Torres',
      'Av. Affonso Camargo',
    ],
    diagonalAvenues: [
      { name: 'Av. República Argentina', from: [2, 5], to: [7, 10] },
      { name: 'Av. Paraná', from: [5, 0], to: [9, 4] },
      { name: 'Av. Anita Garibaldi', from: [4, 1], to: [10, 6] },
    ],
    parks: [
      { name: 'Passeio Público', cx: 340, cy: 360, rx: 190, ry: 140 },
      { name: 'Parque Barigui', cx: -980, cy: 520, rx: 320, ry: 240 },
      { name: 'Praça do Japão', cx: -420, cy: -560, rx: 155, ry: 120 },
    ],
    waters: [
      {
        name: 'Lago Barigui',
        points: [
          [-1140, 560],
          [-920, 620],
          [-820, 480],
          [-960, 390],
          [-1160, 440],
        ],
      },
    ],
    districts: [
      { name: 'Centro Cívico', x: 320, y: 680 },
      { name: 'Batel', x: -540, y: -140 },
      { name: 'Centro', x: 80, y: 120 },
      { name: 'Água Verde', x: -160, y: -640 },
      { name: 'Rebouças', x: 560, y: -380 },
    ],
    places: [
      { id: 'H1', kind: 'hospital', name: 'Hospital de Clínicas UFPR', x: 540, y: 240, capacity: 6 },
      { id: 'H2', kind: 'hospital', name: 'Hospital Evangélico', x: -640, y: 180, capacity: 6 },
      { id: 'U1', kind: 'upa', name: 'UPA Matriz', x: 40, y: -220, capacity: 4 },
      { id: 'U2', kind: 'upa', name: 'UPA Água Verde', x: -260, y: -680, capacity: 4 },
      { id: 'E1', kind: 'escola', name: 'Colégio Estadual do Paraná', x: 380, y: 460, capacity: 1 },
      { id: 'E2', kind: 'escola', name: 'E.M. Papa João XXIII', x: -490, y: -320, capacity: 1 },
      { id: 'E3', kind: 'escola', name: 'C.E. Tiradentes', x: 520, y: -440, capacity: 1 },
    ],
  },
  bh: {
    gridRotationDeg: 0,
    horizontalStreets: [
      'Av. do Contorno Norte',
      'Av. Oiapoque',
      'R. Tupinambás',
      'R. da Bahia',
      'Av. Augusto de Lima',
      'Av. Álvares Cabral',
      'R. Timbiras',
      'Av. Getúlio Vargas',
      'R. Pernambuco',
      'Av. do Contorno Sul',
      'Av. Bandeirantes',
    ],
    verticalStreets: [
      'Av. Raja Gabaglia',
      'Av. Prudente de Morais',
      'Av. Olegário Maciel',
      'Av. Bias Fortes',
      'Av. João Pinheiro',
      'Av. Afonso Pena',
      'Av. Brasil',
      'Av. Francisco Sales',
      'Av. dos Andradas',
      'Av. Mem de Sá',
      'Av. Churchill',
    ],
    diagonalAvenues: [
      { name: 'Av. Amazonas', from: [0, 5], to: [10, 5] },
      { name: 'Av. Cristóvão Colombo', from: [3, 4], to: [9, 10] },
      { name: 'Av. Carandaí', from: [6, 1], to: [10, 5] },
      { name: 'Av. Bernardo Monteiro', from: [5, 2], to: [10, 7] },
      { name: 'Av. Barbacena', from: [0, 2], to: [5, 7] },
    ],
    parks: [
      { name: 'Parque Municipal', cx: 210, cy: 190, rx: 220, ry: 170 },
      { name: 'Praça da Liberdade', cx: -40, cy: -360, rx: 140, ry: 120 },
    ],
    waters: [
      {
        name: 'Ribeirão Arrudas',
        points: [
          [-1450, 740],
          [-680, 690],
          [160, 620],
          [920, 560],
          [1480, 520],
          [1480, 440],
          [920, 480],
          [160, 540],
          [-680, 610],
          [-1450, 660],
        ],
      },
    ],
    districts: [
      { name: 'Centro', x: -80, y: 340 },
      { name: 'Funcionários', x: 260, y: -180 },
      { name: 'Savassi', x: 120, y: -560 },
      { name: 'Lourdes', x: -460, y: -140 },
      { name: 'Santa Efigênia', x: 760, y: 120 },
    ],
    places: [
      { id: 'H1', kind: 'hospital', name: 'Hospital João XXIII', x: 780, y: -80, capacity: 6 },
      { id: 'H2', kind: 'hospital', name: 'Hospital das Clínicas UFMG', x: 540, y: 260, capacity: 6 },
      { id: 'U1', kind: 'upa', name: 'UPA Centro-Sul', x: -420, y: 260, capacity: 4 },
      { id: 'U2', kind: 'upa', name: 'UPA Savassi', x: 180, y: -660, capacity: 4 },
      { id: 'E1', kind: 'escola', name: 'Colégio Estadual Central', x: -340, y: -220, capacity: 1 },
      { id: 'E2', kind: 'escola', name: 'E.E. Barão do Rio Branco', x: 140, y: -140, capacity: 1 },
      { id: 'E3', kind: 'escola', name: 'E.M. Marconi', x: -580, y: 540, capacity: 1 },
    ],
  },
};

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function metersToPos(center: Pos, dx: number, dy: number): Pos {
  const latRad = (center[1] * Math.PI) / 180;
  const dLat = dy / 111320;
  const dLon = dx / (111320 * Math.cos(latRad));
  return [center[0] + dLon, center[1] + dLat];
}

function rotateMeters(x: number, y: number, deg: number): [number, number] {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
}

function pointInPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const mapCache = new Map<string, CityMap>();

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) || 19099;
}

function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const KNOWN_BR_CITIES: { name: string; state: string; center: Pos }[] = [
  { name: 'Barretos', state: 'SP', center: [-48.5678, -20.5572] },
  { name: 'Campinas', state: 'SP', center: [-47.0608, -22.9056] },
  { name: 'Ribeirão Preto', state: 'SP', center: [-47.8103, -21.1775] },
  { name: 'Santos', state: 'SP', center: [-46.3336, -23.9608] },
  { name: 'Sorocaba', state: 'SP', center: [-47.4581, -23.5015] },
  { name: 'São José dos Campos', state: 'SP', center: [-45.8872, -23.1791] },
  { name: 'Salvador', state: 'BA', center: [-38.5014, -12.9714] },
  { name: 'Fortaleza', state: 'CE', center: [-38.5267, -3.7319] },
  { name: 'Recife', state: 'PE', center: [-34.877, -8.0476] },
  { name: 'Porto Alegre', state: 'RS', center: [-51.2177, -30.0346] },
  { name: 'Brasília', state: 'DF', center: [-47.8825, -15.7942] },
  { name: 'Manaus', state: 'AM', center: [-60.0217, -3.119] },
  { name: 'Florianópolis', state: 'SC', center: [-48.5482, -27.5954] },
  { name: 'Goiânia', state: 'GO', center: [-49.2648, -16.6869] },
  { name: 'Vitória', state: 'ES', center: [-40.3128, -20.3155] },
  { name: 'Belém', state: 'PA', center: [-48.4902, -1.4558] },
  { name: 'Natal', state: 'RN', center: [-35.2094, -5.7945] },
  { name: 'Maceió', state: 'AL', center: [-35.7089, -9.6658] },
  { name: 'Campo Grande', state: 'MS', center: [-54.6464, -20.4697] },
  { name: 'Cuiabá', state: 'MT', center: [-56.0979, -15.6014] },
  { name: 'Uberlândia', state: 'MG', center: [-48.2772, -18.9186] },
  { name: 'Londrina', state: 'PR', center: [-51.1696, -23.3045] },
  { name: 'Joinville', state: 'SC', center: [-48.8487, -26.3045] },
  { name: 'João Pessoa', state: 'PB', center: [-34.845, -7.1195] },
  { name: 'Aracaju', state: 'SE', center: [-37.0731, -10.9472] },
  { name: 'Teresina', state: 'PI', center: [-42.8016, -5.0892] },
  { name: 'São Luís', state: 'MA', center: [-44.3068, -2.5307] },
];

const BR_STATE_MAP: Record<string, string> = {
  acre: 'AC', alagoas: 'AL', amapa: 'AP', amazonas: 'AM', bahia: 'BA', ceara: 'CE',
  'distrito federal': 'DF', 'espirito santo': 'ES', goias: 'GO', maranhao: 'MA',
  'mato grosso': 'MT', 'mato grosso do sul': 'MS', 'minas gerais': 'MG', para: 'PA',
  paraiba: 'PB', parana: 'PR', pernambuco: 'PE', piaui: 'PI', 'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN', 'rio grande do sul': 'RS', rondonia: 'RO', roraima: 'RR',
  'santa catarina': 'SC', 'sao paulo': 'SP', sergipe: 'SE', tocantins: 'TO',
};

export function makeCustomPreset(name: string, state: string, center: Pos): CityPreset {
  const cleanName = name.trim();
  const cleanState = state.trim().toUpperCase().slice(0, 2) || 'BR';
  const slug = normalizeText(`${cleanName}-${cleanState}`).replace(/[^a-z0-9]+/g, '-');
  return {
    id: `custom:${slug}`,
    name: cleanName,
    state: cleanState,
    region: `Centro · Bairros · Perimetral`,
    center,
    description: `Malha urbana operacional gerada para ${cleanName}, ${cleanState}.`,
    seed: hashString(slug),
  };
}

export async function searchBrazilianCity(rawQuery: string): Promise<CityPreset> {
  const query = rawQuery.trim();
  if (!query) {
    throw new Error('Digite o nome de uma cidade.');
  }

  const norm = normalizeText(query);

  // 1. Check built-in curated presets first
  const presetHit = CITY_PRESETS.find(c => {
    const full = normalizeText(`${c.name}, ${c.state}`);
    return norm === normalizeText(c.name) || norm === full;
  });
  if (presetHit) return presetHit;

  // 2. Check built-in Brazilian cities catalog for instant match
  const catalogHit = KNOWN_BR_CITIES.find(c => {
    const full = normalizeText(`${c.name}, ${c.state}`);
    return norm === normalizeText(c.name) || norm === full || norm === normalizeText(`${c.name} ${c.state}`);
  });
  if (catalogHit) {
    return makeCustomPreset(catalogHit.name, catalogHit.state, catalogHit.center);
  }

  // 3. Query Nominatim OpenStreetMap geocoding API for any Brazilian city
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=br&addressdetails=1&limit=1&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        lon: string;
        lat: string;
        display_name?: string;
        name?: string;
        address?: { city?: string; town?: string; municipality?: string; village?: string; state?: string };
      }[];
      if (Array.isArray(data) && data.length > 0) {
        const hit = data[0];
        const lon = parseFloat(hit.lon);
        const lat = parseFloat(hit.lat);
        if (Number.isFinite(lon) && Number.isFinite(lat)) {
          const cityName =
            hit.address?.city ||
            hit.address?.town ||
            hit.address?.municipality ||
            hit.address?.village ||
            hit.name ||
            query.split(',')[0].trim();
          const stateFull = normalizeText(hit.address?.state || '');
          const explicitUf = query.match(/,\s*([a-zA-Z]{2})\b/)?.[1]?.toUpperCase();
          const uf = BR_STATE_MAP[stateFull] || explicitUf || 'BR';
          return makeCustomPreset(cityName, uf, [lon, lat]);
        }
      }
    }
  } catch {
    clearTimeout(timer);
  }

  // 4. Fallback if user entered valid "Cidade, UF" format while offline
  const ufMatch = query.match(/^(.+),\s*([A-Za-z]{2})$/);
  if (ufMatch) {
    const cityName = ufMatch[1].trim();
    const uf = ufMatch[2].toUpperCase();
    if (Object.values(BR_STATE_MAP).includes(uf) && cityName.length >= 2) {
      const h = hashString(`${cityName}-${uf}`);
      const lon = -49.5 + ((h % 1000) / 1000) * 10;
      const lat = -23.5 + (((h >> 10) % 1000) / 1000) * 12;
      return makeCustomPreset(cityName, uf, [lon, lat]);
    }
  }

  throw new Error('Não encontrei essa cidade. Digite "Cidade, UF" e tente de novo.');
}

function buildDynamicSpec(preset: CityPreset): CitySpec {
  const rand = mulberry32(preset.seed);
  const rot = Math.round((rand() - 0.5) * 26);
  return {
    gridRotationDeg: rot,
    horizontalStreets: [
      'Av. Perimetral Norte',
      'R. Duque de Caxias',
      'R. Sete de Setembro',
      'R. Tiradentes',
      'Av. Brasil',
      'R. XV de Novembro',
      'Av. Independência',
      'R. Marechal Deodoro',
      'R. Rui Barbosa',
      'Av. Presidente Vargas',
      'Av. Contorno Sul',
    ],
    verticalStreets: [
      'Av. das Nações',
      'R. Santos Dumont',
      'R. São José',
      'R. Coronel Almeida',
      'Av. Getúlio Vargas',
      'Av. Dom Pedro II',
      'R. Boa Vista',
      'Av. Rio Branco',
      'R. Floriano Peixoto',
      'R. José Bonifácio',
      'Av. Industrial',
    ],
    diagonalAvenues: [
      { name: 'Av. dos Bandeirantes', from: [1, 1], to: [7, 6] },
      { name: 'Av. da Saudade', from: [4, 4], to: [10, 9] },
      { name: 'Av. Central', from: [0, 7], to: [5, 2] },
    ],
    parks: [
      { name: `Parque Municipal de ${preset.name}`, cx: 560, cy: -520, rx: 250, ry: 185 },
      { name: 'Praça da Matriz', cx: -120, cy: 90, rx: 130, ry: 95 },
    ],
    waters: [
      {
        name: 'Córrego Central',
        points: [
          [-1320, 720],
          [-640, 660],
          [-20, 610],
          [680, 560],
          [1340, 520],
          [1340, 455],
          [680, 495],
          [-20, 545],
          [-640, 595],
          [-1320, 655],
        ],
      },
    ],
    districts: [
      { name: 'Centro', x: -60, y: 180 },
      { name: 'Jardim América', x: -620, y: -320 },
      { name: 'Vila Nova', x: 520, y: 240 },
      { name: 'Bairro Industrial', x: 740, y: -420 },
      { name: 'Alto da Boa Vista', x: -520, y: 460 },
    ],
    places: [
      { id: 'H1', kind: 'hospital', name: `Santa Casa de ${preset.name}`, x: -520, y: 220, capacity: 6 },
      { id: 'H2', kind: 'hospital', name: 'Hospital Municipal', x: 540, y: 140, capacity: 6 },
      { id: 'U1', kind: 'upa', name: 'UPA Central', x: 160, y: -340, capacity: 4 },
      { id: 'U2', kind: 'upa', name: 'UPA Zona Norte', x: -240, y: 580, capacity: 4 },
      { id: 'E1', kind: 'escola', name: `E.E. ${preset.name}`, x: 120, y: 40, capacity: 1 },
      { id: 'E2', kind: 'escola', name: 'EMEF Tiradentes', x: -480, y: -420, capacity: 1 },
      { id: 'E3', kind: 'escola', name: 'Colégio Municipal Central', x: 460, y: -460, capacity: 1 },
    ],
  };
}

export function buildCityMap(presetId: string): CityMap {
  const preset = CITY_PRESETS.find(c => c.id === presetId) ?? CITY_PRESETS[0];
  return buildCityMapForPreset(preset);
}

export function buildCityMapForPreset(preset: CityPreset): CityMap {
  const cached = mapCache.get(preset.id);
  if (cached) return cached;

  const spec = CITY_SPECS[preset.id] ?? buildDynamicSpec(preset);
  const rand = mulberry32(preset.seed);

  const cols = spec.verticalStreets.length; // 11
  const rows = spec.horizontalStreets.length; // 11
  const spacingX = 255; // ~2.55 km across
  const spacingY = 205; // ~2.05 km tall

  const nodes: RoadNode[] = [];
  const edges: RoadEdge[] = [];
  const adj = new Map<number, { to: number; edgeId: number; weight: number }[]>();
  const gridNodeIds: (number | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null)
  );
  const gridMeters: ([number, number] | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null)
  );

  // Determine water exclusion so roads don't cross open bay/lake
  const isInWater = (mx: number, my: number) =>
    spec.waters.some(w => pointInPolygon(mx, my, w.points));

  const addNode = (pos: Pos): number => {
    const id = nodes.length;
    nodes.push({ id, pos });
    adj.set(id, []);
    return id;
  };

  const tierSpeedWeight = (tier: RoadTier) =>
    tier === 'arterial' ? 0.78 : tier === 'avenue' ? 0.9 : 1.05;

  const edgeKeys = new Set<string>();
  const addEdge = (a: number, b: number, street: string, tier: RoadTier) => {
    if (a === b) return;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    const length = distance(nodes[a].pos, nodes[b].pos);
    const id = edges.length;
    edges.push({ id, a, b, street, tier, length });
    const w = length * tierSpeedWeight(tier);
    adj.get(a)!.push({ to: b, edgeId: id, weight: w });
    adj.get(b)!.push({ to: a, edgeId: id, weight: w });
  };

  // Build organic grid intersections
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const gx = (c - (cols - 1) / 2) * spacingX;
      const gy = ((rows - 1) / 2 - r) * spacingY;
      // Subtle organic jitter (keep major central avenues straighter)
      const isMajor = r === 4 || c === 5 || r === 6 || c === 7;
      const jitter = isMajor ? 14 : 34;
      const jx = (rand() - 0.5) * jitter;
      const jy = (rand() - 0.5) * jitter;
      const [rx, ry] = rotateMeters(gx + jx, gy + jy, spec.gridRotationDeg);

      if (isInWater(rx, ry)) continue;
      const pos = metersToPos(preset.center, rx, ry);
      gridNodeIds[r][c] = addNode(pos);
      gridMeters[r][c] = [rx, ry];
    }
  }

  // Horizontal edges
  for (let r = 0; r < rows; r++) {
    const tier: RoadTier = r === 4 || r === 6 ? 'arterial' : r % 2 === 0 ? 'avenue' : 'street';
    const name = spec.horizontalStreets[r];
    for (let c = 0; c < cols - 1; c++) {
      const a = gridNodeIds[r][c];
      const b = gridNodeIds[r][c + 1];
      if (a === null || b === null) continue;
      // Small occasional side-street break for organic block variety (never break arterials)
      if (tier === 'street' && rand() < 0.08) continue;
      addEdge(a, b, name, tier);
    }
  }

  // Vertical edges
  for (let c = 0; c < cols; c++) {
    const tier: RoadTier = c === 5 || c === 7 ? 'arterial' : c % 2 === 0 ? 'avenue' : 'street';
    const name = spec.verticalStreets[c];
    for (let r = 0; r < rows - 1; r++) {
      const a = gridNodeIds[r][c];
      const b = gridNodeIds[r + 1][c];
      if (a === null || b === null) continue;
      if (tier === 'street' && rand() < 0.08) continue;
      addEdge(a, b, name, tier);
    }
  }

  // Diagonal signature avenues
  for (const diag of spec.diagonalAvenues) {
    const [c0, r0] = diag.from;
    const [c1, r1] = diag.to;
    const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
    let prev: number | null = null;
    for (let i = 0; i <= steps; i++) {
      const c = Math.round(c0 + ((c1 - c0) * i) / steps);
      const r = Math.round(r0 + ((r1 - r0) * i) / steps);
      const id = gridNodeIds[r]?.[c] ?? null;
      if (id !== null && prev !== null) {
        addEdge(prev, id, diag.name, 'arterial');
      }
      if (id !== null) prev = id;
    }
  }

  // Ensure connectivity: keep only the largest connected component so A* NEVER fails
  const visited = new Set<number>();
  let largestComp: Set<number> = new Set();
  for (const node of nodes) {
    if (visited.has(node.id)) continue;
    const comp = new Set<number>();
    const queue = [node.id];
    comp.add(node.id);
    visited.add(node.id);
    while (queue.length) {
      const curr = queue.shift()!;
      for (const next of adj.get(curr) || []) {
        if (!visited.has(next.to)) {
          visited.add(next.to);
          comp.add(next.to);
          queue.push(next.to);
        }
      }
    }
    if (comp.size > largestComp.size) largestComp = comp;
  }

  const validEdges = edges.filter(e => largestComp.has(e.a) && largestComp.has(e.b));

  // Build visual city blocks, parks, and water polygons
  const polygons: LandPolygon[] = [];
  const landmarks: LandmarkLabel[] = [];

  // City blocks inset inside grid quads
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const m00 = gridMeters[r][c];
      const m10 = gridMeters[r][c + 1];
      const m11 = gridMeters[r + 1][c + 1];
      const m01 = gridMeters[r + 1][c];
      if (!m00 || !m10 || !m11 || !m01) continue;
      const cx = (m00[0] + m10[0] + m11[0] + m01[0]) / 4;
      const cy = (m00[1] + m10[1] + m11[1] + m01[1]) / 4;
      const inset = 0.78;
      const quad: [number, number][] = [m00, m10, m11, m01].map(([x, y]) => [
        cx + (x - cx) * inset,
        cy + (y - cy) * inset,
      ]);
      polygons.push({
        kind: 'block',
        points: quad.map(([x, y]) => metersToPos(preset.center, x, y)),
      });
    }
  }

  // Parks
  for (const p of spec.parks) {
    const pts: Pos[] = [];
    const sides = 10;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const wob = 0.86 + rand() * 0.24;
      pts.push(metersToPos(preset.center, p.cx + Math.cos(a) * p.rx * wob, p.cy + Math.sin(a) * p.ry * wob));
    }
    polygons.push({ kind: 'park', name: p.name, points: pts });
    landmarks.push({ name: p.name, pos: metersToPos(preset.center, p.cx, p.cy), kind: 'park' });
  }

  // Water bodies
  for (const w of spec.waters) {
    const pts = w.points.map(([x, y]) => metersToPos(preset.center, x, y));
    polygons.push({ kind: 'water', name: w.name, points: pts });
    const cx = w.points.reduce((s, p) => s + p[0], 0) / w.points.length;
    const cy = w.points.reduce((s, p) => s + p[1], 0) / w.points.length;
    landmarks.push({ name: w.name, pos: metersToPos(preset.center, cx, cy), kind: 'water' });
  }

  // District labels
  for (const d of spec.districts) {
    landmarks.push({ name: d.name, pos: metersToPos(preset.center, d.x, d.y), kind: 'district' });
  }

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const n of nodes) {
    if (!largestComp.has(n.id)) continue;
    if (n.pos[0] < minLon) minLon = n.pos[0];
    if (n.pos[0] > maxLon) maxLon = n.pos[0];
    if (n.pos[1] < minLat) minLat = n.pos[1];
    if (n.pos[1] > maxLat) maxLat = n.pos[1];
  }

  const cityMap: CityMap = {
    preset,
    nodes,
    edges: validEdges,
    adj,
    polygons,
    landmarks,
    places: [],
    bounds: { minLon, maxLon, minLat, maxLat },
  };

  // Snap public places (hospitals, UPAs, schools) cleanly onto city streets
  cityMap.places = spec.places.map(p => {
    const raw = metersToPos(preset.center, p.x, p.y);
    const snapped = snapToStreet(cityMap, raw);
    return {
      id: p.id,
      kind: p.kind,
      name: p.name,
      pos: snapped.pos,
      capacity: p.capacity,
      free: p.capacity,
    };
  });

  mapCache.set(preset.id, cityMap);
  return cityMap;
}

function projectPointOnSegment(p: Pos, a: Pos, b: Pos): { pos: Pos; t: number; dist: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-14) return { pos: [...a], t: 0, dist: distance(p, a) };
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  const proj: Pos = [a[0] + dx * t, a[1] + dy * t];
  return { pos: proj, t, dist: distance(p, proj) };
}

export function snapToStreet(
  map: CityMap,
  rawPos: Pos
): { pos: Pos; street: string; edge: RoadEdge; nearestNode: number } {
  let bestEdge = map.edges[0];
  let bestPos: Pos = map.nodes[bestEdge.a].pos;
  let bestDist = Infinity;
  let bestT = 0;

  for (const edge of map.edges) {
    const a = map.nodes[edge.a].pos;
    const b = map.nodes[edge.b].pos;
    const proj = projectPointOnSegment(rawPos, a, b);
    if (proj.dist < bestDist) {
      bestDist = proj.dist;
      bestPos = proj.pos;
      bestEdge = edge;
      bestT = proj.t;
    }
  }

  const nearestNode = bestT < 0.5 ? bestEdge.a : bestEdge.b;
  return { pos: bestPos, street: bestEdge.street, edge: bestEdge, nearestNode };
}

export function findRoute(map: CityMap, from: Pos, to: Pos): Pos[] {
  const startSnap = snapToStreet(map, from);
  const endSnap = snapToStreet(map, to);

  // Same edge shortcut
  if (startSnap.edge.id === endSnap.edge.id) {
    return [endSnap.pos, to];
  }

  const startNode = startSnap.nearestNode;
  const endNode = endSnap.nearestNode;

  // A* pathfinding
  const open = new Set<number>([startNode]);
  const cameFrom = new Map<number, number>();
  const gScore = new Map<number, number>([[startNode, 0]]);
  const fScore = new Map<number, number>([
    [startNode, distance(map.nodes[startNode].pos, map.nodes[endNode].pos) * 0.78],
  ]);

  while (open.size > 0) {
    let current = -1;
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        current = id;
      }
    }
    if (current === endNode) break;
    open.delete(current);

    const currG = gScore.get(current) ?? Infinity;
    for (const neighbor of map.adj.get(current) || []) {
      const tentative = currG + neighbor.weight;
      if (tentative < (gScore.get(neighbor.to) ?? Infinity)) {
        cameFrom.set(neighbor.to, current);
        gScore.set(neighbor.to, tentative);
        const h = distance(map.nodes[neighbor.to].pos, map.nodes[endNode].pos) * 0.78;
        fScore.set(neighbor.to, tentative + h);
        open.add(neighbor.to);
      }
    }
  }

  const nodePath: number[] = [];
  let curr: number | undefined = endNode;
  while (curr !== undefined) {
    nodePath.push(curr);
    if (curr === startNode) break;
    curr = cameFrom.get(curr);
  }
  nodePath.reverse();

  const path: Pos[] = [];
  if (distance(from, startSnap.pos) > 3) {
    path.push(startSnap.pos);
  }
  for (const id of nodePath) {
    const p = map.nodes[id].pos;
    if (path.length === 0 || distance(path[path.length - 1], p) > 4) {
      path.push(p);
    }
  }
  if (distance(path[path.length - 1] ?? from, endSnap.pos) > 4) {
    path.push(endSnap.pos);
  }
  if (distance(path[path.length - 1] ?? from, to) > 2) {
    path.push(to);
  }
  return path.length ? path : [to];
}

export function pickRandomCallLocation(
  map: CityMap,
  avoidPositions: Pos[],
  focusPositions: Pos[],
  expandCityWide: boolean
): { street: string; pos: Pos } {
  const candidates = map.edges;
  for (let attempt = 0; attempt < 30; attempt++) {
    const edge = candidates[Math.floor(Math.random() * candidates.length)];
    const a = map.nodes[edge.a].pos;
    const b = map.nodes[edge.b].pos;
    const t = 0.2 + Math.random() * 0.6;
    const pos: Pos = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

    // Keep slight distance from existing active calls
    if (avoidPositions.some(p => distance(p, pos) < 220)) continue;

    // In Phase 1, bias slightly closer to player bases so first PM unit isn't overwhelmed by far corners
    if (!expandCityWide && focusPositions.length > 0 && attempt < 18) {
      const minD = Math.min(...focusPositions.map(p => distance(p, pos)));
      if (minD > 1150) continue;
    }

    const num = Math.floor(120 + Math.random() * 2400);
    return { street: `${edge.street}, ${num}`, pos };
  }

  const fallback = candidates[Math.floor(Math.random() * candidates.length)];
  const a = map.nodes[fallback.a].pos;
  const b = map.nodes[fallback.b].pos;
  return {
    street: `${fallback.street}, ${Math.floor(150 + Math.random() * 1900)}`,
    pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
  };
}
