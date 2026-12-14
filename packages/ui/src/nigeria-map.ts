/**
 * Federal (FME) Nigeria map geometry for oversight count maps.
 * Outline is a simplified ADM0 ring projected equirectangular into the viewBox.
 * State pins use approximate centroids — not ADM1 polygons (INV-17: maps from jurisdiction).
 */

export const NIGERIA_BOUNDS = {
  west: 2.68,
  east: 14.68,
  south: 4.27,
  north: 13.89,
} as const;

export const NIGERIA_VIEW = { width: 460, height: 420, pad: 18 } as const;

export const NIGERIA_OUTLINE_PATH =
  'M20.47 316.98 L32.84 314.98 L41.67 312.99 L48.74 318.97 L61.11 316.98 L71.71 322.96 L84.07 326.96 L96.44 332.94 L105.27 338.93 L112.34 350.91 L117.64 362.88 L124.71 374.86 L133.54 384.84 L144.14 392.82 L154.74 396.81 L167.11 398.81 L177.71 396.81 L188.31 392.82 L198.91 390.82 L209.51 392.82 L220.11 390.82 L230.71 386.83 L239.54 382.84 L248.37 378.85 L255.44 372.86 L260.74 364.88 L264.27 354.9 L266.04 344.92 L260.74 336.94 L253.67 330.95 L248.37 322.96 L246.61 312.99 L250.14 303.01 L257.21 295.02 L266.04 289.04 L274.87 283.05 L283.71 277.06 L294.31 273.07 L304.91 271.07 L315.51 275.06 L326.11 281.05 L336.71 285.04 L347.31 287.04 L357.91 283.05 L366.74 275.06 L372.04 265.09 L377.34 253.11 L382.64 241.14 L387.94 229.16 L393.24 217.19 L398.54 205.21 L402.07 193.23 L405.61 181.26 L409.14 169.28 L412.67 157.31 L416.21 145.33 L419.74 133.36 L423.27 121.38 L426.81 109.41 L430.34 97.43 L432.11 85.46 L428.57 73.48 L421.51 65.5 L412.67 59.51 L402.07 55.52 L391.47 51.53 L380.87 47.54 L370.27 45.54 L359.67 43.55 L349.07 41.55 L338.47 39.56 L327.87 37.56 L317.27 35.56 L306.67 33.57 L296.07 31.57 L285.47 31.57 L274.87 33.57 L264.27 37.56 L253.67 43.55 L244.84 51.53 L237.77 59.51 L230.71 69.49 L223.64 79.47 L216.57 89.45 L207.74 97.43 L197.14 103.42 L186.54 107.41 L175.94 111.41 L165.34 113.4 L154.74 113.4 L144.14 111.41 L133.54 109.41 L122.94 105.42 L112.34 99.43 L103.51 91.45 L96.44 83.46 L89.37 77.48 L80.54 73.48 L71.71 75.48 L62.87 81.47 L55.81 89.45 L48.74 99.43 L43.44 111.41 L38.14 123.38 L34.61 135.36 L31.07 147.33 L27.54 159.31 L25.77 171.28 L24.01 183.26 L22.24 197.23 L20.47 211.2 L18.71 225.17 L18.71 239.14 L18.71 253.11 L18.71 267.08 L18.71 281.05 L19.41 295.02 L20.47 308.99 Z';

/** Approximate ADM1 centroids in the Nigeria viewBox. */
export const NIGERIA_STATE_ANCHORS: Readonly<
  Record<string, { x: number; y: number; pin: string }>
> = {
  'NG-AB': { x: 189.01, y: 354.9, pin: 'AB' },
  'NG-AD': { x: 364.97, y: 200.02, pin: 'AD' },
  'NG-AK': { x: 202.44, y: 376.85, pin: 'AK' },
  'NG-AN': { x: 170.64, y: 324.96, pin: 'AN' },
  'NG-BA': { x: 287.24, y: 161.3, pin: 'BA' },
  'NG-BY': { x: 142.37, y: 380.84, pin: 'BY' },
  'NG-BE': { x: 234.24, y: 281.05, pin: 'BE' },
  'NG-BO': { x: 386.17, y: 101.43, pin: 'BO' },
  'NG-CR': { x: 230.71, y: 336.94, pin: 'CR' },
  'NG-DE': { x: 131.77, y: 352.9, pin: 'DE' },
  'NG-EB': { x: 209.51, y: 320.97, pin: 'EB' },
  'NG-ED': { x: 135.31, y: 308.99, pin: 'ED' },
  'NG-EK': { x: 110.57, y: 267.08, pin: 'EK' },
  'NG-EN': { x: 188.31, y: 312.99, pin: 'EN' },
  'NG-FC': { x: 184.77, y: 211.2, pin: 'FC' },
  'NG-GO': { x: 319.04, y: 161.3, pin: 'GO' },
  'NG-IM': { x: 172.41, y: 350.91, pin: 'IM' },
  'NG-JI': { x: 253.67, y: 93.44, pin: 'JI' },
  'NG-KD': { x: 186.54, y: 153.32, pin: 'KD' },
  'NG-KN': { x: 223.64, y: 97.43, pin: 'KN' },
  'NG-KT': { x: 191.84, y: 73.48, pin: 'KT' },
  'NG-KE': { x: 71.71, y: 105.42, pin: 'KE' },
  'NG-KO': { x: 160.04, y: 261.09, pin: 'KO' },
  'NG-KW': { x: 84.07, y: 233.15, pin: 'KW' },
  'NG-LA': { x: 43.44, y: 310.99, pin: 'LA' },
  'NG-NA': { x: 216.57, y: 233.15, pin: 'NA' },
  'NG-NI': { x: 122.94, y: 189.24, pin: 'NI' },
  'NG-OG': { x: 43.44, y: 293.03, pin: 'OG' },
  'NG-ON': { x: 105.27, y: 289.04, pin: 'ON' },
  'NG-OS': { x: 84.07, y: 271.07, pin: 'OS' },
  'NG-OY': { x: 61.11, y: 253.11, pin: 'OY' },
  'NG-PL': { x: 248.37, y: 205.21, pin: 'PL' },
  'NG-RI': { x: 167.11, y: 378.85, pin: 'RI' },
  'NG-SO': { x: 108.81, y: 51.53, pin: 'SO' },
  'NG-TA': { x: 308.44, y: 253.11, pin: 'TA' },
  'NG-YO': { x: 336.71, y: 85.46, pin: 'YO' },
  'NG-ZA': { x: 142.37, y: 89.45, pin: 'ZA' },
};

export function nigeriaAnchorForCode(
  code: string,
): { x: number; y: number; pin: string } | null {
  const normalized = code.trim().toUpperCase();
  if (NIGERIA_STATE_ANCHORS[normalized]) {
    return NIGERIA_STATE_ANCHORS[normalized];
  }
  const state = normalized.match(/^(NG-[A-Z]{2})(?:-|$)/)?.[1];
  return state ? NIGERIA_STATE_ANCHORS[state] ?? null : null;
}

/**
 * Soft hexagonal state cells for federal choropleth (same interaction model as Zamfara LGAs).
 * Clipped to the Nigeria outline in pw-count-map.
 */
export const NIGERIA_STATE_REGIONS: ReadonlyArray<{
  code: string;
  name: string;
  focus: boolean;
  path: string;
}> = [
  { code: 'NG-AB', name: 'Abia', focus: true, path: 'M189.01 338.9 L202.87 346.9 L202.87 362.9 L189.01 370.9 L175.15 362.9 L175.15 346.9 Z' },
  { code: 'NG-AD', name: 'Adamawa', focus: true, path: 'M364.97 182.02 L380.56 191.02 L380.56 209.02 L364.97 218.02 L349.38 209.02 L349.38 191.02 Z' },
  { code: 'NG-AK', name: 'Akwa Ibom', focus: true, path: 'M202.44 360.85 L216.3 368.85 L216.3 384.85 L202.44 392.85 L188.58 384.85 L188.58 368.85 Z' },
  { code: 'NG-AN', name: 'Anambra', focus: true, path: 'M170.64 308.96 L184.5 316.96 L184.5 332.96 L170.64 340.96 L156.78 332.96 L156.78 316.96 Z' },
  { code: 'NG-BA', name: 'Bauchi', focus: true, path: 'M287.24 143.3 L302.83 152.3 L302.83 170.3 L287.24 179.3 L271.65 170.3 L271.65 152.3 Z' },
  { code: 'NG-BY', name: 'Bayelsa', focus: true, path: 'M142.37 364.84 L156.23 372.84 L156.23 388.84 L142.37 396.84 L128.51 388.84 L128.51 372.84 Z' },
  { code: 'NG-BE', name: 'Benue', focus: true, path: 'M234.24 265.05 L248.1 273.05 L248.1 289.05 L234.24 297.05 L220.38 289.05 L220.38 273.05 Z' },
  { code: 'NG-BO', name: 'Borno', focus: true, path: 'M386.17 84.43 L400.89 92.93 L400.89 109.93 L386.17 118.43 L371.45 109.93 L371.45 92.93 Z' },
  { code: 'NG-CR', name: 'Cross River', focus: true, path: 'M230.71 320.94 L244.57 328.94 L244.57 344.94 L230.71 352.94 L216.85 344.94 L216.85 328.94 Z' },
  { code: 'NG-DE', name: 'Delta', focus: true, path: 'M131.77 336.9 L145.63 344.9 L145.63 360.9 L131.77 368.9 L117.91 360.9 L117.91 344.9 Z' },
  { code: 'NG-EB', name: 'Ebonyi', focus: true, path: 'M209.51 304.97 L223.37 312.97 L223.37 328.97 L209.51 336.97 L195.65 328.97 L195.65 312.97 Z' },
  { code: 'NG-ED', name: 'Edo', focus: true, path: 'M135.31 292.99 L149.17 300.99 L149.17 316.99 L135.31 324.99 L121.45 316.99 L121.45 300.99 Z' },
  { code: 'NG-EK', name: 'Ekiti', focus: true, path: 'M110.57 249.08 L126.16 258.08 L126.16 276.08 L110.57 285.08 L94.98 276.08 L94.98 258.08 Z' },
  { code: 'NG-EN', name: 'Enugu', focus: true, path: 'M188.31 296.99 L202.17 304.99 L202.17 320.99 L188.31 328.99 L174.45 320.99 L174.45 304.99 Z' },
  { code: 'NG-FC', name: 'FCT', focus: true, path: 'M184.77 193.2 L200.36 202.2 L200.36 220.2 L184.77 229.2 L169.18 220.2 L169.18 202.2 Z' },
  { code: 'NG-GO', name: 'Gombe', focus: true, path: 'M319.04 143.3 L334.63 152.3 L334.63 170.3 L319.04 179.3 L303.45 170.3 L303.45 152.3 Z' },
  { code: 'NG-IM', name: 'Imo', focus: true, path: 'M172.41 334.91 L186.27 342.91 L186.27 358.91 L172.41 366.91 L158.55 358.91 L158.55 342.91 Z' },
  { code: 'NG-JI', name: 'Jigawa', focus: true, path: 'M253.67 76.44 L268.39 84.94 L268.39 101.94 L253.67 110.44 L238.95 101.94 L238.95 84.94 Z' },
  { code: 'NG-KD', name: 'Kaduna', focus: true, path: 'M186.54 136.32 L201.26 144.82 L201.26 161.82 L186.54 170.32 L171.82 161.82 L171.82 144.82 Z' },
  { code: 'NG-KN', name: 'Kano', focus: true, path: 'M223.64 80.43 L238.36 88.93 L238.36 105.93 L223.64 114.43 L208.92 105.93 L208.92 88.93 Z' },
  { code: 'NG-KT', name: 'Katsina', focus: true, path: 'M191.84 56.48 L206.56 64.98 L206.56 81.98 L191.84 90.48 L177.12 81.98 L177.12 64.98 Z' },
  { code: 'NG-KE', name: 'Kebbi', focus: true, path: 'M71.71 88.42 L86.43 96.92 L86.43 113.92 L71.71 122.42 L56.99 113.92 L56.99 96.92 Z' },
  { code: 'NG-KO', name: 'Kogi', focus: true, path: 'M160.04 243.09 L175.63 252.09 L175.63 270.09 L160.04 279.09 L144.45 270.09 L144.45 252.09 Z' },
  { code: 'NG-KW', name: 'Kwara', focus: true, path: 'M84.07 215.15 L99.66 224.15 L99.66 242.15 L84.07 251.15 L68.48 242.15 L68.48 224.15 Z' },
  { code: 'NG-LA', name: 'Lagos', focus: true, path: 'M43.44 294.99 L57.3 302.99 L57.3 318.99 L43.44 326.99 L29.58 318.99 L29.58 302.99 Z' },
  { code: 'NG-NA', name: 'Nasarawa', focus: true, path: 'M216.57 215.15 L232.16 224.15 L232.16 242.15 L216.57 251.15 L200.98 242.15 L200.98 224.15 Z' },
  { code: 'NG-NI', name: 'Niger', focus: true, path: 'M122.94 171.24 L138.53 180.24 L138.53 198.24 L122.94 207.24 L107.35 198.24 L107.35 180.24 Z' },
  { code: 'NG-OG', name: 'Ogun', focus: true, path: 'M43.44 277.03 L57.3 285.03 L57.3 301.03 L43.44 309.03 L29.58 301.03 L29.58 285.03 Z' },
  { code: 'NG-ON', name: 'Ondo', focus: true, path: 'M105.27 273.04 L119.13 281.04 L119.13 297.04 L105.27 305.04 L91.41 297.04 L91.41 281.04 Z' },
  { code: 'NG-OS', name: 'Osun', focus: true, path: 'M84.07 253.07 L99.66 262.07 L99.66 280.07 L84.07 289.07 L68.48 280.07 L68.48 262.07 Z' },
  { code: 'NG-OY', name: 'Oyo', focus: true, path: 'M61.11 235.11 L76.7 244.11 L76.7 262.11 L61.11 271.11 L45.52 262.11 L45.52 244.11 Z' },
  { code: 'NG-PL', name: 'Plateau', focus: true, path: 'M248.37 187.21 L263.96 196.21 L263.96 214.21 L248.37 223.21 L232.78 214.21 L232.78 196.21 Z' },
  { code: 'NG-RI', name: 'Rivers', focus: true, path: 'M167.11 362.85 L180.97 370.85 L180.97 386.85 L167.11 394.85 L153.25 386.85 L153.25 370.85 Z' },
  { code: 'NG-SO', name: 'Sokoto', focus: true, path: 'M108.81 34.53 L123.53 43.03 L123.53 60.03 L108.81 68.53 L94.09 60.03 L94.09 43.03 Z' },
  { code: 'NG-TA', name: 'Taraba', focus: true, path: 'M308.44 235.11 L324.03 244.11 L324.03 262.11 L308.44 271.11 L292.85 262.11 L292.85 244.11 Z' },
  { code: 'NG-YO', name: 'Yobe', focus: true, path: 'M336.71 68.46 L351.43 76.96 L351.43 93.96 L336.71 102.46 L321.99 93.96 L321.99 76.96 Z' },
  { code: 'NG-ZA', name: 'Zamfara', focus: true, path: 'M142.37 72.45 L157.09 80.95 L157.09 97.95 L142.37 106.45 L127.65 97.95 L127.65 80.95 Z' },
];

/** Generic state silhouette used when detailed ADM1 geometry is not loaded. */
export const GENERIC_STATE_OUTLINE_PATH =
  'M78 96 C128 54 198 44 262 62 C328 82 368 128 378 178 C388 232 360 286 310 318 C254 356 178 364 118 338 C68 316 42 258 48 198 C54 148 46 118 78 96 Z';

/** Match Zamfara viewBox so state maps keep the previous map chrome proportions. */
export const GENERIC_STATE_VIEW = { width: 460, height: 420, pad: 16 } as const;

/** Build soft hexagonal cells for LGA pins inside a generic state map. */
export function stateRegionPath(cx: number, cy: number, radius = 28): string {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = ((-90 + i * 60) * Math.PI) / 180;
    pts.push([
      Math.round((cx + radius * Math.cos(angle)) * 100) / 100,
      Math.round((cy + radius * Math.sin(angle)) * 100) / 100,
    ]);
  }
  return `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')} Z`;
}
