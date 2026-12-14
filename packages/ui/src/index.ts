export { dismissBootPreloader } from './boot-preloader';
export {
  browserTenantHost,
  familyPortalOrigin,
  localPortalOrigin,
  schoolPortalOrigin,
  tenantBaseDomainLabel,
} from './browser-tenant-host';
export { BrandingService } from './branding.service';
export {
  PaystackCheckoutService,
  type PaystackCheckoutOutcome,
  type PaystackCheckoutSession,
} from './paystack-checkout.service';
export { CountMapComponent, type CountMapPoint } from './count-map.component';
export { GeofenceMapComponent } from './geofence-map.component';
export {
  LocationsMapComponent,
  CITY_MAP_COORDS,
  coordsForCity,
  type LocationMapPin,
} from './locations-map.component';
export { OSM_ATTRIBUTION, osmTileUrl } from './map-tiles';
export {
  ZAMFARA_FOCUS_CODES,
  ZAMFARA_TOWN_COORDS,
  zamfaraAnchorForCode,
  projectZamfara,
} from './zamfara-map';
export {
  NIGERIA_OUTLINE_PATH,
  NIGERIA_STATE_ANCHORS,
  NIGERIA_VIEW,
  nigeriaAnchorForCode,
} from './nigeria-map';
export { FrameComponent } from './frame.component';
export { IconComponent } from './icon.component';
export { LoginShellComponent } from './login-shell.component';
export { ConfirmHostComponent } from './confirm-host.component';
export { ConfirmService, type ConfirmRequest, type ConfirmTone } from './confirm.service';
export { ModalComponent } from './modal.component';
export {
  NIGERIA_LGAS,
  NIGERIA_STATES,
  nigeriaAvailableStates,
  nigeriaLgaJurisdictionCode,
  nigeriaLgaOptions,
  nigeriaLgaSelectOptions,
  nigeriaLgasForState,
  nigeriaStateCodeFromJurisdiction,
  nigeriaStateName,
  nigeriaStateSlug,
} from './nigeria-geo';
export { PageHeaderComponent, type PageBreadcrumb } from './page-header.component';
export { PreloaderComponent } from './preloader.component';
export { SkeletonComponent, type SkeletonPreset } from './skeleton.component';
export {
  applyTenantBranding,
  cacheTenantBranding,
  DEFAULT_DOCUMENT_BRANDING,
  DEFAULT_TENANT_BRANDING,
  DEFAULT_TENANT_THEME,
  normalizeTenantBranding,
  onThemeModeChanged,
  readCachedTenantBranding,
  syncBrandThemeToDocument,
  toTitleCase,
  type TenantBrandTheme,
  type TenantBranding,
  type TenantDocumentBranding,
} from './tenant-branding';
export { ThemeService, type ThemeMode } from './theme.service';
export { ThemeToggleComponent } from './theme-toggle.component';

/** Colors aligned to the Plentywise education portal UI. */
export const BrandTokens = {
  primary: '#155c36',
  primaryHover: '#0f3d21',
  secondary: '#1e293b',
  secondaryHover: '#0f172a',
  danger: '#dc2626',
  dangerHover: '#b91c1c',
  warning: '#d97706',
  soft: '#e8f5ee',
  deepGreen: '#0f3d21',
  green: '#155c36',
  navy: '#1e293b',
  gold: '#d97706',
  light: '#f4f5f7',
  ink: '#1e293b',
  fontDisplay: 'Sora',
  fontBody: 'Plus Jakarta Sans',
} as const;
