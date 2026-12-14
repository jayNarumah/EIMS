import { DecimalPipe } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  signal,
} from '@angular/core';
import {
  MAP_TILE_SIZE,
  OSM_ATTRIBUTION,
  buildTileGrid,
  metresPerPixel,
  osmTileUrl,
  projectLonLat,
  zoomForRadiusMeters,
  type FreeMapTile,
} from './map-tiles';

/**
 * Lightweight street-map preview with a geofence overlay.
 * Free OpenStreetMap raster tiles — no API key or map SDK.
 */
@Component({
  selector: 'pw-geofence-map',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="pw-geofence-map" role="img" [attr.aria-label]="ariaLabel">
      <div #stage class="pw-geofence-map-stage" [style.height.px]="height">
        <div class="pw-geofence-map-tiles" [style.transform]="tileTransform()">
          @for (tile of tiles; track tile.key) {
            <img
              class="pw-geofence-map-tile"
              [src]="tileSrc(tile.x, tile.y)"
              [style.left.px]="tile.left"
              [style.top.px]="tile.top"
              width="256"
              height="256"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
            />
          }
        </div>

        <div class="pw-geofence-map-vignette" aria-hidden="true"></div>

        <svg
          class="pw-geofence-map-overlay"
          [attr.viewBox]="'0 0 ' + mapWidth + ' ' + height"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <defs>
            <radialGradient [attr.id]="fillId" cx="50%" cy="48%" r="58%">
              <stop offset="0%" stop-color="rgba(47, 107, 60, 0.32)" />
              <stop offset="55%" stop-color="rgba(47, 107, 60, 0.18)" />
              <stop offset="100%" stop-color="rgba(47, 107, 60, 0.04)" />
            </radialGradient>
            <filter [attr.id]="shadowId" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="3" stdDeviation="2.4" flood-opacity="0.28" />
            </filter>
          </defs>

          <ellipse
            class="pw-geofence-map-pulse"
            [attr.cx]="cx"
            [attr.cy]="cy"
            [attr.rx]="zoneRadiusPx() * 1.18"
            [attr.ry]="zoneRadiusPx() * 1.05"
            fill="none"
          />
          <ellipse
            class="pw-geofence-map-pulse is-delayed"
            [attr.cx]="cx"
            [attr.cy]="cy"
            [attr.rx]="zoneRadiusPx() * 1.32"
            [attr.ry]="zoneRadiusPx() * 1.18"
            fill="none"
          />

          <path
            class="pw-geofence-map-zone"
            [attr.d]="zonePath()"
            [attr.fill]="'url(#' + fillId + ')'"
          />
          <path class="pw-geofence-map-zone-stroke" [attr.d]="zonePath()" fill="none" />

          <g [attr.transform]="'translate(' + cx + ' ' + (cy - 16) + ')'">
            <g class="pw-geofence-map-pin" [attr.filter]="'url(#' + shadowId + ')'">
              <path
                class="pw-geofence-map-pin-body"
                d="M0 -30 C-13 -30 -22 -19 -22 -6 C-22 10 0 32 0 32 C0 32 22 10 22 -6 C22 -19 13 -30 0 -30 Z"
              />
              <circle cx="0" cy="-9" r="10" fill="#fff" />
              <path
                d="M-5.5 -12.5 H5.5 V-7.5 H2.2 V-3 H5.5 V2 H-5.5 V-3 H-2.2 V-7.5 H-5.5 Z"
                fill="#2f6b3c"
              />
            </g>
          </g>

          @if (hasLivePosition()) {
            <g [attr.transform]="'translate(' + liveX() + ' ' + liveY() + ')'">
              <circle class="pw-geofence-map-live-ring" r="18" fill="none" />
              <circle class="pw-geofence-map-live-dot" r="7" />
            </g>
          }
        </svg>

        <div class="pw-geofence-map-badge">
          <strong>{{ label || 'Campus' }}</strong>
          <span>Geofence: {{ radiusMeters | number }} m</span>
          @if (hasLivePosition()) {
            <span>Your live position</span>
          }
        </div>
      </div>
      <p class="pw-geofence-map-credit">{{ attribution }}</p>
    </div>
  `,
})
export class GeofenceMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('stage', { static: true }) stageRef!: ElementRef<HTMLElement>;

  @Input() latitude = 12.1704;
  @Input() longitude = 6.6641;
  @Input() radiusMeters = 300;
  @Input() label = '';
  /** Optional live device position shown as a second marker. */
  @Input() userLatitude: number | null = null;
  @Input() userLongitude: number | null = null;
  /** Hint only — zoom is auto-fitted so the fence fills the frame nicely. */
  @Input() zoom = 16;
  @Input() height = 320;
  @Input() ariaLabel = 'Campus geofence map';

  readonly attribution = OSM_ATTRIBUTION;
  readonly stageWidth = signal(640);
  readonly fillId = `pwGeoFill-${Math.random().toString(36).slice(2, 8)}`;
  readonly shadowId = `pwGeoShadow-${Math.random().toString(36).slice(2, 8)}`;

  private readonly tileSize = MAP_TILE_SIZE;
  private tileCacheKey = '';
  private tileCache: FreeMapTile[] = [];
  private resizeObserver: ResizeObserver | null = null;

  get mapWidth() {
    return Math.max(this.stageWidth(), 240);
  }

  get cx() {
    return this.mapWidth / 2;
  }

  get cy() {
    return this.height / 2;
  }

  get fitZoom() {
    return zoomForRadiusMeters(
      this.latitude,
      this.radiusMeters,
      Math.min(this.mapWidth, this.height),
      56,
      13,
      18,
    );
  }

  get tiles() {
    const z = this.fitZoom;
    const key = `${this.latitude}|${this.longitude}|${z}|${this.mapWidth}|${this.height}`;
    if (key !== this.tileCacheKey) {
      this.tileCacheKey = key;
      this.tileCache = buildTileGrid(
        this.longitude,
        this.latitude,
        z,
        this.mapWidth,
        this.height,
        this.tileSize,
      );
    }
    return this.tileCache;
  }

  ngAfterViewInit() {
    this.observeStage();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (
      changes['latitude'] ||
      changes['longitude'] ||
      changes['radiusMeters'] ||
      changes['height'] ||
      changes['zoom']
    ) {
      this.tileCacheKey = '';
    }
  }

  ngOnDestroy() {
    this.resizeObserver?.disconnect();
  }

  tileTransform() {
    const z = this.fitZoom;
    const { x, y } = projectLonLat(this.longitude, this.latitude, z, this.tileSize);
    return `translate(${this.mapWidth / 2 - x}px, ${this.height / 2 - y}px)`;
  }

  zoneRadiusPx() {
    const mpp = metresPerPixel(this.latitude, this.fitZoom);
    const px = this.radiusMeters / Math.max(mpp, 0.01);
    const maxR = Math.min(this.mapWidth, this.height) * 0.38;
    return Math.max(48, Math.min(px, maxR));
  }

  hasLivePosition() {
    return (
      this.userLatitude != null &&
      this.userLongitude != null &&
      Number.isFinite(this.userLatitude) &&
      Number.isFinite(this.userLongitude)
    );
  }

  liveX() {
    if (!this.hasLivePosition()) {
      return this.cx;
    }
    const z = this.fitZoom;
    const centre = projectLonLat(this.longitude, this.latitude, z, this.tileSize);
    const live = projectLonLat(this.userLongitude!, this.userLatitude!, z, this.tileSize);
    return this.cx + (live.x - centre.x);
  }

  liveY() {
    if (!this.hasLivePosition()) {
      return this.cy;
    }
    const z = this.fitZoom;
    const centre = projectLonLat(this.longitude, this.latitude, z, this.tileSize);
    const live = projectLonLat(this.userLongitude!, this.userLatitude!, z, this.tileSize);
    return this.cy + (live.y - centre.y);
  }

  zonePath() {
    const rx = this.zoneRadiusPx();
    const ry = rx * 0.9;
    const lobes = [
      [0.05, -1.0],
      [0.72, -0.78],
      [1.05, -0.18],
      [0.82, 0.62],
      [0.12, 1.02],
      [-0.7, 0.78],
      [-1.02, 0.08],
      [-0.68, -0.7],
    ];
    return lobes
      .map(([dx, dy], index) => {
        const x = this.cx + dx * rx;
        const y = this.cy + dy * ry;
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ')
      .concat(' Z');
  }

  tileSrc(x: number, y: number) {
    return osmTileUrl(this.fitZoom, x, y);
  }

  private observeStage() {
    const el = this.stageRef?.nativeElement;
    if (!el || typeof ResizeObserver === 'undefined') {
      this.stageWidth.set(el?.clientWidth || 640);
      return;
    }
    this.resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && Math.abs(width - this.stageWidth()) > 1) {
        this.stageWidth.set(Math.round(width));
        this.tileCacheKey = '';
      }
    });
    this.resizeObserver.observe(el);
    this.stageWidth.set(Math.round(el.clientWidth) || 640);
  }
}
