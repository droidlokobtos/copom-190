import { Agency } from './engine';

/* ==========================================
   SISTEMA DE SKINS INDIVIDUALIZADAS
   SIMULADOR COPOM
   ========================================== */

export type SkinOrganization =
  | 'POLICIA_MILITAR'
  | 'POLICIA_CIVIL'
  | 'POLICIA_RODOVIARIA'
  | 'POLICIA_CIENTIFICA'
  | 'POLICIA_PENAL'
  | 'GUARDA_MUNICIPAL'
  | 'CORPO_BOMBEIROS'
  | 'DEFESA_CIVIL'
  | 'SAMU'
  | 'OUTROS';

export type SkinCategory =
  | 'SEGURANCA_PUBLICA'
  | 'EMERGENCIA_RESGATE'
  | 'AEREA'
  | 'OUTROS';

export type CustomizationType = 'PADRAO' | 'IMAGEM' | 'GIF';

export interface VehicleSkin {
  id: string;
  state: string;
  officialName: string;
  organization: SkinOrganization;
  category: SkinCategory;
  vehicleType: string;
  customizationType: CustomizationType;
  fileUrl?: string;
  fileFormat?: string;
  active: boolean;
  createdAt: string;
}

/* ==========================================
   TIPOS DE VEÍCULOS POR INSTITUIÇÃO
   ========================================== */

export const VEHICLE_TYPES: Record<SkinOrganization, string[]> = {
  POLICIA_MILITAR: [
    'Viatura de patrulhamento',
    'Viatura de trânsito',
    'Viatura especializada',
    'Motocicleta policial',
    'Caminhonete policial',
    'Helicóptero Águia',
  ],

  POLICIA_CIVIL: [
    'Viatura descaracterizada',
    'Viatura caracterizada',
    'Viatura de investigação',
    'Viatura especializada',
  ],

  POLICIA_RODOVIARIA: [
    'Viatura rodoviária',
    'Motocicleta rodoviária',
    'Caminhonete rodoviária',
  ],

  POLICIA_CIENTIFICA: ['Viatura pericial', 'Unidade móvel de perícia'],

  POLICIA_PENAL: ['Viatura de escolta', 'Viatura operacional'],

  GUARDA_MUNICIPAL: ['Viatura operacional', 'Motocicleta', 'Caminhonete'],

  CORPO_BOMBEIROS: [
    'Auto Bomba',
    'Auto Tanque',
    'Auto Escada',
    'Unidade de Resgate',
    'Caminhão de Bombeiros',
    'Helicóptero de Resgate',
  ],

  DEFESA_CIVIL: [
    'Viatura operacional',
    'Caminhonete',
    'Veículo de apoio',
    'Veículo de fiscalização',
  ],

  SAMU: [
    'Ambulância USB',
    'Ambulância USA',
    'Motolância',
    'Unidade de suporte especial',
    'Helicóptero aeromédico',
  ],

  OUTROS: ['Veículo administrativo', 'Embarcação', 'Aeronave', 'Veículo especial'],
};

export const SKIN_ORGANIZATIONS: SkinOrganization[] = [
  'POLICIA_MILITAR',
  'POLICIA_CIVIL',
  'POLICIA_RODOVIARIA',
  'POLICIA_CIENTIFICA',
  'POLICIA_PENAL',
  'GUARDA_MUNICIPAL',
  'CORPO_BOMBEIROS',
  'DEFESA_CIVIL',
  'SAMU',
  'OUTROS',
];

export const SKIN_ORGANIZATION_LABELS: Record<SkinOrganization, string> = {
  POLICIA_MILITAR: 'Polícia Militar',
  POLICIA_CIVIL: 'Polícia Civil',
  POLICIA_RODOVIARIA: 'Polícia Rodoviária',
  POLICIA_CIENTIFICA: 'Polícia Científica',
  POLICIA_PENAL: 'Polícia Penal',
  GUARDA_MUNICIPAL: 'Guarda Civil Municipal',
  CORPO_BOMBEIROS: 'Corpo de Bombeiros',
  DEFESA_CIVIL: 'Defesa Civil',
  SAMU: 'SAMU',
  OUTROS: 'Outros',
};

export const SKIN_CATEGORY_LABELS: Record<SkinCategory, string> = {
  SEGURANCA_PUBLICA: 'Segurança Pública',
  EMERGENCIA_RESGATE: 'Emergência e Resgate',
  AEREA: 'Operações Aéreas',
  OUTROS: 'Outros',
};

export const CUSTOMIZATION_TYPE_LABELS: Record<CustomizationType, string> = {
  PADRAO: 'Padrão',
  IMAGEM: 'Imagem (PNG/JPG/WebP)',
  GIF: 'GIF Animado',
};

export const MAX_VEHICLE_SKIN_FILE_BYTES = 180 * 1024;
export const MAX_VEHICLE_SKIN_URL_LENGTH = 260_000;

/* ==========================================
   CATEGORIA AUTOMÁTICA
   ========================================== */

export function getSkinCategory(organization: SkinOrganization): SkinCategory {
  if (
    [
      'POLICIA_MILITAR',
      'POLICIA_CIVIL',
      'POLICIA_RODOVIARIA',
      'POLICIA_CIENTIFICA',
      'POLICIA_PENAL',
      'GUARDA_MUNICIPAL',
    ].includes(organization)
  ) {
    return 'SEGURANCA_PUBLICA';
  }

  if (['CORPO_BOMBEIROS', 'DEFESA_CIVIL', 'SAMU'].includes(organization)) {
    return 'EMERGENCIA_RESGATE';
  }

  return 'OUTROS';
}

export function resolveSkinCategory(
  organization: SkinOrganization,
  vehicleType?: string
): SkinCategory {
  if (vehicleType && /(helicóptero|helicoptero|aeronave)/i.test(vehicleType)) {
    return 'AEREA';
  }
  return getSkinCategory(organization);
}

/* ==========================================
   VALIDAÇÃO DE ARQUIVOS
   ========================================== */

export function validateSkinFile(file: File, type: CustomizationType): boolean {
  if (type === 'PADRAO') return true;

  const allowedTypes: Record<string, string[]> = {
    IMAGEM: ['image/png', 'image/jpeg', 'image/webp'],
    GIF: ['image/gif'],
  };

  return allowedTypes[type]?.includes(file.type) ?? false;
}

/* ==========================================
   CRIAÇÃO DO CADASTRO
   ========================================== */

export function createVehicleSkin(
  data: Omit<VehicleSkin, 'id' | 'createdAt' | 'active'>
): VehicleSkin {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `vs_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return {
    ...data,
    id,
    active: true,
    createdAt: new Date().toISOString(),
  };
}

/* ==========================================
   FILTRO DE SKINS COMPATÍVEIS
   ========================================== */

export function filterVehicleSkins(
  skins: VehicleSkin[],
  organization: SkinOrganization,
  vehicleType: string,
  state: string
): VehicleSkin[] {
  const uf = state.toUpperCase();
  return skins.filter(
    skin =>
      skin.organization === organization &&
      skin.vehicleType === vehicleType &&
      skin.state.toUpperCase() === uf &&
      skin.active
  );
}

/* ==========================================
   INTEGRAÇÃO COM A FROTA DO SIMULADOR
   ========================================== */

export function agencyToSkinOrganization(agency: Agency): SkinOrganization {
  switch (agency) {
    case 'PM':
    case 'AGUIA':
      return 'POLICIA_MILITAR';
    case 'PC':
      return 'POLICIA_CIVIL';
    case 'GM':
      return 'GUARDA_MUNICIPAL';
    case 'BOMBEIROS':
      return 'CORPO_BOMBEIROS';
    case 'SAMU':
      return 'SAMU';
    case 'DC':
      return 'DEFESA_CIVIL';
  }
}

export function getDefaultVehicleType(agency: Agency, index = 0): string {
  switch (agency) {
    case 'AGUIA':
      return 'Helicóptero Águia';
    case 'PM': {
      const pool = [
        'Viatura de patrulhamento',
        'Viatura especializada',
        'Motocicleta policial',
        'Caminhonete policial',
      ];
      return pool[Math.abs(index) % pool.length];
    }
    case 'PC': {
      const pool = [
        'Viatura de investigação',
        'Viatura caracterizada',
        'Viatura descaracterizada',
        'Viatura especializada',
      ];
      return pool[Math.abs(index) % pool.length];
    }
    case 'GM': {
      const pool = ['Viatura operacional', 'Motocicleta', 'Caminhonete'];
      return pool[Math.abs(index) % pool.length];
    }
    case 'BOMBEIROS': {
      const pool = ['Auto Bomba', 'Unidade de Resgate', 'Auto Tanque', 'Auto Escada'];
      return pool[Math.abs(index) % pool.length];
    }
    case 'SAMU': {
      const pool = ['Ambulância USB', 'Ambulância USA', 'Motolância'];
      return pool[Math.abs(index) % pool.length];
    }
    case 'DC': {
      const pool = ['Viatura operacional', 'Caminhonete', 'Veículo de apoio'];
      return pool[Math.abs(index) % pool.length];
    }
  }
}

export function getVehicleSkinToken(skinId: string): string {
  return `vskin:${skinId}`;
}

export function parseVehicleSkinToken(token?: string): string | null {
  if (!token || !token.startsWith('vskin:')) return null;
  return token.slice('vskin:'.length);
}
