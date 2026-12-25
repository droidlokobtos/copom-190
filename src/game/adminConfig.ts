export const ADMIN_MASTER = 'wesleiwilliamemprego@gmail.com';

export interface AdminPermissions {
  manageSkins: boolean;
  manageCoins: boolean;
  manageCampaigns: boolean;
  manageStates: boolean;
  manageGlobalSettings: boolean;
}

export interface StateSkinsPolicy {
  enabled: boolean;
  assignmentMode: 'automatic';
  controlledBy: 'admin_master';
  requireSkinForEveryState: boolean;
}

export interface MasterSettings {
  mandatorySkin: boolean;
  automaticSkinAssignment: boolean;
  playerCanChangeSkin: boolean;
  playerCanRemoveSkin: boolean;
  adminMasterOnly: boolean;
  requireSkinForEveryState: boolean;
  startingMoney: number;
  shiftTarget: number;
}

export const SYSTEM_CONFIG = {
  mandatorySkin: true,
  automaticSkinAssignment: true,
  playerCanChangeSkin: false,
  playerCanRemoveSkin: false,
  adminMasterOnly: true,

  adminPermissions: {
    manageSkins: true,
    manageCoins: true,
    manageCampaigns: true,
    manageStates: true,
    manageGlobalSettings: true,
  } as AdminPermissions,

  stateSkins: {
    enabled: true,
    assignmentMode: 'automatic',
    controlledBy: 'admin_master',
    requireSkinForEveryState: true,
  } as StateSkinsPolicy,
};

export const DEFAULT_MASTER_SETTINGS: MasterSettings = {
  mandatorySkin: SYSTEM_CONFIG.mandatorySkin,
  automaticSkinAssignment: SYSTEM_CONFIG.automaticSkinAssignment,
  playerCanChangeSkin: SYSTEM_CONFIG.playerCanChangeSkin,
  playerCanRemoveSkin: SYSTEM_CONFIG.playerCanRemoveSkin,
  adminMasterOnly: SYSTEM_CONFIG.adminMasterOnly,
  requireSkinForEveryState: SYSTEM_CONFIG.stateSkins.requireSkinForEveryState,
  startingMoney: 300000,
  shiftTarget: 20,
};

export interface StateSkinRecord {
  id: string;
  state: string;
  name: string;
  active: boolean;
  preset: string;
  imageData: string;
}

export interface AdminActionLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  detail: string;
  timestampMs: number | null;
}

export interface AuthUserLike {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
}

export const BRAZILIAN_STATES: { code: string; name: string }[] = [
  { code: 'AC', name: 'Acre' },
  { code: 'AL', name: 'Alagoas' },
  { code: 'AP', name: 'Amapá' },
  { code: 'AM', name: 'Amazonas' },
  { code: 'BA', name: 'Bahia' },
  { code: 'CE', name: 'Ceará' },
  { code: 'DF', name: 'Distrito Federal' },
  { code: 'ES', name: 'Espírito Santo' },
  { code: 'GO', name: 'Goiás' },
  { code: 'MA', name: 'Maranhão' },
  { code: 'MT', name: 'Mato Grosso' },
  { code: 'MS', name: 'Mato Grosso do Sul' },
  { code: 'MG', name: 'Minas Gerais' },
  { code: 'PA', name: 'Pará' },
  { code: 'PB', name: 'Paraíba' },
  { code: 'PR', name: 'Paraná' },
  { code: 'PE', name: 'Pernambuco' },
  { code: 'PI', name: 'Piauí' },
  { code: 'RJ', name: 'Rio de Janeiro' },
  { code: 'RN', name: 'Rio Grande do Norte' },
  { code: 'RS', name: 'Rio Grande do Sul' },
  { code: 'RO', name: 'Rondônia' },
  { code: 'RR', name: 'Roraima' },
  { code: 'SC', name: 'Santa Catarina' },
  { code: 'SP', name: 'São Paulo' },
  { code: 'SE', name: 'Sergipe' },
  { code: 'TO', name: 'Tocantins' },
];

export const MAX_STATE_SKIN_IMAGE_BYTES = 180 * 1024;
export const MAX_STATE_SKIN_DATA_URI_LENGTH = 260000;

export function isAdminMaster(user: AuthUserLike | null | undefined): boolean {
  if (!user?.email) return false;
  if (user.emailVerified === false) return false;
  return user.email.toLowerCase() === ADMIN_MASTER;
}

export function canChangeSkin(
  user: AuthUserLike | null | undefined,
  settings: MasterSettings = DEFAULT_MASTER_SETTINGS
): boolean {
  if (isAdminMaster(user)) return true;
  if (settings.mandatorySkin) return false;
  return settings.playerCanChangeSkin;
}

export function canRemoveSkin(
  user: AuthUserLike | null | undefined,
  settings: MasterSettings = DEFAULT_MASTER_SETTINGS
): boolean {
  if (isAdminMaster(user)) return true;
  if (settings.mandatorySkin) return false;
  return settings.playerCanRemoveSkin;
}

export function resolveMandatorySkinToken(skin: StateSkinRecord | null): string | undefined {
  if (!skin || !skin.active) return undefined;
  if (skin.imageData && skin.imageData.startsWith('data:image/')) {
    return skin.imageData;
  }
  if (skin.preset && skin.preset !== 'custom') {
    return skin.preset;
  }
  return undefined;
}
