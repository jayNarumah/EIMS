/**
 * Free raster basemap helpers — OpenStreetMap tiles, no API key / SDK.
 * Attribution required: © OpenStreetMap contributors
 */

export const MAP_TILE_SIZE = 256;

/** OSM “HOT” style — clear roads/labels, free, no key. */
export function osmTileUrl(z: number, x: number, y: number): string {
  const n = Math.pow(2, z);
  const wrappedX = ((x % n) + n) % n;
  const sub = ['a', 'b', 'c'][Math.abs(wrappedX + y) % 3];
  return `https://${sub}.tile.openstreetmap.fr/hot/${z}/${wrappedX}/${y}.png`;
}

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

export function projectLonLat(
  lon: number,
  lat: number,
  zoom: number,
  tileSize = MAP_TILE_SIZE,
): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * n * tileSize;
  const latRad = (lat * Math.PI) / 180;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n * tileSize;
  return { x, y };
}

export function metresPerPixel(latitude: number, zoom: number): number {
  return (156543.03392 * Math.cos((latitude * Math.PI) / 180)) / Math.pow(2, zoom);
}

/** Choose a zoom so a lon/lat span fits inside the stage with padding. */
export function fitZoomForSpan(
  spanLon: number,
  spanLat: number,
  width: number,
  height: number,
  paddingPx = 56,
  minZoom = 5,
  maxZoom = 16,
): number {
  const usableW = Math.max(width - paddingPx * 2, 80);
  const usableH = Math.max(height - paddingPx * 2, 80);
  if (spanLon <= 0 && spanLat <= 0) {
    return Math.min(maxZoom, 14);
  }
  for (let z = maxZoom; z >= minZoom; z--) {
    const world = MAP_TILE_SIZE * Math.pow(2, z);
    const pxLon = (spanLon / 360) * world;
    const pxLat = (spanLat / 170) * world; // approx mercator vertical span
    if (pxLon <= usableW && pxLat <= usableH) {
      return z;
    }
  }
  return minZoom;
}

export function zoomForRadiusMeters(
  latitude: number,
  radiusMeters: number,
  stageMin: number,
  paddingPx = 48,
  minZoom = 12,
  maxZoom = 18,
): number {
  const targetPx = Math.max(stageMin / 2 - paddingPx, 48);
  for (let z = maxZoom; z >= minZoom; z--) {
    const mpp = metresPerPixel(latitude, z);
    const radiusPx = radiusMeters / Math.max(mpp, 0.01);
    if (radiusPx * 2.2 <= stageMin - paddingPx * 2 && radiusPx >= targetPx * 0.35) {
      return z;
    }
  }
  return 15;
}

export interface FreeMapTile {
  key: string;
  x: number;
  y: number;
  left: number;
  top: number;
}

export function buildTileGrid(
  lon: number,
  lat: number,
  zoom: number,
  width: number,
  height: number,
  tileSize = MAP_TILE_SIZE,
): FreeMapTile[] {
  const { x, y } = projectLonLat(lon, lat, zoom, tileSize);
  const centreTileX = Math.floor(x / tileSize);
  const centreTileY = Math.floor(y / tileSize);
  const spanX = Math.ceil(width / tileSize) + 2;
  const spanY = Math.ceil(height / tileSize) + 2;
  const maxY = Math.pow(2, zoom);
  const out: FreeMapTile[] = [];
  for (let dy = -spanY; dy <= spanY; dy++) {
    for (let dx = -spanX; dx <= spanX; dx++) {
      const tx = centreTileX + dx;
      const ty = centreTileY + dy;
      if (ty < 0 || ty >= maxY) {
        continue;
      }
      out.push({
        key: `${zoom}/${tx}/${ty}`,
        x: tx,
        y: ty,
        left: tx * tileSize,
        top: ty * tileSize,
      });
    }
  }
  return out;
}
