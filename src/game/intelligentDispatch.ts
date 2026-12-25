import { Agency, Call, Pos, Vehicle } from './engine';

/* ==========================================
   SISTEMA DE DESPACHO INTELIGENTE COPOM
   PM E GUARDA CIVIL MUNICIPAL
   ========================================== */

export type DispatchOrganization =
  | 'POLICIA_MILITAR'
  | 'GUARDA_MUNICIPAL';

export type VehicleStatus =
  | 'DISPONIVEL'
  | 'EM_PATRULHAMENTO'
  | 'EM_DESLOCAMENTO'
  | 'EM_ATENDIMENTO'
  | 'FORA_DE_SERVICO';

export type DispatchStatus =
  | 'AGUARDANDO_OPERADOR'
  | 'AGUARDANDO_DECISAO'
  | 'AUTORIZADO'
  | 'RECUSADO'
  | 'DESPACHADO'
  | 'EM_DESLOCAMENTO'
  | 'CONCLUIDO'
  | 'CANCELADO';

export interface PatrolVehicle {
  id: string;
  prefix: string;
  organization: DispatchOrganization;
  status: VehicleStatus;

  latitude: number;
  longitude: number;

  lastLocationUpdate: string;

  active: boolean;
}

export interface EmergencyOccurrence {
  id: string;
  protocol: string;

  description: string;

  latitude: number;
  longitude: number;

  createdAt: string;
}

export interface DispatchCandidate {
  vehicleId: string;
  prefix: string;
  organization: DispatchOrganization;

  distanceKm: number;
  estimatedArrivalMinutes: number;

  vehicleStatus: VehicleStatus;
  routeRefined?: boolean;
}

export interface DispatchRecord {
  id: string;
  occurrenceId: string;
  vehicleId: string;

  operatorId: string;

  status: DispatchStatus;

  decisionAt?: string;
  dispatchedAt?: string;

  createdAt: string;

  // Contextual metadata for operator audit UI
  prefix?: string;
  organization?: DispatchOrganization;
  occurrenceProtocol?: string;
  note?: string;
}

export interface PreparedDispatchResult {
  status: DispatchStatus;
  requiresOperatorDecision: boolean;
  message: string;
  recommendedVehicle: DispatchCandidate | null;
  availableVehicles: DispatchCandidate[];
  occupiedVehicles: DispatchCandidate[];
}

/* ==========================================
   CONFIGURAÇÃO DO DESPACHO
   ========================================== */

export const DISPATCH_CONFIG = {
  mode: 'ASSISTIDO',
  requireOperatorConfirmation: true,
  allowAutomaticDispatch: false,

  eligibleOrganizations: [
    'POLICIA_MILITAR',
    'GUARDA_MUNICIPAL',
  ] as DispatchOrganization[],

  occupiedVehicleRequiresOperatorDecision: true,
};

/* ==========================================
   VALIDAR INSTITUIÇÃO
   ========================================== */

export function canUseIntelligentDispatch(
  organization: string
): boolean {
  return DISPATCH_CONFIG.eligibleOrganizations
    .includes(organization as DispatchOrganization);
}

/* ==========================================
   CALCULAR DISTÂNCIA ENTRE DOIS PONTOS
   Fórmula de Haversine
   ========================================== */

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const earthRadius = 6371;

  const toRad = (value: number) =>
    (value * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) ** 2;

  const c =
    2 *
    Math.atan2(
      Math.sqrt(a),
      Math.sqrt(1 - a)
    );

  return earthRadius * c;
}

/* ==========================================
   IDENTIFICAR VIATURAS COMPATÍVEIS
   ========================================== */

export function findNearbyVehicles(
  vehicles: PatrolVehicle[],
  occurrence: EmergencyOccurrence
): DispatchCandidate[] {
  return vehicles
    .filter(
      vehicle =>
        vehicle.active &&
        canUseIntelligentDispatch(vehicle.organization)
    )
    .map(vehicle => {
      const distance = calculateDistanceKm(
        vehicle.latitude,
        vehicle.longitude,
        occurrence.latitude,
        occurrence.longitude
      );

      // Estimativa inicial para ordenação.
      // Substituir por cálculo de rota real quando disponível.
      const estimatedArrivalMinutes =
        (distance / 30) * 60;

      return {
        vehicleId: vehicle.id,
        prefix: vehicle.prefix,
        organization: vehicle.organization,
        distanceKm: Number(distance.toFixed(2)),
        estimatedArrivalMinutes: Number(estimatedArrivalMinutes.toFixed(1)),
        vehicleStatus: vehicle.status,
      };
    })
    .sort(
      (a, b) =>
        a.estimatedArrivalMinutes -
        b.estimatedArrivalMinutes
    );
}

/* ==========================================
   PREPARAR DESPACHO
   NÃO DESPACHA AUTOMATICAMENTE
   ========================================== */

export function prepareDispatch(
  vehicles: PatrolVehicle[],
  occurrence: EmergencyOccurrence
): PreparedDispatchResult {
  const candidates = findNearbyVehicles(
    vehicles,
    occurrence
  );

  const availableVehicles = candidates.filter(
    vehicle =>
      vehicle.vehicleStatus === 'DISPONIVEL' ||
      vehicle.vehicleStatus === 'EM_PATRULHAMENTO'
  );

  const occupiedVehicles = candidates.filter(
    vehicle =>
      vehicle.vehicleStatus === 'EM_DESLOCAMENTO' ||
      vehicle.vehicleStatus === 'EM_ATENDIMENTO'
  );

  if (availableVehicles.length === 0) {
    return {
      status: 'AGUARDANDO_DECISAO' as DispatchStatus,
      requiresOperatorDecision: true,
      message:
        'Nenhuma viatura disponível. Aguardando decisão do operador.',
      recommendedVehicle: null,
      availableVehicles: [],
      occupiedVehicles,
    };
  }

  return {
    status: 'AGUARDANDO_OPERADOR' as DispatchStatus,
    requiresOperatorDecision: true,
    message:
      'Viatura mais próxima identificada. Aguardando confirmação do operador.',
    recommendedVehicle: availableVehicles[0],
    availableVehicles,
    occupiedVehicles,
  };
}

/* ==========================================
   CONFIRMAÇÃO DO OPERADOR
   ========================================== */

function createRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dsp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function authorizeDispatch(
  vehicle: PatrolVehicle,
  occurrence: EmergencyOccurrence,
  operatorId: string,
  confirmed: boolean
): DispatchRecord {
  if (!operatorId) {
    throw new Error(
      'Identificação do operador obrigatória.'
    );
  }

  if (!canUseIntelligentDispatch(vehicle.organization)) {
    throw new Error(
      'Instituição não habilitada para despacho inteligente.'
    );
  }

  if (!vehicle.active) {
    throw new Error('Viatura inativa.');
  }

  if (
    vehicle.status === 'EM_DESLOCAMENTO' ||
    vehicle.status === 'EM_ATENDIMENTO' ||
    vehicle.status === 'FORA_DE_SERVICO'
  ) {
    throw new Error(
      'Viatura ocupada ou indisponível. É necessária uma decisão operacional específica.'
    );
  }

  const now = new Date().toISOString();

  return {
    id: createRecordId(),
    occurrenceId: occurrence.id,
    vehicleId: vehicle.id,
    operatorId,

    status: confirmed ? 'AUTORIZADO' : 'RECUSADO',

    decisionAt: now,
    createdAt: now,
    prefix: vehicle.prefix,
    organization: vehicle.organization,
    occurrenceProtocol: occurrence.protocol,
  };
}

/* ==========================================
   CONFIRMAR DESPACHO
   ========================================== */

export function confirmVehicleDispatch(
  record: DispatchRecord,
  vehicle: PatrolVehicle
): DispatchRecord {
  if (record.status !== 'AUTORIZADO') {
    throw new Error(
      'O despacho precisa estar autorizado pelo operador.'
    );
  }

  if (
    vehicle.status !== 'DISPONIVEL' &&
    vehicle.status !== 'EM_PATRULHAMENTO'
  ) {
    throw new Error(
      'A disponibilidade da viatura mudou. Solicite nova decisão do operador.'
    );
  }

  return {
    ...record,
    status: 'DESPACHADO',
    dispatchedAt: new Date().toISOString(),
  };
}

/* ==========================================
   DECISÃO OPERACIONAL ESPECÍFICA (VIATURA OCUPADA)
   ========================================== */

export function authorizeOccupiedVehicleReassignment(
  vehicle: PatrolVehicle,
  occurrence: EmergencyOccurrence,
  operatorId: string,
  reason = 'Remanejamento prioritário autorizado pelo operador COPOM'
): DispatchRecord {
  if (!operatorId) {
    throw new Error('Identificação do operador obrigatória.');
  }
  if (!canUseIntelligentDispatch(vehicle.organization)) {
    throw new Error('Instituição não habilitada para despacho inteligente.');
  }
  if (!vehicle.active || vehicle.status === 'FORA_DE_SERVICO') {
    throw new Error('Viatura fora de serviço não pode ser remanejada.');
  }

  const now = new Date().toISOString();
  return {
    id: createRecordId(),
    occurrenceId: occurrence.id,
    vehicleId: vehicle.id,
    operatorId,
    status: 'DESPACHADO',
    decisionAt: now,
    dispatchedAt: now,
    createdAt: now,
    prefix: vehicle.prefix,
    organization: vehicle.organization,
    occurrenceProtocol: occurrence.protocol,
    note: reason,
  };
}

/* ==========================================
   INTEGRAÇÃO COM O SIMULADOR CENTRAL 190
   ========================================== */

export const DISPATCH_ORG_LABELS: Record<DispatchOrganization, string> = {
  POLICIA_MILITAR: 'Polícia Militar',
  GUARDA_MUNICIPAL: 'Guarda Civil Municipal',
};

export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  DISPONIVEL: 'Disponível',
  EM_PATRULHAMENTO: 'Em Patrulhamento',
  EM_DESLOCAMENTO: 'Em Deslocamento',
  EM_ATENDIMENTO: 'Em Atendimento',
  FORA_DE_SERVICO: 'Fora de Serviço',
};

export const DISPATCH_STATUS_LABELS: Record<DispatchStatus, string> = {
  AGUARDANDO_OPERADOR: 'Aguardando Operador',
  AGUARDANDO_DECISAO: 'Aguardando Decisão',
  AUTORIZADO: 'Autorizado',
  RECUSADO: 'Recusado',
  DESPACHADO: 'Despachado',
  EM_DESLOCAMENTO: 'Em Deslocamento',
  CONCLUIDO: 'Concluído',
  CANCELADO: 'Cancelado',
};

export function agencyToDispatchOrg(agency: Agency): DispatchOrganization | null {
  if (agency === 'PM') return 'POLICIA_MILITAR';
  if (agency === 'GM') return 'GUARDA_MUNICIPAL';
  return null;
}

export function dispatchOrgToAgency(org: DispatchOrganization): 'PM' | 'GM' {
  return org === 'POLICIA_MILITAR' ? 'PM' : 'GM';
}

export function mapSimVehicleStatus(v: Vehicle): VehicleStatus {
  switch (v.status) {
    case 'disponivel':
      return 'DISPONIVEL';
    case 'retornando':
      return 'EM_PATRULHAMENTO';
    case 'deslocando':
    case 'transportando':
      return 'EM_DESLOCAMENTO';
    case 'no_local':
      return 'EM_ATENDIMENTO';
    case 'manutencao':
      return 'FORA_DE_SERVICO';
  }
}

export function toPatrolVehicle(v: Vehicle, timestampIso?: string): PatrolVehicle | null {
  const organization = agencyToDispatchOrg(v.agency);
  if (!organization) return null;
  return {
    id: v.id,
    prefix: v.id,
    organization,
    status: mapSimVehicleStatus(v),
    latitude: v.pos[1],
    longitude: v.pos[0],
    lastLocationUpdate: timestampIso ?? new Date().toISOString(),
    active: v.status !== 'manutencao',
  };
}

export function toPatrolVehicles(vehicles: Vehicle[], filterAgencies?: Agency[]): PatrolVehicle[] {
  const now = new Date().toISOString();
  const out: PatrolVehicle[] = [];
  for (const v of vehicles) {
    if (filterAgencies && filterAgencies.length > 0 && !filterAgencies.includes(v.agency)) {
      continue;
    }
    const pv = toPatrolVehicle(v, now);
    if (pv) out.push(pv);
  }
  return out;
}

export function toEmergencyOccurrence(call: Call): EmergencyOccurrence {
  return {
    id: call.id,
    protocol: call.id,
    description: `${call.title} · ${call.street}`,
    latitude: call.pos[1],
    longitude: call.pos[0],
    createdAt: new Date().toISOString(),
  };
}

export function calculateRouteDistanceKm(route: Pos[]): number {
  if (route.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    total += calculateDistanceKm(route[i - 1][1], route[i - 1][0], route[i][1], route[i][0]);
  }
  return total;
}

export function applyRealRouteToCandidate(
  candidate: DispatchCandidate,
  route: Pos[],
  avgSpeedKmh = 36
): DispatchCandidate {
  const distKm = calculateRouteDistanceKm(route);
  if (distKm <= 0) return candidate;
  const etaMin = (distKm / avgSpeedKmh) * 60;
  return {
    ...candidate,
    distanceKm: Number(distKm.toFixed(2)),
    estimatedArrivalMinutes: Number(Math.max(0.5, etaMin).toFixed(1)),
    routeRefined: true,
  };
}

export function callNeedsIntelligentDispatch(call: Call, vehicles: Vehicle[]): Agency[] {
  const assigned = vehicles.filter(
    v => v.call === call.id && (v.status === 'deslocando' || v.status === 'no_local')
  );
  return call.needs.filter(
    agency =>
      (agency === 'PM' || agency === 'GM') &&
      !assigned.some(v => v.agency === agency)
  );
}
