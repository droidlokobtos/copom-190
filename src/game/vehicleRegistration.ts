/* ==========================================
   VALIDAÇÃO OBRIGATÓRIA DE SKIN
   CADASTRO DE VIATURAS - COPOM
   ========================================== */

import {
  VehicleSkin,
  SkinOrganization,
  filterVehicleSkins,
} from './vehicleSkins';

export interface PatrolVehicleRegistration {
  id: string;
  prefix: string;
  organization: SkinOrganization;
  state: string;
  vehicleType: string;
  skinId: string;
  status: string;
  createdAt: string;
}

/* ==========================================
   VALIDAR SKIN ANTES DO CADASTRO
   ========================================== */

export function validateRequiredVehicleSkin(
  skins: VehicleSkin[],
  organization: SkinOrganization,
  vehicleType: string,
  state: string,
  skinId?: string
): VehicleSkin {
  if (!skinId) {
    throw new Error(
      'É obrigatório selecionar uma skin para cadastrar a viatura.'
    );
  }

  const compatibleSkins = filterVehicleSkins(
    skins,
    organization,
    vehicleType,
    state
  );

  const selectedSkin = compatibleSkins.find(
    skin =>
      skin.id === skinId &&
      skin.active
  );

  if (!selectedSkin) {
    throw new Error(
      'A skin selecionada é incompatível ou está inativa.'
    );
  }

  return selectedSkin;
}

/* ==========================================
   CADASTRAR VIATURA COM SKIN OBRIGATÓRIA
   ========================================== */

export function registerPatrolVehicle(
  data: Omit<
    PatrolVehicleRegistration,
    'id' | 'createdAt'
  >,
  skins: VehicleSkin[]
): PatrolVehicleRegistration {
  const selectedSkin = validateRequiredVehicleSkin(
    skins,
    data.organization,
    data.vehicleType,
    data.state,
    data.skinId
  );

  return {
    ...data,
    skinId: selectedSkin.id,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
}

/* ==========================================
   OBTER SKIN DA VIATURA
   ========================================== */

export function getVehicleSkin(
  vehicle: PatrolVehicleRegistration,
  skins: VehicleSkin[]
): VehicleSkin | undefined {
  return skins.find(
    skin =>
      skin.id === vehicle.skinId &&
      skin.active &&
      skin.organization === vehicle.organization &&
      skin.vehicleType === vehicle.vehicleType &&
      skin.state === vehicle.state
  );
}
