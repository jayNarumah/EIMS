import { DecimalPipe } from '@angular/common';
import { Component, ElementRef, Input, inject, signal } from '@angular/core';
import {
  GENERIC_STATE_OUTLINE_PATH,
  GENERIC_STATE_VIEW,
  NIGERIA_OUTLINE_PATH,
  NIGERIA_STATE_REGIONS,
  NIGERIA_VIEW,
  nigeriaAnchorForCode,
  stateRegionPath,
} from './nigeria-map';
import {
  ZAMFARA_FOCUS_CODES,
  ZAMFARA_LGA_REGIONS,
  ZAMFARA_OUTLINE_PATH,
  ZAMFARA_VIEW,
  zamfaraAnchorForCode,
} from './zamfara-map';

interface MapRegion {
  code: string;
  name: string;
  focus: boolean;
  path: string;
}

export interface CountMapPoint {
  id: string;
  label: string;
  count: number;
  /** 0–100 position on the generic map plane (ignored for known Zamfara LGA codes) */
  x: number;
  /** 0–100 position on the generic map plane (ignored for known Zamfara LGA codes) */
  y: number;
  detail?: string;
  /** Short pin caption under the marker */
  pinLabel?: string;
}

interface PlacedPoint extends CountMapPoint {
  svgX: number;
  svgY: number;
  pin: string;
  rank: number;
  share: number;
}

interface MapTooltip {
  code: string;
  name: string;
  count: number;
  detail: string;
  left: number;
  top: number;
}

@Component({
  selector: 'pw-count-map',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="pw-count-map" [attr.data-tone]="tone" [attr.data-variant]="mapVariant">
      <div
        class="pw-count-map-plane"
        role="img"
        [attr.aria-label]="ariaLabel"
        (mouseleave)="clearTooltip()"
      >
        <svg
          [attr.viewBox]="'0 0 ' + viewWidth + ' ' + viewHeight"
          preserveAspectRatio="xMidYMid meet"
          class="pw-count-map-svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="pwMapWash" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#dfe9e2" />
              <stop offset="40%" stop-color="#f3f7f4" />
              <stop offset="100%" stop-color="#e6eee8" />
            </linearGradient>
            <radialGradient id="pwMapGlow" cx="48%" cy="42%" r="55%">
              <stop offset="0%" stop-color="rgba(255,255,255,0.55)" />
              <stop offset="100%" stop-color="rgba(255,255,255,0)" />
            </radialGradient>
            <linearGradient id="pwChoroScale" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#d5e6d9" />
              <stop offset="40%" stop-color="#7eb388" />
              <stop offset="75%" stop-color="#2f7a42" />
              <stop offset="100%" stop-color="#174f28" />
            </linearGradient>
            <filter id="pwMapShadow" x="-12%" y="-12%" width="124%" height="124%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-opacity="0.14" />
            </filter>
            <filter id="pwPinShadow" x="-40%" y="-40%" width="180%" height="180%">
              <feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-opacity="0.28" />
            </filter>
            <clipPath id="pwMapLandClip">
              <path [attr.d]="activeOutline" />
            </clipPath>
          </defs>

          <rect
            x="0"
            y="0"
            [attr.width]="viewWidth"
            [attr.height]="viewHeight"
            fill="url(#pwMapWash)"
            rx="18"
          />
          <rect
            x="0"
            y="0"
            [attr.width]="viewWidth"
            [attr.height]="viewHeight"
            fill="url(#pwMapGlow)"
            rx="18"
          />

          @if (mapVariant === 'nigeria' || mapVariant === 'zamfara' || mapVariant === 'state') {
            <text class="pw-count-map-title" x="18" y="28">{{ resolvedMapTitle }}</text>

            <g class="pw-count-map-compass-rose" [attr.transform]="'translate(' + (viewWidth - 32) + ' 32)'">
              <circle r="13" fill="rgba(255,255,255,0.85)" stroke="#8aa692" stroke-width="0.9" />
              <path d="M0 -9 L2.6 1.5 L0 0 L-2.6 1.5 Z" fill="#2f6b3c" />
              <path d="M0 9 L2.6 -1.5 L0 0 L-2.6 -1.5 Z" fill="#9bb5a1" />
              <text class="pw-count-map-compass" text-anchor="middle" y="-15">N</text>
            </g>

            <path
              class="pw-count-map-land-shadow"
              [attr.d]="activeOutline"
              filter="url(#pwMapShadow)"
              transform="translate(2 3)"
            />

            <path class="pw-count-map-land" [attr.d]="activeOutline" />

            @if (activeRegions.length) {
              <g clip-path="url(#pwMapLandClip)">
                @for (region of activeRegions; track region.code) {
                  <path
                    class="pw-count-map-lga"
                    [class.is-focus]="region.focus"
                    [class.is-active]="hasCount(region.code)"
                    [class.is-hover]="tooltip()?.code === region.code"
                    [attr.d]="region.path"
                    [attr.fill]="choroplethFill(region.code)"
                    tabindex="0"
                    role="img"
                    [attr.aria-label]="regionTooltipLabel(region.code, region.name)"
                    (mouseenter)="showRegionTooltip($event, region.code, region.name)"
                    (mousemove)="moveTooltip($event, region.code, region.name)"
                    (focus)="showRegionTooltip($event, region.code, region.name)"
                    (blur)="clearTooltip()"
                    (keydown.escape)="clearTooltip()"
                  ></path>
                }
              </g>
            }

            <path class="pw-count-map-land-stroke" [attr.d]="activeOutline" fill="none" />

            <g class="pw-count-map-scale" [attr.transform]="'translate(16 ' + (viewHeight - 24) + ')'">
              <text class="pw-count-map-scale-label" x="0" y="-5">Fewer</text>
              <rect x="36" y="-12" width="86" height="8" rx="4" fill="#fff" opacity="0.75" />
              <rect x="38" y="-10" width="82" height="4" rx="2" fill="url(#pwChoroScale)" />
              <text class="pw-count-map-scale-label" x="128" y="-5">More</text>
            </g>
            <text class="pw-count-map-credit" [attr.x]="viewWidth - 16" [attr.y]="viewHeight - 10" text-anchor="end">
              {{ mapCredit }}
            </text>
          } @else {
            <path
              class="pw-count-map-land"
              d="M48 72 C92 48 148 40 198 46 C248 52 292 68 328 92 C352 108 368 136 372 168
                 C376 204 358 232 322 248 C278 268 222 272 168 262 C118 252 78 228 58 192
                 C42 164 36 128 48 72 Z"
              filter="url(#pwMapShadow)"
            />
            <path
              class="pw-count-map-grid"
              d="M80 90 H340 M70 130 H350 M60 170 H355 M70 210 H340 M90 110 V240 M140 95 V250
                 M200 88 V255 M260 95 V248 M310 110 V230"
            />
          }

          @for (point of placedPoints; track point.id; let i = $index) {
            <g
              class="pw-count-map-marker-hit"
              [attr.transform]="'translate(' + point.svgX + ' ' + point.svgY + ')'"
              (mouseenter)="showPointTooltip($event, point)"
              (mousemove)="movePointTooltip($event, point)"
              (mouseleave)="clearTooltip()"
            >
              <g class="pw-count-map-marker" [style.--delay]="i * 60 + 'ms'">
                <circle class="pw-count-map-halo" [attr.r]="dotRadius(point.count) + 11" />
                <circle
                  class="pw-count-map-dot"
                  [attr.r]="dotRadius(point.count)"
                  filter="url(#pwPinShadow)"
                />
                <text class="pw-count-map-count" text-anchor="middle" dy="4">
                  {{ shortCount(point.count) }}
                </text>
                <g [attr.transform]="'translate(0 ' + (dotRadius(point.count) + 18) + ')'">
                  <rect
                    class="pw-count-map-chip"
                    [attr.x]="-chipWidth(point.pin) / 2"
                    y="-9"
                    [attr.width]="chipWidth(point.pin)"
                    height="16"
                    rx="8"
                  />
                  <text class="pw-count-map-pin-label" text-anchor="middle" y="2.5">
                    {{ point.pin }}
                  </text>
                </g>
              </g>
            </g>
          }
        </svg>

        @if (tooltip(); as tip) {
          <div
            class="pw-count-map-tooltip"
            role="tooltip"
            [style.left.px]="tip.left"
            [style.top.px]="tip.top"
          >
            <strong>{{ tip.name }}</strong>
            <span>{{ tip.count | number }} {{ countUnit.toLowerCase() }}</span>
            @if (tip.detail) {
              <em>{{ tip.detail }}</em>
            }
          </div>
        }

        @if (!placedPoints.length) {
          <p class="pw-count-map-empty">No locations with counts yet.</p>
        }
      </div>

      <div class="pw-count-map-side">
        @if (countUnit) {
          <p class="pw-count-map-unit">{{ countUnit }}</p>
        }
        <p class="pw-count-map-rank-title">{{ rankTitle }}</p>
        <ol class="pw-count-map-legend">
          @for (point of rankedPoints; track point.id; let i = $index) {
            <li
              [style.--delay]="i * 50 + 'ms'"
              [class.is-hover]="tooltip()?.code === point.id"
              (mouseenter)="highlightLegend(point.id)"
              (mouseleave)="clearTooltip()"
            >
              <em class="pw-count-map-rank" aria-hidden="true">{{ i + 1 }}</em>
              <span
                class="pw-count-map-swatch"
                [style.background]="choroplethFill(point.id)"
                aria-hidden="true"
              ></span>
              <div>
                <strong>{{ point.label }}</strong>
                @if (point.detail) {
                  <span>{{ point.detail }}</span>
                }
                <div class="pw-count-map-share" aria-hidden="true">
                  <i [style.width.%]="point.share"></i>
                </div>
              </div>
              <em>{{ point.count | number }}</em>
            </li>
          } @empty {
            <li class="is-empty"><span>No map regions in scope.</span></li>
          }
        </ol>
      </div>
    </div>
  `,
})
export class CountMapComponent {
  @Input() points: CountMapPoint[] = [];
  @Input() tone: 'green' | 'gold' = 'green';
  @Input() ariaLabel = 'Map with counts';
  @Input() maxLegend = 8;
  @Input() countUnit = 'Students';
  @Input() mapTitle = '';
  @Input() rankTitle = 'Top areas';
  /** When true, zero-count pins still render (useful for empty LGEAs in scope). */
  @Input() showZeros = true;
  /**
   * `nigeria` — federal FME country outline with state pins.
   * `zamfara` — detailed ADM1 LGA choropleth (reference seed).
   * `state` — generic state silhouette for other states.
   * `plane` — abstract placement plane.
   */
  @Input() mapVariant: 'nigeria' | 'zamfara' | 'state' | 'plane' = 'plane';

  private readonly host = inject(ElementRef<HTMLElement>);

  readonly nigeriaOutline = NIGERIA_OUTLINE_PATH;
  readonly zamfaraOutline = ZAMFARA_OUTLINE_PATH;
  readonly tooltip = signal<MapTooltip | null>(null);

  get activeOutline() {
    if (this.mapVariant === 'nigeria') {
      return this.nigeriaOutline;
    }
    if (this.mapVariant === 'zamfara') {
      return this.zamfaraOutline;
    }
    if (this.mapVariant === 'state') {
      return GENERIC_STATE_OUTLINE_PATH;
    }
    return this.zamfaraOutline;
  }

  /** Same choropleth region interaction model for federal, Zamfara, and other states. */
  get activeRegions(): MapRegion[] {
    if (this.mapVariant === 'zamfara') {
      return ZAMFARA_LGA_REGIONS.map((region) => ({
        code: region.code,
        name: region.name,
        focus: region.focus,
        path: region.path,
      }));
    }
    if (this.mapVariant === 'nigeria') {
      return NIGERIA_STATE_REGIONS.map((region) => ({ ...region }));
    }
    if (this.mapVariant === 'state') {
      return this.stateRegionCells;
    }
    return [];
  }

  get mapCredit() {
    if (this.mapVariant === 'zamfara') {
      return 'Boundary: geoBoundaries / GRID3';
    }
    if (this.mapVariant === 'nigeria') {
      return 'Federal map · state regions';
    }
    if (this.mapVariant === 'state') {
      return 'State scope · LGA regions';
    }
    return '';
  }

  get resolvedMapTitle() {
    if (this.mapTitle) {
      return this.mapTitle;
    }
    if (this.mapVariant === 'nigeria') {
      return 'Federal Republic of Nigeria';
    }
    if (this.mapVariant === 'zamfara') {
      return 'Zamfara State';
    }
    return 'State';
  }

  get viewWidth() {
    if (this.mapVariant === 'nigeria') {
      return NIGERIA_VIEW.width;
    }
    if (this.mapVariant === 'zamfara') {
      return ZAMFARA_VIEW.width;
    }
    if (this.mapVariant === 'state') {
      return GENERIC_STATE_VIEW.width;
    }
    return 400;
  }

  get viewHeight() {
    if (this.mapVariant === 'nigeria') {
      return NIGERIA_VIEW.height;
    }
    if (this.mapVariant === 'zamfara') {
      return ZAMFARA_VIEW.height;
    }
    if (this.mapVariant === 'state') {
      return GENERIC_STATE_VIEW.height;
    }
    return 280;
  }

  private stateCellCenter(index: number, total: number): { x: number; y: number; radius: number } {
    const count = Math.max(total, 1);
    const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
    const rows = Math.max(1, Math.ceil(count / cols));
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      x: 88 + (col + 0.5) * ((this.viewWidth - 130) / cols),
      y: 96 + (row + 0.5) * ((this.viewHeight - 150) / rows),
      radius: Math.max(18, Math.min(34, 120 / Math.sqrt(count))),
    };
  }

  private get stateRegionCells(): MapRegion[] {
    const source = this.mapPoints;
    return source.map((point, index) => {
      const cell = this.stateCellCenter(index, source.length);
      return {
        code: point.id,
        name: point.label,
        focus: point.count > 0,
        path: stateRegionPath(cell.x, cell.y, cell.radius),
      };
    });
  }

  get mapPoints() {
    if (this.mapVariant === 'zamfara') {
      const lgas = this.points.filter((point) => ZAMFARA_FOCUS_CODES.has(point.id));
      if (lgas.length) {
        return lgas;
      }
      return this.points.filter((point) => point.id === 'NG-ZA' || point.id.startsWith('NG-ZA'));
    }
    if (this.mapVariant === 'nigeria') {
      return this.points.filter(
        (point) => /^NG-[A-Z]{2}$/i.test(point.id) || !!nigeriaAnchorForCode(point.id),
      );
    }
    return this.points;
  }

  get placedPoints(): PlacedPoint[] {
    const source = this.showZeros
      ? this.mapPoints
      : this.mapPoints.filter((point) => point.count > 0 || this.mapPoints.length <= 4);
    const ranked = [...source].sort((a, b) => b.count - a.count);
    const max = Math.max(...ranked.map((row) => row.count), 1);

    return source.map((point, index) => {
      const rank = ranked.findIndex((row) => row.id === point.id) + 1;
      const share = Math.round((point.count / max) * 100);
      if (this.mapVariant === 'zamfara') {
        const anchor = zamfaraAnchorForCode(point.id);
        if (anchor) {
          return {
            ...point,
            svgX: anchor.x,
            svgY: anchor.y,
            pin: point.pinLabel || anchor.pin,
            rank,
            share,
          };
        }
      }
      if (this.mapVariant === 'nigeria') {
        const anchor = nigeriaAnchorForCode(point.id);
        if (anchor) {
          return {
            ...point,
            svgX: anchor.x,
            svgY: anchor.y,
            pin: point.pinLabel || anchor.pin,
            rank,
            share,
          };
        }
      }
      if (this.mapVariant === 'state') {
        const cell = this.stateCellCenter(index, source.length);
        return {
          ...point,
          svgX: cell.x,
          svgY: cell.y,
          pin: point.pinLabel || this.shortLabel(point.label) || `Area ${index + 1}`,
          rank,
          share,
        };
      }
      return {
        ...point,
        svgX: this.mapX(point.x),
        svgY: this.mapY(point.y),
        pin: point.pinLabel || this.shortLabel(point.label) || `Area ${index + 1}`,
        rank,
        share,
      };
    });
  }

  get rankedPoints(): PlacedPoint[] {
    return [...this.placedPoints].sort((a, b) => b.count - a.count).slice(0, this.maxLegend);
  }

  get maxCount() {
    return Math.max(...this.mapPoints.map((point) => point.count), 0);
  }

  hasCount(code: string) {
    return this.mapPoints.some((point) => point.id === code && point.count > 0);
  }

  countFor(code: string) {
    return this.mapPoints.find((point) => point.id === code)?.count ?? 0;
  }

  detailFor(code: string) {
    return this.mapPoints.find((point) => point.id === code)?.detail ?? '';
  }

  regionTooltipLabel(code: string, name: string) {
    const count = this.countFor(code);
    const detail = this.detailFor(code);
    const students = `${count.toLocaleString()} ${this.countUnit.toLowerCase()}`;
    return detail ? `${name}: ${students}; ${detail}` : `${name}: ${students}`;
  }

  showRegionTooltip(event: Event, code: string, name: string) {
    this.setTooltipFromEvent(event, code, name);
  }

  moveTooltip(event: Event, code: string, name: string) {
    this.setTooltipFromEvent(event, code, name);
  }

  showPointTooltip(event: Event, point: PlacedPoint) {
    this.setTooltipFromEvent(event, point.id, point.label || point.pin, point.count, point.detail);
  }

  movePointTooltip(event: Event, point: PlacedPoint) {
    this.setTooltipFromEvent(event, point.id, point.label || point.pin, point.count, point.detail);
  }

  highlightLegend(code: string) {
    const region = this.activeRegions.find((row) => row.code === code);
    const point = this.mapPoints.find((row) => row.id === code);
    const name = region?.name || point?.label || code;
    const plane = this.host.nativeElement.querySelector('.pw-count-map-plane') as HTMLElement | null;
    const width = plane?.clientWidth ?? 280;
    this.tooltip.set({
      code,
      name,
      count: this.countFor(code),
      detail: this.detailFor(code) || (point?.detail ?? ''),
      left: Math.min(width - 190, 24),
      top: 40,
    });
  }

  clearTooltip() {
    this.tooltip.set(null);
  }

  private setTooltipFromEvent(
    event: Event,
    code: string,
    name: string,
    count = this.countFor(code),
    detail = this.detailFor(code),
  ) {
    const native = event as MouseEvent | FocusEvent;
    const plane = (native.currentTarget as Element | null)?.closest(
      '.pw-count-map-plane',
    ) as HTMLElement | null;
    if (!plane) {
      return;
    }
    const rect = plane.getBoundingClientRect();
    let left = 16;
    let top = 16;
    if ('clientX' in native && typeof native.clientX === 'number' && native.clientX > 0) {
      left = native.clientX - rect.left + 14;
      top = native.clientY - rect.top + 14;
    } else {
      // Keyboard focus: park near top of map
      left = 24;
      top = 40;
    }
    const tipWidth = 180;
    const tipHeight = 72;
    left = Math.max(10, Math.min(left, rect.width - tipWidth - 10));
    top = Math.max(10, Math.min(top, rect.height - tipHeight - 10));
    this.tooltip.set({
      code,
      name,
      count,
      detail: detail || '',
      left,
      top,
    });
  }

  choroplethFill(code: string) {
    const count = this.countFor(code);
    const max = this.maxCount;
    if (count <= 0 || max <= 0) {
      if (this.mapVariant === 'zamfara' && !ZAMFARA_FOCUS_CODES.has(code)) {
        return '#cfdcd2';
      }
      return '#dce8df';
    }
    const t = Math.min(1, Math.max(0.22, Math.pow(count / max, 0.85)));
    const stops = [
      [190, 216, 194],
      [110, 168, 120],
      [40, 118, 60],
      [18, 72, 34],
    ];
    const scaled = t * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(scaled));
    const f = scaled - i;
    const a = stops[i];
    const b = stops[i + 1];
    const r = Math.round(a[0] + (b[0] - a[0]) * f);
    const g = Math.round(a[1] + (b[1] - a[1]) * f);
    const bl = Math.round(a[2] + (b[2] - a[2]) * f);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  chipWidth(label: string) {
    return Math.max(44, Math.min(110, 16 + label.length * 6.2));
  }

  mapX(pct: number) {
    return Math.min(100, Math.max(0, pct)) * (this.viewWidth / 100);
  }

  mapY(pct: number) {
    return Math.min(100, Math.max(0, pct)) * (this.viewHeight / 100);
  }

  dotRadius(count: number) {
    const max = Math.max(...this.mapPoints.map((point) => point.count), 1);
    const ratio = count <= 0 ? 0 : count / max;
    return 9 + Math.round(ratio * 11);
  }

  shortCount(count: number) {
    if (count >= 1_000_000) {
      return `${(count / 1_000_000).toFixed(1)}M`;
    }
    if (count >= 10_000) {
      return `${Math.round(count / 1000)}k`;
    }
    if (count >= 1000) {
      return `${(count / 1000).toFixed(1)}k`;
    }
    return String(count);
  }

  shortLabel(label: string) {
    const cleaned = label
      .replace(/\s+LGA\b/i, '')
      .replace(/\s+Local Government Education Authority\b/i, '');
    return cleaned.length > 14 ? `${cleaned.slice(0, 12)}…` : cleaned;
  }
}
