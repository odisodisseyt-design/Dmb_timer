import {
  SealVariant,
  ShiftDate,
  ShiftRank,
  ShiftRules,
  ShiftStats,
  TravelerCase,
  VehicleKind,
  ViolationType,
} from './types';

export const SHIFT_DURATION_SECONDS = 180;

const ENTRY_CODES = ['ГР-07', 'СВ-14', 'КМ-09', 'ТР-21', 'БР-05', 'СК-12'];

const SHIFT_DATES: ShiftDate[] = [
  { day: 27, month: 12, year: 1984 },
  { day: 14, month: 11, year: 1985 },
  { day: 8, month: 2, year: 1986 },
  { day: 19, month: 10, year: 1984 },
  { day: 23, month: 1, year: 1985 },
];

const VEHICLE_KINDS: { kind: VehicleKind; label: string }[] = [
  { kind: 'kamaz', label: 'Военный КамАЗ' },
  { kind: 'btr', label: 'Бронетранспортёр' },
  { kind: 'armored_car', label: 'Броневик' },
  { kind: 'uaz', label: 'Армейский УАЗ' },
  { kind: 'fuel_tanker', label: 'Бензовоз' },
  { kind: 'command_van', label: 'Штабной фургон' },
  { kind: 'truck', label: 'Грузовик' },
  { kind: 'jeep', label: 'Внедорожник' },
  { kind: 'van', label: 'Фургон' },
  { kind: 'sedan', label: 'Седан' },
];

// Matches the 16 portraits in assets/sprites/portraits_4x4.png (4 cols x 4 rows):
// Row 0: 0=bearded man ushanka, 1=woman beanie, 2=older man glasses, 3=young man
// Row 1: 4=woman headscarf, 5=mustachioed trucker, 6=pale man trenchcoat, 7=older woman glasses
// Row 2: 8=bearded man fur collar & scar, 9=woman bob & glasses, 10=mechanic with goggles, 11=woman red beret & braid
// Row 3: 12=gaunt man aviator cap, 13=mustachioed man knit cap, 14=silver-haired woman parka, 15=blonde man nose band-aid
const PORTRAIT_NAMES: string[][] = [
  ['В. И. КОРНЕЕВ', 'И. П. ЗАХАРОВ', 'М. А. БЫКОВ'],
  ['Н. П. ВОЛКОВА', 'Е. С. МОРОЗОВА', 'Т. В. ОРЛОВА'],
  ['А. С. ГРОМОВ', 'Б. Н. КУЗНЕЦОВ', 'Г. Л. СОРОКИН'],
  ['Д. О. КРЫЛОВ', 'К. Р. СЕМЁНОВ', 'А. В. ТИТОВ'],
  ['Е. М. СОКОЛОВА', 'О. Д. ПАВЛОВА', 'В. К. ИЛЬИНА'],
  ['П. Т. ЖУКОВ', 'Н. Ф. МЕДВЕДЕВ', 'С. Е. ТАРАСОВ'],
  ['С. В. МОРОЗОВ', 'Л. И. ФРОЛОВ', 'Р. Г. ВЛАСОВ'],
  ['О. Л. БЕЛОВА', 'Г. А. СТЕПАНОВА', 'З. М. КОЗЛОВА'],
  ['Ф. Н. ЕГОРОВ', 'Е. Г. ДАВЫДОВ', 'В. С. МАКАРОВ'],
  ['И. А. НИКИТИНА', 'Л. В. ГОЛУБЕВА', 'М. И. КОВАЛЁВА'],
  ['Ю. П. САВЕЛЬЕВ', 'О. Н. БОРИСОВ', 'А. М. КАРПОВ'],
  ['А. К. НОВИКОВА', 'Д. С. ФЕДОРОВА', 'К. А. ВИНОГРАДОВА'],
  ['Г. В. ПОЛЯКОВ', 'В. Д. КОМАРОВ', 'Н. Е. ЛЕБЕДЕВ'],
  ['С. П. АНТОНОВ', 'Т. М. ОСИПОВ', 'Р. В. МЕЛЬНИКОВ'],
  ['Т. Г. РОМАНОВА', 'Н. И. АЛЕКСЕЕВА', 'В. Ф. КИСЕЛЁВА'],
  ['М. Д. КУЛИКОВ', 'А. Ю. БАРАНОВ', 'И. В. ДМИТРИЕВ'],
];

const PLATE_LETTERS = ['А', 'В', 'Е', 'К', 'М', 'Н', 'О', 'Р', 'С', 'Т', 'У', 'Х'];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatShiftDate(d: ShiftDate): string {
  return `${pad2(d.day)}.${pad2(d.month)}.${d.year}`;
}

function addDays(d: ShiftDate, deltaDays: number): ShiftDate {
  const dt = new Date(Date.UTC(d.year, d.month - 1, d.day));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return {
    day: dt.getUTCDate(),
    month: dt.getUTCMonth() + 1,
    year: dt.getUTCFullYear(),
  };
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateShiftRules(): ShiftRules {
  const date = pick(SHIFT_DATES);
  const entryCode = pick(ENTRY_CODES);
  return {
    date,
    dateStr: formatShiftDate(date),
    entryCode,
    postName: 'КПП-07 «ГРАНИТ»',
  };
}

function generatePlate(): string {
  const l1 = pick(PLATE_LETTERS);
  const digits = `${randInt(1, 9)}${randInt(0, 9)}${randInt(0, 9)}`;
  const l2 = pick(PLATE_LETTERS);
  const l3 = pick(PLATE_LETTERS);
  return `${l1} ${digits} ${l2}${l3}`;
}

function mutatePlate(plate: string): string {
  const parts = plate.split(' ');
  const digits = parts[1];
  const letters = parts[2];
  const mode = randInt(0, 2);
  if (mode === 0) {
    // Swap two digits or change last digit
    const d0 = digits[0];
    const d1 = digits[1];
    const d2 = digits[2];
    const alt = d1 !== d2 ? `${d0}${d2}${d1}` : `${d0}${d1}${(Number(d2) + 3) % 10}`;
    return `${parts[0]} ${alt} ${letters}`;
  }
  if (mode === 1) {
    const other = PLATE_LETTERS.filter((l) => l !== letters[1]);
    return `${parts[0]} ${digits} ${letters[0]}${pick(other)}`;
  }
  const otherFirst = PLATE_LETTERS.filter((l) => l !== parts[0]);
  return `${pick(otherFirst)} ${digits} ${letters}`;
}

function mutateEntryCode(validCode: string): string {
  const [prefix, numStr] = validCode.split('-');
  const num = parseInt(numStr, 10);
  const mode = randInt(0, 1);
  if (mode === 0) {
    const offsets = [-3, -2, -1, 1, 2, 3];
    const newNum = Math.max(1, Math.min(99, num + pick(offsets)));
    return `${prefix}-${pad2(newNum)}`;
  }
  const otherCodes = ENTRY_CODES.filter((c) => c !== validCode);
  return pick(otherCodes);
}

export function generateTravelerCase(
  caseIndex: number,
  rules: ShiftRules,
  excludePortraitIndex = -1,
  excludeVehicleKind: VehicleKind | null = null
): TravelerCase {
  const vehiclePool = excludeVehicleKind
    ? VEHICLE_KINDS.filter((v) => v.kind !== excludeVehicleKind)
    : VEHICLE_KINDS;
  const veh = pick(vehiclePool);
  const allIndices = PORTRAIT_NAMES.map((_, i) => i);
  const candidateIndices =
    excludePortraitIndex >= 0
      ? allIndices.filter((i) => i !== excludePortraitIndex)
      : allIndices;
  const actualPortraitIndex = pick(candidateIndices);
  const driverName = pick(PORTRAIT_NAMES[actualPortraitIndex]);
  const actualPlate = generatePlate();
  const serialNumber = `№ ${randInt(10, 99)}-${randInt(1000, 9999)}`;

  // ~48% valid, ~52% violation
  const isViolation = Math.random() < 0.52;
  let violation: ViolationType = 'none';
  let violationReasonRu = '';

  let docPlate = actualPlate;
  let docPortraitIndex = actualPortraitIndex;
  let entryCode = rules.entryCode;
  let expiryDate = addDays(rules.date, randInt(12, 180));
  let sealVariant: SealVariant = 'valid';

  if (isViolation) {
    const pool: ViolationType[] = [
      'expired',
      'forged_seal',
      'wrong_code',
      'plate_mismatch',
      'photo_mismatch',
    ];
    violation = pick(pool);

    // Subtlety ramps up slightly after the first 2 cars
    const harder = caseIndex >= 3;

    switch (violation) {
      case 'expired': {
        const daysAgo = harder ? randInt(2, 18) : randInt(25, 160);
        expiryDate = addDays(rules.date, -daysAgo);
        violationReasonRu = `Просрочен (до ${formatShiftDate(expiryDate)})`;
        break;
      }
      case 'forged_seal': {
        const fakeSeals: SealVariant[] = ['wrong_post', 'cracked_triangle', 'fake_transit'];
        sealVariant = pick(fakeSeals);
        violationReasonRu = 'Поддельная печать';
        break;
      }
      case 'wrong_code': {
        entryCode = mutateEntryCode(rules.entryCode);
        violationReasonRu = `Неверный код (${entryCode})`;
        break;
      }
      case 'plate_mismatch': {
        docPlate = mutatePlate(actualPlate);
        violationReasonRu = `Номер не совпал (${docPlate})`;
        break;
      }
      case 'photo_mismatch': {
        const others = allIndices.filter((i) => i !== actualPortraitIndex);
        docPortraitIndex = pick(others);
        violationReasonRu = 'Чужое фото в правах';
        break;
      }
    }
  }

  return {
    id: caseIndex,
    serialNumber,
    vehicleKind: veh.kind,
    vehicleLabel: veh.label,
    actualPlate,
    docPlate,
    actualPortraitIndex,
    docPortraitIndex,
    driverName,
    entryCode,
    expiryDateStr: formatShiftDate(expiryDate),
    sealVariant,
    violation,
    violationReasonRu,
  };
}

export function evaluateShiftRank(stats: ShiftStats): { rank: ShiftRank; cssClass: string } {
  if (stats.processed === 0) {
    return { rank: 'УВОЛЕН', cssClass: 'rank-fired' };
  }
  const accuracy = stats.correct / stats.processed;
  if (stats.correct >= 16 && accuracy >= 0.9 && stats.mistakes <= 2) {
    return { rank: 'ОТЛИЧНО', cssClass: 'rank-excellent' };
  }
  if (stats.correct >= 9 && accuracy >= 0.72) {
    return { rank: 'ЗАЧЁТ', cssClass: 'rank-pass' };
  }
  if (stats.correct >= 4 && accuracy >= 0.5) {
    return { rank: 'ВЫГОВОР', cssClass: 'rank-reprimand' };
  }
  return { rank: 'УВОЛЕН', cssClass: 'rank-fired' };
}

/**
 * Draws a crisp bureaucratic ink seal onto a 2D canvas.
 * Valid seal: dark navy/teal double ring, 8-tooth gear + 5-point star, "КПП-07 • ГРАНИТ".
 * Forged seals: subtly wrong emblem, ring, ink tint, or post number ("КПП-04" / "ТРАНЗИТ" / cracked triangle).
 */
export function drawSealCanvas(canvas: HTMLCanvasElement, variant: SealVariant): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.43;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(cx, cy);

  const isValid = variant === 'valid';
  const inkColor =
    variant === 'valid'
      ? '#1a3c5c'
      : variant === 'wrong_post'
      ? '#214059'
      : variant === 'cracked_triangle'
      ? '#4a2b3d'
      : '#2e4a37';

  ctx.strokeStyle = inkColor;
  ctx.fillStyle = inkColor;
  ctx.lineWidth = Math.max(1.8, w * 0.032);

  // Outer circle
  ctx.beginPath();
  if (variant === 'cracked_triangle') {
    ctx.setLineDash([6, 3]);
  }
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Inner circle
  ctx.lineWidth = Math.max(1.1, w * 0.018);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();

  // Center emblem
  if (isValid || variant === 'wrong_post') {
    // 5-pointed star inside inner ring
    drawStar(ctx, 0, 0, 5, r * 0.31, r * 0.13);
    ctx.fill();
  } else if (variant === 'cracked_triangle') {
    // Wrong emblem: inverted triangle
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, -r * 0.18);
    ctx.lineTo(r * 0.3, -r * 0.18);
    ctx.lineTo(0, r * 0.32);
    ctx.closePath();
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    // Fake transit: diamond cross
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.32);
    ctx.lineTo(r * 0.3, 0);
    ctx.lineTo(0, r * 0.32);
    ctx.lineTo(-r * 0.3, 0);
    ctx.closePath();
    ctx.stroke();
  }

  // Top & bottom micro-text (clearly crisp under the magnifying glass!)
  ctx.font = `700 ${Math.max(6, Math.round(w * 0.105))}px "PixelCyr", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const topLabel =
    variant === 'valid'
      ? 'КПП-07'
      : variant === 'wrong_post'
      ? 'КПП-04'
      : variant === 'cracked_triangle'
      ? 'ЗОН-99'
      : 'ТР-01';

  const botLabel =
    variant === 'valid'
      ? 'ГРАНИТ'
      : variant === 'wrong_post'
      ? 'ГРАНИТ'
      : variant === 'cracked_triangle'
      ? 'ЧАСТН'
      : 'ТРАНЗ';

  ctx.fillText(topLabel, 0, -r * 0.78);
  ctx.fillText(botLabel, 0, r * 0.79);

  // Subtle ink distress speckles
  ctx.fillStyle = 'rgba(220, 211, 188, 0.32)';
  for (let i = 0; i < 10; i++) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const dist = ((i * 19) % 100) / 100 * r;
    ctx.fillRect(Math.cos(ang) * dist, Math.sin(ang) * dist, 1.5, 1.5);
  }

  ctx.restore();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number
): void {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.lineTo(cx, cy - outerR);
  ctx.closePath();
}
