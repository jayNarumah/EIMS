export { dismissBootPreloader } from './boot-preloader';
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
export { FrameComponent } from './frame.component';
export { IconComponent } from './icon.component';
export { LoginShellComponent } from './login-shell.component';
export { ModalComponent } from './modal.component';
export { PageHeaderComponent, type PageBreadcrumb } from './page-header.component';
export { PreloaderComponent } from './preloader.component';
export { SkeletonComponent, type SkeletonPreset } from './skeleton.component';
export { ThemeService, type ThemeMode } from './theme.service';
export { ThemeToggleComponent } from './theme-toggle.component';

/** Colors aligned to the Plentywise education portal UI. */
export const BrandTokens = {
  deepGreen: '#0f3d21',
  green: '#155c36',
  navy: '#1e293b',
  gold: '#d97706',
  light: '#f4f5f7',
  ink: '#1e293b',
  fontDisplay: 'Sora',
  fontBody: 'Plus Jakarta Sans',
} as const;
