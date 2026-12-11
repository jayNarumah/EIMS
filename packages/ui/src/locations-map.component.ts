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
  fitZoomForSpan,
  osmTileUrl,
  projectLonLat,
  type FreeMapTile,
} from './map-tiles';

export interface LocationMapPin {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  detail?: string;
  /** Optional count shown on the pin */
  count?: number;
}

interface PlacedPin extends LocationMapPin {
  left: number;
  top: number;
}

interface MapTooltip {
  label: string;
  detail: string;
  count?: number;
  left: number;
  top: number;
}

/**
 * Multi-pin street map for campuses / schools.
 * Free OpenStreetMap raster tiles — no API key or map SDK.
 */
@Component({
  selector: 'pw-locations-map',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="pw-locations-map" role="img" [attr.aria-label]="ariaLabel">
      <div
        #stage
        class="pw-locations-map-stage"
        [style.height.px]="height"
      >
        @if (hasPins) {
          <div class="pw-locations-map-tiles" [style.transform]="tileTransform()">
            @for (tile of tiles; track tile.key) {
              <img
                class="pw-locations-map-tile"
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
          <div class="pw-locations-map-vignette" aria-hidden="true"></div>

          @for (pin of placedPins; track pin.id; let i = $index) {
            <button
              type="button"
              class="pw-locations-map-pin"
              [style.left.px]="pin.left"
              [style.top.px]="pin.top"
              [style.--delay]="i * 70 + 'ms'"
              [attr.aria-label]="pinAria(pin)"
              (mouseenter)="showTip(pin, $event)"
              (mousemove)="showTip(pin, $event)"
              (mouseleave)="clearTip()"
              (focus)="showTip(pin, $event)"
              (blur)="clearTip()"
            >
              <span class="pw-locations-map-pin-body" aria-hidden="true">
                @if (pin.count != null) {
                  <em>{{ shortCount(pin.count) }}</em>
                } @else {
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M12 3 4 8v2h2v9h4v-5h4v5h4V10h2V8l-8-5Zm0 2.2 5 3.1V10h-2v7h-2v-5H11v5H9v-7H7V8.3l5-3.1Z"
                    />
                  </svg>
                }
              </span>
              <span class="pw-locations-map-pin-label">{{ pin.label }}</span>
            </button>
          }

          @if (tooltip(); as tip) {
            <div
              class="pw-locations-map-tooltip"
              role="tooltip"
              [style.left.px]="tip.left"
              [style.top.px]="tip.top"
            >
              <strong>{{ tip.label }}</strong>
              @if (tip.count != null) {
                <span>{{ tip.count | number }}</span>
              }
              @if (tip.detail) {
                <em>{{ tip.detail }}</em>
              }
            </div>
          }

          <div class="pw-locations-map-badge">
            <strong>{{ badgeTitle }}</strong>
            <span>{{ pins.length }} location{{ pins.length === 1 ? '' : 's' }}</span>
          </div>
        } @else {
          <div class="pw-locations-map-empty">
            <strong>No mapped locations yet</strong>
            <p>Add campus geofence coordinates to plot branches on the map.</p>
          </div>
        }
      </div>
      @if (hasPins) {
        <p class="pw-locations-map-credit">{{ attribution }}</p>
      }
    </div>
  `,
})
export class LocationsMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('stage', { static: true }) stageRef!: ElementRef<HTMLElement>;

  @Input() pins: LocationMapPin[] = [];
  @Input() height = 320;
  /** Preferred single-pin zoom; multi-pin auto-fits. */
  @Input() zoom = 13;
  @Input() ariaLabel = 'Locations map';
  @Input() badgeTitle = 'On the map';

  readonly attribution = OSM_ATTRIBUTION;
  readonly stageWidth = signal(720);
  readonly tooltip = signal<MapTooltip | null>(null);

  private readonly tileSize = MAP_TILE_SIZE;
  private tileCacheKey = '';
  private tileCache: FreeMapTile[] = [];
  private resizeObserver: ResizeObserver | null = null;

  get hasPins() {
    return this.validPins.length > 0;
  }

  get validPins() {
    return this.pins.filter(
      (pin) =>
        Number.isFinite(pin.latitude) &&
        Number.isFinite(pin.longitude) &&
        pin.latitude >= -90 &&
        pin.latitude <= 90 &&
        pin.longitude >= -180 &&
        pin.longitude <= 180,
    );
  }

  get mapWidth() {
    return Math.max(this.stageWidth(), 240);
  }

  get centre() {
    const rows = this.validPins;
    if (!rows.length) {
      return { lat: 12.17, lon: 6.66 };
    }
    const lats = rows.map((row) => row.latitude);
    const lons = rows.map((row) => row.longitude);
    return {
      lat: (Math.min(...lats) + Math.max(...lats)) / 2,
      lon: (Math.min(...lons) + Math.max(...lons)) / 2,
    };
  }

  get fitZoom() {
    const rows = this.validPins;
    if (!rows.length) {
      return this.zoom;
    }
    if (rows.length === 1) {
      return Math.min(Math.max(this.zoom, 12), 16);
    }
    const lats = rows.map((row) => row.latitude);
    const lons = rows.map((row) => row.longitude);
    const spanLat = Math.max(...lats) - Math.min(...lats);
    const spanLon = Math.max(...lons) - Math.min(...lons);
    // Pad the span so pins aren't glued to the edge.
    const pad = 0.12;
    return fitZoomForSpan(
      Math.max(spanLon * (1 + pad), 0.008),
      Math.max(spanLat * (1 + pad), 0.008),
      this.mapWidth,
      this.height,
      64,
      6,
      15,
    );
  }

  get tiles() {
    const z = this.fitZoom;
    const { lat, lon } = this.centre;
    const key = `${lat}|${lon}|${z}|${this.mapWidth}|${this.height}|${this.validPins.length}`;
    if (key !== this.tileCacheKey) {
      this.tileCacheKey = key;
      this.tileCache = buildTileGrid(lon, lat, z, this.mapWidth, this.height, this.tileSize);
    }
    return this.tileCache;
  }

  get placedPins(): PlacedPin[] {
    const z = this.fitZoom;
    const { lat, lon } = this.centre;
    const centre = projectLonLat(lon, lat, z, this.tileSize);
    const pad = 28;
    return this.validPins.map((pin) => {
      const point = projectLonLat(pin.longitude, pin.latitude, z, this.tileSize);
      const left = this.mapWidth / 2 + (point.x - centre.x);
      const top = this.height / 2 + (point.y - centre.y);
      return {
        ...pin,
        left: Math.max(pad, Math.min(left, this.mapWidth - pad)),
        top: Math.max(pad + 12, Math.min(top, this.height - pad)),
      };
    });
  }

  ngAfterViewInit() {
    this.observeStage();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['pins'] || changes['height'] || changes['zoom']) {
      this.tileCacheKey = '';
    }
  }

  ngOnDestroy() {
    this.resizeObserver?.disconnect();
  }

  tileTransform() {
    const z = this.fitZoom;
    const { lat, lon } = this.centre;
    const { x, y } = projectLonLat(lon, lat, z, this.tileSize);
    return `translate(${this.mapWidth / 2 - x}px, ${this.height / 2 - y}px)`;
  }

  tileSrc(x: number, y: number) {
    return osmTileUrl(this.fitZoom, x, y);
  }

  pinAria(pin: LocationMapPin) {
    const bits = [pin.label];
    if (pin.count != null) {
      bits.push(`${pin.count}`);
    }
    if (pin.detail) {
      bits.push(pin.detail);
    }
    return bits.join(' · ');
  }

  showTip(pin: LocationMapPin, event: Event) {
    const stage = this.stageRef?.nativeElement;
    if (!stage) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    let left = 16;
    let top = 16;
    if ('clientX' in event && typeof (event as MouseEvent).clientX === 'number') {
      left = (event as MouseEvent).clientX - rect.left + 12;
      top = (event as MouseEvent).clientY - rect.top + 12;
    } else {
      const placed = this.placedPins.find((row) => row.id === pin.id);
      if (placed) {
        left = placed.left + 18;
        top = placed.top + 8;
      }
    }
    left = Math.max(10, Math.min(left, rect.width - 200));
    top = Math.max(10, Math.min(top, rect.height - 80));
    this.tooltip.set({
      label: pin.label,
      detail: pin.detail || '',
      count: pin.count,
      left,
      top,
    });
  }

  clearTip() {
    this.tooltip.set(null);
  }

  shortCount(count: number) {
    if (count >= 1000) {
      return `${(count / 1000).toFixed(count >= 10_000 ? 0 : 1)}k`;
    }
    return String(count);
  }

  private observeStage() {
    const el = this.stageRef?.nativeElement;
    if (!el || typeof ResizeObserver === 'undefined') {
      this.stageWidth.set(el?.clientWidth || 720);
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
    this.stageWidth.set(Math.round(el.clientWidth) || 720);
  }
}

/** Known Zamfara / demo city centres used when a branch has city but no geofence yet. */
export const CITY_MAP_COORDS: Record<string, { latitude: number; longitude: number }> = {
  gusau: { latitude: 12.1704, longitude: 6.6641 },
  'kaura namoda': { latitude: 12.5904, longitude: 6.5792 },
  'talata mafara': { latitude: 12.568, longitude: 6.062 },
  anka: { latitude: 12.108, longitude: 5.767 },
  bakura: { latitude: 12.426, longitude: 5.873 },
  bungudu: { latitude: 12.269, longitude: 6.563 },
  gummi: { latitude: 12.145, longitude: 5.228 },
  maru: { latitude: 11.604, longitude: 6.404 },
  tsafe: { latitude: 11.942, longitude: 6.921 },
  zurmi: { latitude: 12.777, longitude: 6.784 },
  shinkafi: { latitude: 13.073, longitude: 6.506 },
  maradun: { latitude: 12.55, longitude: 6.24 },
  abuja: { latitude: 9.0765, longitude: 7.3986 },
  kaduna: { latitude: 10.51, longitude: 7.417 },
};

export function coordsForCity(city?: string | null): { latitude: number; longitude: number } | null {
  if (!city) {
    return null;
  }
  const key = city.trim().toLowerCase();
  return CITY_MAP_COORDS[key] ?? null;
}
