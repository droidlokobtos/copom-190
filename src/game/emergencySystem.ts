import { ADMIN_MASTER } from './adminConfig';
import type { Agency, Call, Game, Pos } from './engine';

// ============================================================================
// SISTEMA DE FORÇAS DE SEGURANÇA E EMERGÊNCIA DO JOGO
// ============================================================================

export type OccurrenceStatus =
  | 'AGUARDANDO_ATENDIMENTO'
  | 'UNIDADE_DESIGNADA'
  | 'APOIO_SOLICITADO'
  | 'EM_ATENDIMENTO'
  | 'EM_INVESTIGACAO'
  | 'FINALIZADA';

export const OCCURRENCE_STATUS_META: Record<
  OccurrenceStatus,
  { label: string; colorClass: string }
> = {
  AGUARDANDO_ATENDIMENTO: {
    label: 'Aguardando Atendimento',
    colorClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  UNIDADE_DESIGNADA: {
    label: 'Unidade Designada',
    colorClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
  APOIO_SOLICITADO: {
    label: 'Apoio Solicitado',
    colorClass: 'bg-amber-500/25 text-amber-200 border-amber-500/50',
  },
  EM_ATENDIMENTO: {
    label: 'Em Atendimento',
    colorClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  EM_INVESTIGACAO: {
    label: 'Em Investigação (PC)',
    colorClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  FINALIZADA: {
    label: 'Finalizada',
    colorClass: 'bg-slate-700/50 text-slate-300 border-slate-600/50',
  },
};

export const EMERGENCY_SYSTEM = {
  enabled: true,

  ADMIN_MASTER,

  // UNIDADES POLICIAIS
  policeForces: {
    policeMilitary: {
      name: 'Polícia Militar',
      agency: 'PM' as Agency,
      enabled: true,
      canSupport: ['GM', 'PC', 'SAMU', 'BOMBEIROS', 'DC'] as Agency[],
    },

    gcm: {
      name: 'Guarda Civil Municipal',
      agency: 'GM' as Agency,
      enabled: true,
      canSupport: ['PM', 'PC', 'SAMU', 'BOMBEIROS', 'DC'] as Agency[],
    },

    civilPolice: {
      name: 'Polícia Civil',
      agency: 'PC' as Agency,
      enabled: true,
      role: 'INVESTIGACAO' as const,
      responsibilities: [
        'Receber ocorrências designadas pelo sistema',
        'Analisar informações da ocorrência',
        'Registrar investigações',
        'Elaborar relatórios',
        'Atualizar andamento das investigações',
      ],
      canSupport: ['PM', 'GM'] as Agency[],
    },
  },

  // HELICÓPTERO ÁGUIA
  helicopterEagle: {
    enabled: true,
    name: 'Águia',
    agency: 'AGUIA' as Agency,
    automaticDeployment: false,
    deploymentBy: 'SYSTEM_OR_ADMIN' as const,
    requireOccurrence: true,
    base: {
      enabled: true,
      configurableLocation: true,
      managedByAdmin: true,
    },
    features: [
      'Identificação da unidade disponível',
      'Registro de acionamentos',
      'Vinculação à ocorrência',
      'Status operacional',
      'Histórico de utilização',
    ],
  },

  // SERVIÇOS DE EMERGÊNCIA
  emergencyServices: {
    samu: {
      name: 'SAMU',
      agency: 'SAMU' as Agency,
      enabled: true,
      canReceiveSupportFrom: ['PM', 'GM', 'BOMBEIROS', 'DC', 'AGUIA'] as Agency[],
    },

    firefighters: {
      name: 'Corpo de Bombeiros',
      agency: 'BOMBEIROS' as Agency,
      enabled: true,
      canReceiveSupportFrom: ['PM', 'GM', 'SAMU', 'DC', 'AGUIA'] as Agency[],
    },

    civilDefense: {
      name: 'Defesa Civil',
      agency: 'DC' as Agency,
      enabled: true,
      canReceiveSupportFrom: ['PM', 'GM', 'SAMU', 'BOMBEIROS', 'AGUIA'] as Agency[],
    },
  },

  // SISTEMA DE OCORRÊNCIAS
  occurrences: {
    enabled: true,
    automaticAssignment: true,
    allowMultipleUnits: true,
    allowMutualSupport: true,
    trackOccurrenceStatus: true,
    maintainHistory: true,

    statuses: [
      'AGUARDANDO_ATENDIMENTO',
      'UNIDADE_DESIGNADA',
      'APOIO_SOLICITADO',
      'EM_ATENDIMENTO',
      'EM_INVESTIGACAO',
      'FINALIZADA',
    ] as OccurrenceStatus[],
  },

  // REGRAS DE INTEGRAÇÃO
  rules: {
    militaryPoliceAndGCMCanSupportEachOther: true,
    policeCanSupportEmergencyServices: true,
    civilPoliceReceivesAssignedInvestigations: true,
    helicopterCanBeAddedWhenNecessary: true,
    adminMasterControlsConfigurations: true,
  },
} as const;

export interface EmergencySystemConfig {
  enabled: boolean;
  pmEnabled: boolean;
  gcmEnabled: boolean;
  pcEnabled: boolean;
  eagleEnabled: boolean;
  samuEnabled: boolean;
  firefightersEnabled: boolean;
  civilDefenseEnabled: boolean;
  mutualPoliceSupport: boolean;
  policeSupportEmergency: boolean;
  pcAutoInvestigation: boolean;
  eagleAdminOnly: boolean;
  eagleBaseConfigurable: boolean;
  eagleBaseName: string;
  eagleBaseLon: number | null;
  eagleBaseLat: number | null;
}

export const DEFAULT_EMERGENCY_CONFIG: EmergencySystemConfig = {
  enabled: true,
  pmEnabled: true,
  gcmEnabled: true,
  pcEnabled: true,
  eagleEnabled: true,
  samuEnabled: true,
  firefightersEnabled: true,
  civilDefenseEnabled: true,
  mutualPoliceSupport: true,
  policeSupportEmergency: true,
  pcAutoInvestigation: true,
  eagleAdminOnly: false,
  eagleBaseConfigurable: true,
  eagleBaseName: 'Base Aérea Águia · Heliponto Tático',
  eagleBaseLon: null,
  eagleBaseLat: null,
};

export interface UnitMember {
  badge: string;
  name: string;
  role: string;
}

export interface UnitHistoryEntry {
  callId: string;
  title: string;
  role: 'PRINCIPAL' | 'APOIO' | 'INVESTIGACAO' | 'AEREO';
  time: number;
}

export interface SupportRequestEntry {
  from: string;
  agency: Agency;
  status: 'PENDENTE' | 'AUTORIZADO' | 'NEGADO';
  time: number;
}

export type InvestigationStatus =
  | 'DESIGNADA'
  | 'EM_ANALISE'
  | 'RELATORIO_EM_ELABORACAO'
  | 'CONCLUIDA';

export const INVESTIGATION_STATUS_LABEL: Record<InvestigationStatus, string> = {
  DESIGNADA: 'Designada',
  EM_ANALISE: 'Em Análise',
  RELATORIO_EM_ELABORACAO: 'Relatório em Elaboração',
  CONCLUIDA: 'Concluída',
};

export interface CivilInvestigation {
  id: string;
  callId: string;
  callTitle: string;
  street: string;
  priority: Call['priority'];
  assignedUnitId: string;
  investigators: UnitMember[];
  status: InvestigationStatus;
  notes: string;
  report: string;
  timeline: { time: number; text: string }[];
  createdAt: number;
  updatedAt: number;
}

export interface EagleDeploymentRecord {
  id: string;
  unitId: string;
  callId: string;
  callTitle: string;
  triggeredBy: 'SISTEMA' | 'ADMIN_MASTER';
  status: 'EM_VOO' | 'NO_LOCAL' | 'RETORNANDO' | 'CONCLUIDO';
  startedAt: number;
  endedAt?: number;
}

const FIRST_NAMES = [
  'Rafael',
  'Camila',
  'Lucas',
  'Fernanda',
  'Thiago',
  'Juliana',
  'Diego',
  'Patrícia',
  'Bruno',
  'Aline',
  'Gustavo',
  'Mariana',
  'Rodrigo',
  'Renata',
  'Marcos',
  'Larissa',
];

const LAST_NAMES = [
  'Silva',
  'Santos',
  'Oliveira',
  'Souza',
  'Costa',
  'Pereira',
  'Rodrigues',
  'Almeida',
  'Nascimento',
  'Lima',
  'Araújo',
  'Ferreira',
  'Ribeiro',
  'Carvalho',
  'Gomes',
  'Martins',
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function generateUnitRoster(agency: Agency, unitId: string): UnitMember[] {
  const seed = hashSeed(`${agency}:${unitId}`);
  const pickName = (offset: number) => {
    const fn = FIRST_NAMES[(seed + offset * 7) % FIRST_NAMES.length];
    const ln = LAST_NAMES[(seed + offset * 13) % LAST_NAMES.length];
    return `${fn} ${ln}`;
  };
  const badgeNum = (offset: number) => String(1000 + ((seed + offset * 197) % 8999));

  switch (agency) {
    case 'PM':
      return [
        { badge: `PM-${badgeNum(1)}`, name: `Sgt. ${pickName(1)}`, role: 'Comandante de Guarnição' },
        { badge: `PM-${badgeNum(2)}`, name: `Cb. ${pickName(2)}`, role: 'Motorista / Patrulheiro' },
      ];
    case 'GM':
      return [
        { badge: `GCM-${badgeNum(1)}`, name: `Insp. ${pickName(1)}`, role: 'Chefe de Equipe GCM' },
        { badge: `GCM-${badgeNum(2)}`, name: `GCM ${pickName(2)}`, role: 'Agente Patrimonial' },
      ];
    case 'PC':
      return [
        { badge: `PC-${badgeNum(1)}`, name: `Del. ${pickName(1)}`, role: 'Delegado Responsável' },
        { badge: `PC-${badgeNum(2)}`, name: `Inv. ${pickName(2)}`, role: 'Investigador de Polícia' },
        { badge: `PC-${badgeNum(3)}`, name: `Esc. ${pickName(3)}`, role: 'Escrivão de Relatórios' },
      ];
    case 'AGUIA':
      return [
        { badge: `AG-${badgeNum(1)}`, name: `Maj. ${pickName(1)}`, role: 'Piloto Comandante Águia' },
        { badge: `AG-${badgeNum(2)}`, name: `Sgt. ${pickName(2)}`, role: 'Tripulante Operacional' },
      ];
    case 'BOMBEIROS':
      return [
        { badge: `BM-${badgeNum(1)}`, name: `Sgt. BM ${pickName(1)}`, role: 'Chefe de Socorro' },
        { badge: `BM-${badgeNum(2)}`, name: `Cb. BM ${pickName(2)}`, role: 'Combatente / Resgate' },
      ];
    case 'SAMU':
      return [
        { badge: `SM-${badgeNum(1)}`, name: `Dr(a). ${pickName(1)}`, role: 'Médico Intervencionista' },
        { badge: `SM-${badgeNum(2)}`, name: `Enf. ${pickName(2)}`, role: 'Enfermeiro Socorrista' },
      ];
    case 'DC':
      return [
        { badge: `DC-${badgeNum(1)}`, name: `Coord. ${pickName(1)}`, role: 'Agente de Defesa Civil' },
        { badge: `DC-${badgeNum(2)}`, name: `Téc. ${pickName(2)}`, role: 'Vistoria Estrutural' },
      ];
  }
}

export function getUnitPermissions(agency: Agency): string[] {
  switch (agency) {
    case 'PM':
      return ['Policiamento Ostensivo', 'Apoio Mútuo GCM', 'Apoio a Emergências', 'Acionar Reforço'];
    case 'GM':
      return ['Patrulha Municipal', 'Proteção Escolar', 'Apoio Mútuo PM', 'Apoio a Emergências'];
    case 'PC':
      return ['Investigação Criminal', 'Elaboração de Relatórios', 'Apoio PM/GCM'];
    case 'AGUIA':
      return ['Apoio Aéreo Tático', 'Deslocamento Direto', 'Acionamento Controlado'];
    case 'BOMBEIROS':
      return ['Combate a Incêndio', 'Resgate Técnico', 'Receber Apoio Policial'];
    case 'SAMU':
      return ['Atendimento Pré-Hospitalar', 'Transporte Hospitalar', 'Receber Apoio Policial'];
    case 'DC':
      return ['Vistoria de Risco', 'Gestão de Abrigos', 'Receber Apoio Policial'];
  }
}

export function isAgencyEnabledByConfig(
  agency: Agency,
  cfg: EmergencySystemConfig = DEFAULT_EMERGENCY_CONFIG
): boolean {
  if (!cfg.enabled) return false;
  switch (agency) {
    case 'PM':
      return cfg.pmEnabled;
    case 'GM':
      return cfg.gcmEnabled;
    case 'PC':
      return cfg.pcEnabled;
    case 'AGUIA':
      return cfg.eagleEnabled;
    case 'SAMU':
      return cfg.samuEnabled;
    case 'BOMBEIROS':
      return cfg.firefightersEnabled;
    case 'DC':
      return cfg.civilDefenseEnabled;
  }
}

export function canAgencySupportCall(
  supporter: Agency,
  existingNeeds: Agency[],
  cfg: EmergencySystemConfig = DEFAULT_EMERGENCY_CONFIG
): boolean {
  if (!isAgencyEnabledByConfig(supporter, cfg)) return false;
  if (existingNeeds.includes(supporter)) return false;

  if (supporter === 'AGUIA') {
    return cfg.eagleEnabled;
  }

  const hasPM = existingNeeds.includes('PM');
  const hasGM = existingNeeds.includes('GM');
  const hasPC = existingNeeds.includes('PC');
  const hasEmergency =
    existingNeeds.includes('SAMU') ||
    existingNeeds.includes('BOMBEIROS') ||
    existingNeeds.includes('DC');

  if (supporter === 'PM') {
    return (
      (hasGM && cfg.mutualPoliceSupport) ||
      hasPC ||
      (hasEmergency && cfg.policeSupportEmergency)
    );
  }
  if (supporter === 'GM') {
    return (
      (hasPM && cfg.mutualPoliceSupport) ||
      hasPC ||
      (hasEmergency && cfg.policeSupportEmergency)
    );
  }
  if (supporter === 'PC') {
    return hasPM || hasGM;
  }
  if (supporter === 'SAMU' || supporter === 'BOMBEIROS' || supporter === 'DC') {
    return hasPM || hasGM || hasEmergency;
  }
  return false;
}

export function getAllowedSupportAgencies(
  call: Call,
  cfg: EmergencySystemConfig = DEFAULT_EMERGENCY_CONFIG
): Agency[] {
  const candidates: Agency[] = ['PM', 'GM', 'PC', 'SAMU', 'BOMBEIROS', 'DC', 'AGUIA'];
  return candidates.filter(a => canAgencySupportCall(a, call.needs, cfg));
}

export function getOccurrenceStatus(game: Game, call: Call): OccurrenceStatus {
  const activeInv = (game.investigations ?? []).find(
    inv => inv.callId === call.id && inv.status !== 'CONCLUIDA'
  );
  if (call.done) {
    return activeInv ? 'EM_INVESTIGACAO' : 'FINALIZADA';
  }
  if (call.request) {
    return 'APOIO_SOLICITADO';
  }
  const assigned = game.vehicles.filter(v => v.call === call.id);
  if (assigned.some(v => v.status === 'no_local')) {
    return 'EM_ATENDIMENTO';
  }
  if (assigned.some(v => v.status === 'deslocando')) {
    return 'UNIDADE_DESIGNADA';
  }
  if (activeInv) {
    return 'EM_INVESTIGACAO';
  }
  return 'AGUARDANDO_ATENDIMENTO';
}

export function isCriminalOccurrenceTitle(title: string): boolean {
  return /(roubo|furto|dano|briga|fraude|estelionato|receptação|invasão|homicídio|crime|tráfico)/i.test(
    title
  );
}

export function resolveEagleBasePos(
  cityCenter: Pos,
  cfg: EmergencySystemConfig = DEFAULT_EMERGENCY_CONFIG
): Pos {
  if (
    cfg.eagleBaseLon !== null &&
    cfg.eagleBaseLat !== null &&
    Number.isFinite(cfg.eagleBaseLon) &&
    Number.isFinite(cfg.eagleBaseLat) &&
    cfg.eagleBaseLon >= -180 &&
    cfg.eagleBaseLon <= 180 &&
    cfg.eagleBaseLat >= -90 &&
    cfg.eagleBaseLat <= 90
  ) {
    return [cfg.eagleBaseLon, cfg.eagleBaseLat];
  }
  // Default offset near city operational perimeter (~650m northeast of center)
  return [cityCenter[0] + 0.0055, cityCenter[1] + 0.0045];
}
