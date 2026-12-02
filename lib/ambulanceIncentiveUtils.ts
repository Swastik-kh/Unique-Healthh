import { AmbulanceRecord } from '../types';

export interface DriverIncentiveResult {
  matchedTrips: AmbulanceRecord[];
  tripCount: number;
  totalFare: number;
  incentiveAmount: number;
}

const normalizeFy = (fy?: string | null): string => {
  if (!fy || fy === 'all') return '';
  const ascii = String(fy).replace(/[०-९]/g, d => "०१२३४५६७८९".indexOf(d).toString()).trim();
  const clean = ascii.replace(/[^0-9]/g, '');
  if (clean.length === 7) return `${clean.slice(0, 4)}/${clean.slice(4)}`;
  if (clean.length === 6) return `${clean.slice(0, 4)}/0${clean.slice(4)}`;
  if (clean.length === 8) return `${clean.slice(0, 4)}/0${clean.slice(6, 8)}`;
  const parts = ascii.split(/[-/]/);
  if (parts.length === 2) {
    let y1 = parts[0];
    let y2 = parts[1];
    if (y1.length === 2) y1 = '20' + y1;
    if (y2.length === 2) y2 = '0' + y2;
    if (y2.length === 4) y2 = '0' + y2.slice(-2);
    return `${y1}/${y2}`;
  }
  return ascii;
};

const getFyFromBsDate = (dateBs?: string): string => {
  if (!dateBs) return '';
  const ascii = String(dateBs).replace(/[०-९]/g, d => "०१२३४५६७८९".indexOf(d).toString()).trim();
  const parts = ascii.split(/[-/.]/);
  if (parts.length >= 2) {
    let y = parseInt(parts[0], 10);
    let m = parseInt(parts[1], 10);
    if (y < 1000 && parts.length >= 3 && parseInt(parts[2], 10) > 1000) {
      y = parseInt(parts[2], 10);
      m = parseInt(parts[1], 10);
    }
    if (!isNaN(y) && !isNaN(m)) {
      if (m >= 4) {
        const next = (y + 1) % 100;
        return `${y}/${next < 10 ? '00' : '0'}${next}`;
      } else {
        const prev = y - 1;
        const shortY = y % 100;
        return `${prev}/${shortY < 10 ? '00' : '0'}${shortY}`;
      }
    }
  }
  return '';
};

/**
 * EXACTLY ONE single source of truth for ambulance driver incentive calculation across:
 * 1) LabBillingReport.tsx
 * 2) AmbulanceProtsahanBharpaiModal.tsx
 * 3) TalabiBharpai.tsx
 */
export function getDriverMonthlyIncentive(
  ambulanceRecords: AmbulanceRecord[],
  driverName: string,
  fiscalYear: string,
  monthCode: string, // '01'..'12'
  incentivePercent: number
): DriverIncentiveResult {
  const normName = (driverName || '').trim().toLowerCase();
  const targetFyNorm = normalizeFy(fiscalYear);
  const targetMonth = parseInt(monthCode, 10);

  const matchedTrips = (ambulanceRecords || []).filter(r => {
    if (!r) return false;
    if (targetFyNorm && targetFyNorm !== 'all') {
      const recFyNorm = normalizeFy(r.fiscalYear);
      const dateFyNorm = normalizeFy(getFyFromBsDate(r.dateBs));
      const matchesFy = (recFyNorm && recFyNorm === targetFyNorm) || (dateFyNorm && dateFyNorm === targetFyNorm);
      if (!matchesFy) return false;
    }
    if ((r.driverName || '').trim().toLowerCase() !== normName) return false; // EXACT match, कहिल्यै .includes() होइन

    const dateStr = r.dateBs || '';
    const ascii = String(dateStr).replace(/[०-९]/g, d => "०१२३४५६७८९".indexOf(d).toString()).trim();
    const parts = ascii.split(/[-/.]/); // dash, slash, dot
    if (parts.length < 2) return false;
    let recordMonth = parseInt(parts[1], 10);
    if (parts.length >= 3 && parseInt(parts[0], 10) < 1000 && parseInt(parts[2], 10) > 1000) {
      recordMonth = parseInt(parts[1], 10);
    }
    return recordMonth === targetMonth;
  });

  const totalFare = matchedTrips.reduce((sum, t) => sum + (Number(t.receivedAmount) || 0), 0);
  const percent = incentivePercent > 0 ? incentivePercent : 15;
  const incentiveAmount = Math.round(totalFare * (percent / 100));

  return { matchedTrips, tripCount: matchedTrips.length, totalFare, incentiveAmount };
}

/**
 * Strict Role Gating: चालक-मात्र
 */
export function isAmbulanceDriver(designation?: string, employeeName?: string): boolean {
  const d = (designation || '').toLowerCase();
  const n = (employeeName || '').toLowerCase();
  return (
    d.includes('चालक') ||
    d.includes('driver') ||
    d.includes('एम्बुलेन्स') ||
    n.includes('चालक') ||
    n.includes('driver')
  );
}
