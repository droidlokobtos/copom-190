import {
  CivilInvestigation,
  DEFAULT_EMERGENCY_CONFIG,
  EagleDeploymentRecord,
  EmergencySystemConfig,
  InvestigationStatus,
  SupportRequestEntry,
  UnitHistoryEntry,
  UnitMember,
  canAgencySupportCall,
  generateUnitRoster,
  getAllowedSupportAgencies,
  getUnitPermissions,
  isCriminalOccurrenceTitle,
} from './emergencySystem';
import {
  VehicleSkin,
  getDefaultVehicleType,
  parseVehicleSkinToken,
} from './vehicleSkins';

export type Agency = 'PM' | 'GM' | 'PC' | 'AGUIA' | 'BOMBEIROS' | 'SAMU' | 'DC';
export type Place = {
  id: string;
  kind: 'escola' | 'hospital' | 'upa';
  name: string;
  pos: Pos;
  capacity: number;
  free: number;
  shelter?: boolean;
};
export type Pos = [number, number]; // [lon, lat]
export type Base = { id: string; agency: Agency; pos: Pos; name?: string };
export type Vehicle = {
  id: string;
  agency: Agency;
  base: string;
  pos: Pos;
  status: 'disponivel' | 'deslocando' | 'no_local' | 'retornando' | 'transportando' | 'manutencao';
  fuel?: number;
  km?: number;
  skin?: string;
  vehicleType?: string;
  school?: string;
  until?: number;
  call?: string;
  dest?: Pos;
  path?: Pos[];
  members?: UnitMember[];
  permissions?: string[];
  history?: UnitHistoryEntry[];
};
export type Call = {
  id: string;
  title: string;
  street: string;
  pos: Pos;
  priority: 'Crítica' | 'Alta' | 'Média';
  needs: Agency[];
  work: number;
  done: boolean;
  openedAt: number;
  displaced?: number;
  checked?: boolean;
  arrivedAt?: number;
  denied?: boolean;
  lost?: boolean;
  request?: { from: string; agency: Agency };
  supportHistory?: SupportRequestEntry[];
  requiresInvestigation?: boolean;
  investigationId?: string;
  eagleDeployed?: boolean;
};
export type LedgerEntry = { text: string; value: number };
export type Game = {
  city: string;
  uf?: string;
  center: Pos;
  time: number;
  nextCallAt: number;
  money: number;
  resolved: number;
  seq: number;
  places?: Place[];
  floodUntil?: number;
  nextBill?: number;
  ledger?: LedgerEntry[];
  pendingFlood?: number;
  investigations?: CivilInvestigation[];
  eagleDeployments?: EagleDeploymentRecord[];
  eagleBasePos?: Pos;
  eagleBaseName?: string;
  bases: Base[];
  vehicles: Vehicle[];
  calls: Call[];
  log: string[];
};

export const AGENCIES: Record<
  Agency,
  { name: string; short: string; phone: string; color: string; base: number; car: number }
> = {
  PM: { name: 'Polícia Militar', short: 'PM', phone: '190', color: '#3b82f6', base: 60000, car: 25000 },
  GM: {
    name: 'Guarda Civil Municipal',
    short: 'GCM',
    phone: '153',
    color: '#0f766e',
    base: 45000,
    car: 20000,
  },
  PC: { name: 'Polícia Civil', short: 'PC', phone: '197', color: '#475569', base: 60000, car: 25000 },
  AGUIA: {
    name: 'Helicóptero Águia',
    short: 'ÁGUIA',
    phone: '190',
    color: '#06b6d4',
    base: 140000,
    car: 90000,
  },
  BOMBEIROS: {
    name: 'Corpo de Bombeiros',
    short: 'BM',
    phone: '193',
    color: '#ef4444',
    base: 90000,
    car: 45000,
  },
  SAMU: { name: 'SAMU', short: 'SAMU', phone: '192', color: '#f59e0b', base: 80000, car: 35000 },
  DC: { name: 'Defesa Civil', short: 'DC', phone: '199', color: '#ea580c', base: 50000, car: 22000 },
};

export const CALL_WORK_TOTAL = 600;
export const FAST_RESPONSE_WINDOW = 1800;
export const SCHOOL_GUARD_DURATION = 1800;
export const SCHOOL_GUARD_REWARD = 2000;
export const SHELTER_COST = 5000;
export const SHELTER_CAPACITY = 40;
export const FLOOD_RADIUS_METERS = 400;
export const MAINTENANCE_KM_LIMIT = 40;
export const MAINTENANCE_COST = 1500;
export const MAINTENANCE_DURATION = 1800;
export const CALL_TIMEOUT_BY_PRIORITY: Record<Call['priority'], number> = {
  Crítica: 3600,
  Alta: 5400,
  Média: 7200,
};

export interface VehicleSkinPreset {
  id: string;
  name: string;
  body: string;
  stripe: string;
}

export const VEHICLE_SKINS: VehicleSkinPreset[] = [
  { id: 'tatico', name: 'Tático Chumbo', body: '#334155', stripe: '#cbd5e1' },
  { id: 'faixa_branca', name: 'Branco / Vermelho', body: '#f1f5f9', stripe: '#dc2626' },
  { id: 'rodoviaria', name: 'Rodoviário', body: '#eab308', stripe: '#1d4ed8' },
  { id: 'azul_metro', name: 'Azul Metropolitano', body: '#0284c7', stripe: '#facc15' },
  { id: 'resgate', name: 'Resgate Vermelho', body: '#dc2626', stripe: '#f8fafc' },
  { id: 'uti_movel', name: 'UTI Móvel', body: '#f8fafc', stripe: '#f97316' },
  { id: 'alta_vis', name: 'Alta Visibilidade', body: '#ea580c', stripe: '#1e3a8a' },
];

// Estados com viatura própria da PM; os demais usam a genérica
export const PM_STATES = ['sp', 'rj', 'mg'];

export function defaultSkin(agency: Agency, uf = ''): string {
  const normalizedUf = uf.trim().toLowerCase();
  if (agency === 'PM') {
    const name = PM_STATES.includes(normalizedUf) ? `pm_${normalizedUf}` : 'pm';
    return `/skins/${name}.webp`;
  }
  const map: Record<Exclude<Agency, 'PM'>, string> = {
    BOMBEIROS: 'bombeiros',
    SAMU: 'samu',
    GM: 'guarda_municipal',
    DC: 'defesa_civil',
    PC: 'policia_civil',
    AGUIA: 'aguia',
  };
  return `/skins/${map[agency]}.webp`;
}

export function resolveVehicleSkin(
  v: Vehicle,
  library?: { id: string; name: string; data: string }[],
  vehicleSkins?: VehicleSkin[],
  allVehicles?: Vehicle[],
  uf = ''
): {
  body: string;
  stripe?: string;
  imageUrl?: string;
  name: string;
} {
  const normalizedUf = uf.trim().toLowerCase();
  const defaultLabel =
    v.agency === 'PM' && PM_STATES.includes(normalizedUf)
      ? `Padrão PM-${normalizedUf.toUpperCase()}`
      : `Padrão ${AGENCIES[v.agency].short}`;
  const fallbackImage = defaultSkin(v.agency, normalizedUf);

  const chosen = v.skin ?? allVehicles?.find(x => x.agency === v.agency && x.skin)?.skin;
  if (!chosen) {
    return { body: AGENCIES[v.agency].color, imageUrl: fallbackImage, name: defaultLabel };
  }
  const tokenId = parseVehicleSkinToken(chosen);
  if (vehicleSkins && vehicleSkins.length > 0) {
    const targetId = tokenId ?? chosen;
    const indiv = vehicleSkins.find(s => s.id === targetId);
    if (indiv) {
      if (indiv.customizationType !== 'PADRAO' && indiv.fileUrl) {
        return {
          body: AGENCIES[v.agency].color,
          imageUrl: indiv.fileUrl,
          name: indiv.officialName,
        };
      }
      return {
        body: AGENCIES[v.agency].color,
        imageUrl: fallbackImage,
        name: indiv.officialName,
      };
    }
  }
  const libMatch = library?.find(k => k.id === chosen);
  if (libMatch) {
    return { body: AGENCIES[v.agency].color, imageUrl: libMatch.data, name: libMatch.name };
  }
  const preset = VEHICLE_SKINS.find(s => s.id === chosen);
  if (preset) {
    return { body: preset.body, stripe: preset.stripe, name: preset.name };
  }
  if (/^(data:image\/|https?:\/\/|\/)/i.test(chosen)) {
    return { body: AGENCIES[v.agency].color, imageUrl: chosen, name: 'Imagem personalizada' };
  }
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(chosen)) {
    return { body: chosen, stripe: '#f8fafc', name: 'Personalizada' };
  }
  return { body: AGENCIES[v.agency].color, imageUrl: fallbackImage, name: defaultLabel };
}

export const unlocked = (_g: Game): Agency[] => [
  'PM',
  'GM',
  'PC',
  'AGUIA',
  'BOMBEIROS',
  'SAMU',
  'DC',
];

const TYPES: [string, Agency[], Call['priority']][] = [
  ['Perturbação do sossego', ['PM'], 'Média'],
  ['Furto em comércio', ['PM'], 'Média'],
  ['Briga em via pública', ['PM'], 'Alta'],
  ['Roubo em andamento', ['PM'], 'Crítica'],
  ['Dano ao patrimônio público', ['GM'], 'Média'],
  ['Apoio ostensivo conjunto em praça', ['GM', 'PM'], 'Média'],
  ['Registro de crime para investigação', ['PC'], 'Média'],
  ['Estelionato e fraude bancária', ['PC'], 'Alta'],
  ['Investigação de receptação', ['PC', 'PM'], 'Alta'],
  ['Risco estrutural em residência', ['DC'], 'Alta'],
  ['Incêndio residencial', ['BOMBEIROS', 'PM'], 'Crítica'],
  ['Queda de árvore', ['BOMBEIROS'], 'Média'],
  ['Mal súbito', ['SAMU'], 'Alta'],
  ['Acidente com vítima presa', ['SAMU', 'BOMBEIROS', 'PM'], 'Crítica'],
];

export const newGame = (city: string, center: Pos, places?: Place[], uf?: string): Game => ({
  city,
  uf: uf ? uf.toLowerCase() : undefined,
  center,
  time: 8 * 3600,
  nextCallAt: 8 * 3600 + 120,
  money: 300000,
  resolved: 0,
  seq: 1,
  places: places ? structuredClone(places) : undefined,
  ledger: [],
  investigations: [],
  eagleDeployments: [],
  bases: [],
  vehicles: [],
  calls: [],
  log: ['Central ativa. Construa sua primeira base no mapa.'],
});

const say = (g: Game, msg: string) => {
  const h = String(Math.floor(g.time / 3600) % 24).padStart(2, '0');
  const m = String(Math.floor(g.time / 60) % 60).padStart(2, '0');
  g.log = [`${h}:${m}  ${msg}`, ...g.log].slice(0, 60);
};

const book = (g: Game, value: number, text: string) => {
  const rounded = Math.round(value);
  g.money += rounded;
  g.ledger = [{ text, value: rounded }, ...(g.ledger ?? [])].slice(0, 30);
};

export function build(g: Game, agency: Agency, pos: Pos, customName?: string): Game {
  const a = AGENCIES[agency];
  if (!unlocked(g).includes(agency) || g.money < a.base + a.car) return g;
  const n = structuredClone(g);
  const base = agency === 'AGUIA' ? `B-AGUIA-${n.seq++}` : `B${n.seq++}`;
  const vId = agency === 'AGUIA' ? `AGUIA-${n.seq++}` : `${agency}-${n.seq++}`;
  n.bases.push({
    id: base,
    agency,
    pos,
    name: customName || (agency === 'AGUIA' ? n.eagleBaseName || 'Base Aérea Águia' : undefined),
  });
  const existingAgencyUnits = n.vehicles.filter(x => x.agency === agency).length;
  n.vehicles.push({
    id: vId,
    agency,
    base,
    pos,
    status: 'disponivel',
    fuel: 100,
    km: 0,
    vehicleType: getDefaultVehicleType(agency, existingAgencyUnits),
    members: generateUnitRoster(agency, vId),
    permissions: getUnitPermissions(agency),
    history: [],
  });
  if (agency === 'AGUIA') {
    n.eagleBasePos = [pos[0], pos[1]];
    if (customName) n.eagleBaseName = customName;
  }
  book(n, -(a.base + a.car), `Base: ${a.name}`);
  say(
    n,
    agency === 'AGUIA'
      ? `Base Aérea do Helicóptero Águia instalada (${vId} pronto para acionamento).`
      : `Base de ${a.name} construída com 1 unidade (${vId}).`
  );
  return n;
}

export function buyVehicle(g: Game, baseId: string): Game {
  const b = g.bases.find(x => x.id === baseId);
  if (!b || g.money < AGENCIES[b.agency].car) return g;
  if (g.vehicles.filter(v => v.base === baseId).length >= 4) return g;
  const n = structuredClone(g);
  const vId = b.agency === 'AGUIA' ? `AGUIA-${n.seq++}` : `${b.agency}-${n.seq++}`;
  const existingAgencyUnits = n.vehicles.filter(x => x.agency === b.agency).length;
  n.vehicles.push({
    id: vId,
    agency: b.agency,
    base: b.id,
    pos: b.pos,
    status: 'disponivel',
    fuel: 100,
    km: 0,
    vehicleType: getDefaultVehicleType(b.agency, existingAgencyUnits),
    members: generateUnitRoster(b.agency, vId),
    permissions: getUnitPermissions(b.agency),
    history: [],
  });
  book(n, -AGENCIES[b.agency].car, `Unidade: ${AGENCIES[b.agency].name}`);
  say(n, `Nova unidade ${vId} alocada na base ${b.id}.`);
  return n;
}

export function configureEagleBase(g: Game, pos: Pos, baseName?: string): Game {
  const n = structuredClone(g);
  const label = (baseName?.trim() || n.eagleBaseName || 'Base Aérea Águia · Heliponto Tático').slice(
    0,
    100
  );
  n.eagleBasePos = [pos[0], pos[1]];
  n.eagleBaseName = label;

  const existingBase = n.bases.find(b => b.agency === 'AGUIA');
  if (existingBase) {
    existingBase.pos = [pos[0], pos[1]];
    existingBase.name = label;
    for (const v of n.vehicles) {
      if (v.agency === 'AGUIA' && v.base === existingBase.id && v.status === 'disponivel') {
        v.pos = [pos[0], pos[1]];
      }
    }
    say(n, `Base do Helicóptero Águia reposicionada: ${label}.`);
  } else {
    const baseId = `B-AGUIA-${n.seq++}`;
    const unitId = `AGUIA-${n.seq++}`;
    n.bases.push({ id: baseId, agency: 'AGUIA', pos: [pos[0], pos[1]], name: label });
    n.vehicles.push({
      id: unitId,
      agency: 'AGUIA',
      base: baseId,
      pos: [pos[0], pos[1]],
      status: 'disponivel',
      fuel: 100,
      km: 0,
      vehicleType: 'Helicóptero Águia',
      members: generateUnitRoster('AGUIA', unitId),
      permissions: getUnitPermissions('AGUIA'),
      history: [],
    });
    say(n, `Base Aérea Águia configurada (${label}) com aeronave ${unitId} disponível.`);
  }
  return n;
}

export function deployEagleToCall(
  g: Game,
  callId: string,
  triggeredBy: 'SISTEMA' | 'ADMIN_MASTER' = 'SISTEMA'
): Game {
  const targetCall = g.calls.find(c => c.id === callId && !c.done);
  if (!targetCall) return g;
  const eagle = g.vehicles.find(v => v.agency === 'AGUIA' && v.status === 'disponivel');
  if (!eagle) return g;

  const n = structuredClone(g);
  const c = n.calls.find(x => x.id === callId)!;
  const v = n.vehicles.find(x => x.id === eagle.id)!;

  Object.assign(v, {
    status: 'deslocando',
    call: c.id,
    school: undefined,
    until: undefined,
    dest: [c.pos[0], c.pos[1]] as Pos,
    path: [[c.pos[0], c.pos[1]] as Pos], // Direct flight line
  });
  c.eagleDeployed = true;
  c.supportHistory = [
    ...(c.supportHistory ?? []),
    {
      from: triggeredBy === 'ADMIN_MASTER' ? 'Admin Master' : 'Central 190',
      agency: 'AGUIA' as Agency,
      status: 'AUTORIZADO' as const,
      time: n.time,
    },
  ].slice(-20);

  const depId = `AGD-${n.seq++}`;
  const depRecord: EagleDeploymentRecord = {
    id: depId,
    unitId: v.id,
    callId: c.id,
    callTitle: c.title,
    triggeredBy,
    status: 'EM_VOO',
    startedAt: n.time,
  };
  n.eagleDeployments = [depRecord, ...(n.eagleDeployments ?? [])].slice(0, 50);

  say(
    n,
    `Helicóptero ${v.id} acionado (${triggeredBy === 'ADMIN_MASTER' ? 'Admin Master' : 'Sistema'}) em apoio aéreo a ${c.id}.`
  );
  return n;
}

export function requestManualSupport(
  g: Game,
  callId: string,
  agency: Agency,
  fromLabel = 'Central 190',
  cfg: EmergencySystemConfig = DEFAULT_EMERGENCY_CONFIG,
  triggeredBy: 'SISTEMA' | 'ADMIN_MASTER' = 'SISTEMA'
): Game {
  const c0 = g.calls.find(c => c.id === callId && !c.done);
  if (!c0) return g;
  if (agency === 'AGUIA') {
    return deployEagleToCall(g, callId, triggeredBy);
  }
  if (!canAgencySupportCall(agency, c0.needs, cfg)) return g;

  const n = structuredClone(g);
  const c = n.calls.find(x => x.id === callId)!;
  if (!c.needs.includes(agency)) {
    c.needs.push(agency);
  }
  c.supportHistory = [
    ...(c.supportHistory ?? []),
    { from: fromLabel, agency, status: 'AUTORIZADO' as const, time: n.time },
  ].slice(-20);

  // Respect DISPATCH_CONFIG.allowAutomaticDispatch = false for PM and GM (assisted dispatch only)
  if (agency === 'PM' || agency === 'GM') {
    say(
      n,
      `Apoio de ${AGENCIES[agency].name} incluído em ${c.id}. Aguardando confirmação do operador (Despacho Assistido).`
    );
    return n;
  }

  // Auto-assign nearest available unit of non-PM/GCM supporting agency if one is ready
  const nearest = findNearestAvailableVehicle(n, agency, c.pos);
  if (nearest) {
    Object.assign(nearest, {
      status: 'deslocando',
      call: c.id,
      school: undefined,
      until: undefined,
      dest: [c.pos[0], c.pos[1]] as Pos,
      path: undefined,
    });
    say(n, `Apoio integrado: ${nearest.id} (${AGENCIES[agency].short}) despachada para ${c.id}.`);
  } else {
    say(n, `Apoio de ${AGENCIES[agency].name} incluído em ${c.id}. Despache uma unidade.`);
  }
  return n;
}

export function assignInvestigationToCivilPolice(
  g: Game,
  callId: string,
  unitId?: string
): Game {
  const call = g.calls.find(c => c.id === callId);
  if (!call) return g;
  const existing = (g.investigations ?? []).find(inv => inv.callId === callId);
  if (existing) return g;

  const n = structuredClone(g);
  const c = n.calls.find(x => x.id === callId)!;
  const pcUnit =
    (unitId ? n.vehicles.find(v => v.id === unitId && v.agency === 'PC') : undefined) ??
    n.vehicles.find(v => v.agency === 'PC' && v.status === 'disponivel') ??
    n.vehicles.find(v => v.agency === 'PC');

  const assignedUnitId = pcUnit?.id ?? 'PC-DELEGACIA';
  const investigators =
    pcUnit?.members && pcUnit.members.length > 0
      ? pcUnit.members
      : generateUnitRoster('PC', assignedUnitId);

  const invId = `INV-${n.seq++}`;
  const newInv: CivilInvestigation = {
    id: invId,
    callId: c.id,
    callTitle: c.title,
    street: c.street,
    priority: c.priority,
    assignedUnitId,
    investigators,
    status: 'DESIGNADA',
    notes: `Ocorrência ${c.id} (${c.title}) em ${c.street} encaminhada automaticamente para análise da Polícia Civil.`,
    report: '',
    timeline: [
      {
        time: n.time,
        text: `Investigação ${invId} aberta e designada à unidade ${assignedUnitId}.`,
      },
    ],
    createdAt: n.time,
    updatedAt: n.time,
  };

  c.requiresInvestigation = true;
  c.investigationId = invId;
  n.investigations = [newInv, ...(n.investigations ?? [])].slice(0, 60);

  if (pcUnit) {
    pcUnit.history = [
      { callId: c.id, title: c.title, role: 'INVESTIGACAO' as const, time: n.time },
      ...(pcUnit.history ?? []),
    ].slice(0, 30);
  }

  say(n, `Polícia Civil (${assignedUnitId}) recebeu investigação ${invId} referente a ${c.id}.`);
  return n;
}

export function updateInvestigation(
  g: Game,
  investigationId: string,
  patch: {
    status?: InvestigationStatus;
    notes?: string;
    report?: string;
    timelineText?: string;
  }
): Game {
  const target = (g.investigations ?? []).find(inv => inv.id === investigationId);
  if (!target) return g;

  const n = structuredClone(g);
  const inv = n.investigations!.find(x => x.id === investigationId)!;
  const wasClosed = inv.status === 'CONCLUIDA';

  if (patch.notes !== undefined) inv.notes = patch.notes.slice(0, 800);
  if (patch.report !== undefined) inv.report = patch.report.slice(0, 1200);
  if (patch.status && patch.status !== inv.status) {
    inv.status = patch.status;
    inv.timeline.push({
      time: n.time,
      text:
        patch.timelineText ||
        `Andamento atualizado para: ${patch.status.replace(/_/g, ' ')}.`,
    });
  } else if (patch.timelineText) {
    inv.timeline.push({ time: n.time, text: patch.timelineText.slice(0, 200) });
  }
  inv.timeline = inv.timeline.slice(-15);
  inv.updatedAt = n.time;

  if (!wasClosed && inv.status === 'CONCLUIDA') {
    book(n, 3500, `Inquérito concluído: ${inv.id}`);
    say(n, `Polícia Civil concluiu o relatório de ${inv.id} (${inv.callId}). Verba: R$ 3.500.`);
  }
  return n;
}

export function setVehicleSkin(
  g: Game,
  vehicleId: string,
  skin?: string,
  library?: { id: string; name: string; data: string }[],
  vehicleSkins?: VehicleSkin[]
): Game {
  const target = g.vehicles.find(v => v.id === vehicleId);
  if (!target || target.skin === skin) return g;
  const n = structuredClone(g);
  const v = n.vehicles.find(x => x.id === vehicleId)!;
  v.skin = skin;
  const resolved = resolveVehicleSkin(v, library, vehicleSkins, n.vehicles, n.uf);
  say(n, `Pintura de ${v.id} alterada para ${resolved.name}.`);
  return n;
}

export function setVehicleType(g: Game, vehicleId: string, vehicleType: string): Game {
  const target = g.vehicles.find(v => v.id === vehicleId);
  if (!target || target.vehicleType === vehicleType) return g;
  const n = structuredClone(g);
  const v = n.vehicles.find(x => x.id === vehicleId)!;
  v.vehicleType = vehicleType.slice(0, 80);
  say(n, `Tipo operacional de ${v.id} definido como ${v.vehicleType}.`);
  return n;
}

export function startFlood(g: Game): Game {
  if (!g.bases.some(b => b.agency === 'DC') || g.time < (g.floodUntil ?? 0)) return g;
  const n = structuredClone(g);
  n.floodUntil = n.time + 3600;
  n.pendingFlood = 3;
  say(n, 'ALERTA: chuva forte com risco de enchente. Abra abrigos.');
  return n;
}

export function openShelter(g: Game, schoolId: string): Game {
  const s = g.places?.find(p => p.id === schoolId);
  if (!s || s.kind !== 'escola' || s.shelter || g.money < SHELTER_COST) return g;
  const n = structuredClone(g);
  Object.assign(n.places!.find(p => p.id === schoolId)!, {
    shelter: true,
    capacity: SHELTER_CAPACITY,
    free: SHELTER_CAPACITY,
  });
  book(n, -SHELTER_COST, 'Abertura de abrigo');
  say(n, `Abrigo aberto em ${s.name}: 40 vagas.`);
  return n;
}

export function addCall(g: Game, street: string, pos: Pos, flood = false): Game {
  const builtAgencies = new Set(g.bases.map(b => b.agency));
  const eligible = TYPES.filter(t => t[1].every(a => builtAgencies.has(a)));
  const fallback = TYPES.filter(t => t[1].every(a => a === 'PM' || builtAgencies.has(a)));
  const options = eligible.length > 0 ? eligible : fallback.length > 0 ? fallback : TYPES.slice(0, 4);
  const [title, needs, priority]: [string, Agency[], Call['priority']] = flood
    ? ['Alagamento com famílias isoladas', ['DC', 'BOMBEIROS'], 'Crítica']
    : options[Math.floor(Math.random() * options.length)];
  const n = structuredClone(g);
  const id = `OC-${n.seq++}`;
  n.calls.push({
    id,
    title,
    street,
    pos,
    priority,
    needs: [...needs],
    work: CALL_WORK_TOTAL,
    done: false,
    openedAt: n.time,
    displaced: flood ? 5 + Math.floor(Math.random() * 16) : undefined,
    requiresInvestigation: isCriminalOccurrenceTitle(title) || needs.includes('PC'),
    supportHistory: [],
  });
  if (flood) n.pendingFlood = Math.max(0, (n.pendingFlood ?? 0) - 1);
  say(n, `${id} recebida: ${title}, ${street}.`);
  return n;
}

export interface DispatchOptions {
  allowPatrolReturn?: boolean;
  allowReassignOccupied?: boolean;
  operatorLabel?: string;
}

export function dispatch(
  g: Game,
  vehicleId: string,
  callId: string,
  options?: DispatchOptions
): Game {
  const n = structuredClone(g);
  const v = n.vehicles.find(x => x.id === vehicleId);
  const c = n.calls.find(x => x.id === callId);
  if (!v || !c || c.done) return g;

  const isAvailable = v.status === 'disponivel';
  const isPatrolReturn = Boolean(options?.allowPatrolReturn && v.status === 'retornando');
  const isReassignable = Boolean(
    options?.allowReassignOccupied &&
      (v.status === 'deslocando' || v.status === 'no_local')
  );

  if (!isAvailable && !isPatrolReturn && !isReassignable) return g;

  const previousCallId = v.call;
  Object.assign(v, {
    status: 'deslocando',
    call: c.id,
    school: undefined,
    until: undefined,
    dest: [c.pos[0], c.pos[1]] as Pos,
    path: undefined,
  });

  if (isReassignable && previousCallId && previousCallId !== c.id) {
    say(
      n,
      `COPOM (${options?.operatorLabel || 'Operador'}): remanejamento autorizado — ${v.id} redirecionada de ${previousCallId} para ${c.id}.`
    );
  } else if (options?.operatorLabel) {
    say(n, `COPOM (${options.operatorLabel}): ${v.id} autorizada e despachada para ${c.id}.`);
  } else {
    say(n, `${v.id} a caminho de ${c.id}.`);
  }
  return n;
}

export function cancelVehicleDispatch(
  g: Game,
  vehicleId: string,
  callId: string,
  operatorLabel = 'Operador'
): Game {
  const target = g.vehicles.find(v => v.id === vehicleId && v.call === callId);
  if (!target) return g;
  const n = structuredClone(g);
  const v = n.vehicles.find(x => x.id === vehicleId)!;
  goBase(n, v);
  say(n, `COPOM (${operatorLabel}): despacho de ${v.id} para ${callId} cancelado — retornando em patrulhamento.`);
  return n;
}

export function guardSchool(g: Game, vehicleId: string, schoolId: string): Game {
  const n = structuredClone(g);
  const v = n.vehicles.find(x => x.id === vehicleId);
  const s = n.places?.find(p => p.id === schoolId && p.kind === 'escola');
  if (!v || !s || v.status !== 'disponivel') return g;
  Object.assign(v, {
    status: 'deslocando',
    call: undefined,
    school: s.id,
    until: undefined,
    dest: s.pos,
    path: undefined,
  });
  say(n, `${v.id} a caminho da proteção escolar: ${s.name}.`);
  return n;
}

function goBase(g: Game, v: Vehicle) {
  const base = g.bases.find(b => b.id === v.base);
  const targetPos: Pos = base ? base.pos : g.eagleBasePos && v.agency === 'AGUIA' ? g.eagleBasePos : g.center;
  Object.assign(v, {
    status: 'retornando',
    call: undefined,
    school: undefined,
    until: undefined,
    dest: [targetPos[0], targetPos[1]] as Pos,
    path: v.agency === 'AGUIA' ? [[targetPos[0], targetPos[1]] as Pos] : undefined,
  });
  if (v.agency === 'AGUIA' && g.eagleDeployments) {
    const dep = g.eagleDeployments.find(
      d => d.unitId === v.id && (d.status === 'EM_VOO' || d.status === 'NO_LOCAL')
    );
    if (dep) dep.status = 'RETORNANDO';
  }
}

export function answerSupport(g: Game, callId: string, approve: boolean): Game {
  const n = structuredClone(g);
  const c = n.calls.find(x => x.id === callId);
  if (!c?.request) return g;
  const { agency, from } = c.request;
  if (approve) {
    if (!c.needs.includes(agency)) c.needs.push(agency);
    c.priority = 'Crítica';
    c.supportHistory = [
      ...(c.supportHistory ?? []),
      { from, agency, status: 'AUTORIZADO' as const, time: n.time },
    ].slice(-20);
    say(n, `Apoio autorizado: ${AGENCIES[agency].name} em ${c.id}. Despache uma unidade.`);
  } else {
    c.denied = true;
    c.supportHistory = [
      ...(c.supportHistory ?? []),
      { from, agency, status: 'NEGADO' as const, time: n.time },
    ].slice(-20);
    say(n, `Apoio negado a ${from} em ${c.id}.`);
  }
  c.request = undefined;
  return n;
}

export function distance(a: Pos, b: Pos): number {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) * Math.PI) / 360);
  return Math.hypot(x, b[1] - a[1]) * 111320;
}

function move(v: Vehicle, meters: number): boolean {
  const path = v.path!;
  while (path.length) {
    const d = distance(v.pos, path[0]);
    if (d > meters) {
      const f = meters / d;
      v.pos = [v.pos[0] + (path[0][0] - v.pos[0]) * f, v.pos[1] + (path[0][1] - v.pos[1]) * f];
      return false;
    }
    meters -= d;
    v.pos = path.shift()!;
  }
  return true;
}

export interface TickEvents {
  arrived: { vehicleId: string; agency: Agency; pos: Pos }[];
  resolved: {
    callId: string;
    title: string;
    pos: Pos;
    pay: number;
    fast: boolean;
    shelterDelta?: number;
    unhoused?: number;
  }[];
  returned: { vehicleId: string }[];
  maintenanceStarted: { vehicleId: string; pos: Pos }[];
  maintenanceDone: { vehicleId: string; pos: Pos }[];
  hourlyBill: number | null;
  schoolCompleted: { vehicleId: string; pos: Pos; pay: number }[];
  patientDelivered: { vehicleId: string; pos: Pos }[];
  transportStarted: { vehicleId: string; placeName: string }[];
  supportRequested: { callId: string; from: string; agency: Agency; pos: Pos }[];
  lostCalls: { callId: string; title: string; pos: Pos; penalty: number }[];
  floodStarted: boolean;
  unlockedPhase2: boolean;
  unlockedPhase3: boolean;
}

export function tick(g: Game, seconds: number): Game {
  return tickWithEvents(g, seconds).game;
}

export function tickWithEvents(g: Game, seconds: number): { game: Game; events: TickEvents } {
  const n = structuredClone(g);
  const events: TickEvents = {
    arrived: [],
    resolved: [],
    returned: [],
    maintenanceStarted: [],
    maintenanceDone: [],
    hourlyBill: null,
    schoolCompleted: [],
    patientDelivered: [],
    transportStarted: [],
    supportRequested: [],
    lostCalls: [],
    floodStarted: false,
    unlockedPhase2: false,
    unlockedPhase3: false,
  };

  n.time += seconds;
  for (const h of n.places ?? []) {
    h.free = Math.min(h.capacity, h.free + seconds / 3600);
  }

  // Enchente rara, só quando já existe Defesa Civil
  const flooded = n.calls.filter(c => !c.done && c.displaced);
  if (!flooded.length && Math.random() < seconds / 28800) {
    const started = startFlood(n);
    if (started !== n) {
      Object.assign(n, started);
      events.floodStarted = true;
    }
  }

  // Custo fixo por hora (R$ 500 por base + R$ 150 por viatura)
  if (n.bases.length) {
    n.nextBill ??= n.time + 3600;
    if (n.time >= n.nextBill) {
      const bill = 500 * n.bases.length + 150 * n.vehicles.length;
      book(n, -bill, 'Custo fixo por hora');
      events.hourlyBill = bill;
      n.nextBill += 3600;
    }
  }

  for (const v of n.vehicles) {
    if (v.status === 'manutencao' && v.until !== undefined && n.time >= v.until) {
      v.status = 'disponivel';
      v.until = undefined;
      say(n, `${v.id} saiu da manutenção.`);
      events.maintenanceDone.push({ vehicleId: v.id, pos: [...v.pos] });
    }
    if (v.school && v.status === 'no_local' && v.until !== undefined && n.time >= v.until) {
      book(n, SCHOOL_GUARD_REWARD, 'Proteção escolar');
      say(n, `${v.id} encerrou a proteção escolar. Verba: R$ 2.000.`);
      events.schoolCompleted.push({ vehicleId: v.id, pos: [...v.pos], pay: SCHOOL_GUARD_REWARD });
      goBase(n, v);
    }

    const isAerial = v.agency === 'AGUIA';
    const slow =
      !isAerial && flooded.some(c => distance(v.pos, c.pos) < FLOOD_RADIUS_METERS) ? 0.4 : 1;
    const speedMps = isAerial ? 37 : 11; // Águia ~135 km/h straight flight, ground ~40 km/h
    if (!v.path) continue;
    const before: Pos = [v.pos[0], v.pos[1]];
    const arrived = move(v, seconds * speedMps * slow);
    const km = arrived ? distance(before, v.pos) / 1000 : (seconds * speedMps * slow) / 1000;
    v.fuel = Math.max(0, (v.fuel ?? 100) - km * (isAerial ? 0.65 : 1));
    v.km = (v.km ?? 0) + km;
    if (!arrived) continue;

    v.path = undefined;
    v.dest = undefined;
    if (v.status === 'deslocando') {
      v.status = 'no_local';
      if (v.school) v.until = n.time + SCHOOL_GUARD_DURATION;
      if (isAerial && n.eagleDeployments) {
        const dep = n.eagleDeployments.find(d => d.unitId === v.id && d.status === 'EM_VOO');
        if (dep) dep.status = 'NO_LOCAL';
      }
      say(n, `${v.id} chegou ao local.`);
      events.arrived.push({ vehicleId: v.id, agency: v.agency, pos: [...v.pos] });
    } else if (v.status === 'transportando') {
      say(n, `${v.id} entregou o paciente.`);
      events.patientDelivered.push({ vehicleId: v.id, pos: [...v.pos] });
      goBase(n, v);
    } else if (v.status === 'retornando') {
      v.status = 'disponivel';
      const cost = (100 - (v.fuel ?? 100)) * 6;
      if (cost >= 1) book(n, -cost, `Abastecimento ${v.id}`);
      v.fuel = 100;
      if (isAerial && n.eagleDeployments) {
        const dep = n.eagleDeployments.find(
          d => d.unitId === v.id && d.status !== 'CONCLUIDO'
        );
        if (dep) {
          dep.status = 'CONCLUIDO';
          dep.endedAt = n.time;
        }
      }
      if ((v.km ?? 0) >= MAINTENANCE_KM_LIMIT) {
        Object.assign(v, { status: 'manutencao', until: n.time + MAINTENANCE_DURATION, km: 0 });
        book(n, -MAINTENANCE_COST, `Manutenção ${v.id}`);
        events.maintenanceStarted.push({ vehicleId: v.id, pos: [...v.pos] });
      }
      say(n, `${v.id} na base.`);
      events.returned.push({ vehicleId: v.id });
    }
  }

  const builtAgencySet = new Set(n.bases.map(b => b.agency));

  for (const c of n.calls) {
    if (c.done) continue;
    const here = n.vehicles.filter(v => v.call === c.id && v.status === 'no_local');
    // Na chegada da primeira equipe, a situação pode se agravar seguindo matriz de apoio mútuo
    if (here.length && !c.checked) {
      c.checked = true;
      c.arrivedAt = n.time;
      const options = getAllowedSupportAgencies(c).filter(
        a => a !== 'AGUIA' && builtAgencySet.has(a) && !c.needs.includes(a)
      );
      if (options.length && Math.random() < 0.35) {
        const agency = options[Math.floor(Math.random() * options.length)];
        c.request = { from: here[0].id, agency };
        c.supportHistory = [
          ...(c.supportHistory ?? []),
          { from: here[0].id, agency, status: 'PENDENTE' as const, time: n.time },
        ].slice(-20);
        say(n, `Rádio ${here[0].id}: situação agravada em ${c.id}, solicito apoio de ${AGENCIES[agency].name}.`);
        events.supportRequested.push({
          callId: c.id,
          from: here[0].id,
          agency,
          pos: [...c.pos],
        });
      }
    }
    const isActivelyWorked = !c.request && c.needs.every(a => here.some(v => v.agency === a));
    if (!isActivelyWorked) {
      // Ocorrência sem atendimento completo por tempo excessivo é transferida à regional
      if (n.time - c.openedAt >= CALL_TIMEOUT_BY_PRIORITY[c.priority]) {
        c.done = true;
        c.lost = true;
        c.request = undefined;
        const penalty = { Crítica: 6000, Alta: 4000, Média: 2500 }[c.priority];
        book(n, -penalty, `${c.id} transferida à regional`);
        say(
          n,
          `${c.id} transferida à regional por tempo excedido (-R$ ${penalty.toLocaleString('pt-BR')}).`
        );
        for (const v of n.vehicles.filter(x => x.call === c.id)) {
          goBase(n, v);
        }
        events.lostCalls.push({
          callId: c.id,
          title: c.title,
          pos: [...c.pos],
          penalty,
        });
      }
      continue;
    }
    const hasEagleOnScene = here.some(v => v.agency === 'AGUIA');
    c.work -= seconds * (hasEagleOnScene ? 1.65 : 1);
    if (c.work > 0) continue;
    c.done = true;
    n.resolved++;
    const fast = n.time - c.openedAt < FAST_RESPONSE_WINDOW;
    const pay =
      ({ Crítica: 12000, Alta: 8000, Média: 5000 }[c.priority]) *
      (fast ? 1 : 0.5) *
      (c.denied ? 0.6 : 1);
    book(n, pay, `${c.id} concluída`);

    let shelterDelta: number | undefined;
    let unhoused: number | undefined;
    if (c.displaced) {
      let left = c.displaced;
      for (const p of n.places?.filter(x => x.shelter) ?? []) {
        const take = Math.min(left, Math.floor(p.free));
        p.free -= take;
        left -= take;
      }
      shelterDelta = left ? -500 * left : 3000;
      unhoused = left;
      book(n, shelterDelta, left ? 'Pessoas sem abrigo' : 'Bônus de acolhimento');
      say(
        n,
        left
          ? `${left} pessoas sem abrigo. Custo emergencial: R$ ${(500 * left).toLocaleString('pt-BR')}.`
          : `${c.displaced} pessoas acolhidas. Bônus: R$ 3.000.`
      );
    }

    say(n, `${c.id} concluída. Verba recebida: R$ ${pay.toLocaleString('pt-BR')}.`);
    events.resolved.push({
      callId: c.id,
      title: c.title,
      pos: [...c.pos],
      pay,
      fast,
      shelterDelta,
      unhoused,
    });

    for (const v of n.vehicles.filter(x => x.call === c.id)) {
      const role: UnitHistoryEntry['role'] =
        v.agency === 'AGUIA'
          ? 'AEREO'
          : v.agency === 'PC'
            ? 'INVESTIGACAO'
            : c.needs[0] === v.agency
              ? 'PRINCIPAL'
              : 'APOIO';
      v.history = [
        { callId: c.id, title: c.title, role, time: n.time },
        ...(v.history ?? []),
      ].slice(0, 30);

      // Casos críticos vão para hospital; os demais também podem ir para UPA
      const h =
        v.agency === 'SAMU' && v.status === 'no_local'
          ? (n.places ?? [])
              .filter(
                p => p.free >= 1 && (p.kind === 'hospital' || (p.kind === 'upa' && c.priority !== 'Crítica'))
              )
              .sort((a, b) => distance(v.pos, a.pos) - distance(v.pos, b.pos))[0]
          : undefined;
      if (h) {
        h.free--;
        Object.assign(v, { status: 'transportando', call: undefined, dest: h.pos, path: undefined });
        say(n, `${v.id} levando paciente para ${h.name}.`);
        events.transportStarted.push({ vehicleId: v.id, placeName: h.name });
      } else {
        if (v.agency === 'SAMU' && v.status === 'no_local') {
          say(n, `${v.id}: sem vaga no mapa, paciente encaminhado à regulação regional.`);
        }
        goBase(n, v);
      }
    }

    // Designação automática de investigação para Polícia Civil em crimes/ocorrências PC
    if (
      (c.requiresInvestigation || isCriminalOccurrenceTitle(c.title) || c.needs.includes('PC')) &&
      !c.investigationId &&
      builtAgencySet.has('PC')
    ) {
      const withInv = assignInvestigationToCivilPolice(n, c.id);
      Object.assign(n, withInv);
    }

    if (n.resolved === 5) {
      say(n, 'Marco operacional: 5 ocorrências concluídas · Integração plena ativa.');
      events.unlockedPhase2 = true;
    }
    if (n.resolved === 10) {
      say(n, 'Marco operacional: 10 ocorrências concluídas · Defesa Civil em prontidão.');
      events.unlockedPhase3 = true;
    }
  }
  return { game: n, events };
}

export function formatClock(seconds: number): string {
  const h = String(Math.floor(seconds / 3600) % 24).padStart(2, '0');
  const m = String(Math.floor(seconds / 60) % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatMoney(value: number): string {
  const abs = Math.abs(Math.round(value)).toLocaleString('pt-BR');
  return value < 0 ? `-R$ ${abs}` : `R$ ${abs}`;
}

export function getHourlyOperatingCost(g: Game): number {
  return 500 * g.bases.length + 150 * g.vehicles.length;
}

export function getAverageResponseTime(g: Game): number | null {
  let sum = 0;
  let count = 0;
  for (const c of g.calls) {
    if (c.arrivedAt !== undefined) {
      sum += Math.max(0, c.arrivedAt - c.openedAt);
      count++;
    }
  }
  return count > 0 ? sum / count : null;
}

export function formatResponseTime(seconds: number): string {
  const totalSec = Math.max(0, Math.round(seconds));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min === 0) return `${sec}s`;
  return sec === 0 ? `${min}m` : `${min}m ${String(sec).padStart(2, '0')}s`;
}

export function getMissingAgencies(g: Game, call: Call): Agency[] {
  const assigned = g.vehicles.filter(
    v => v.call === call.id && (v.status === 'deslocando' || v.status === 'no_local')
  );
  return call.needs.filter(agency => !assigned.some(v => v.agency === agency));
}

export function findNearestAvailableVehicle(g: Game, agency: Agency | null, pos: Pos): Vehicle | null {
  let best: Vehicle | null = null;
  let bestDist = Infinity;
  for (const v of g.vehicles) {
    if (v.status !== 'disponivel') continue;
    if (agency && v.agency !== agency) continue;
    const d = distance(v.pos, pos);
    if (d < bestDist) {
      bestDist = d;
      best = v;
    }
  }
  return best;
}

export function isFloodActive(g: Game): boolean {
  return (
    g.time < (g.floodUntil ?? 0) ||
    (g.pendingFlood ?? 0) > 0 ||
    g.calls.some(c => !c.done && Boolean(c.displaced))
  );
}
