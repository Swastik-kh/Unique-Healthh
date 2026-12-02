export const NEPALI_MONTHS = [
  'साउन', 'भदौ', 'असोज', 'कात्तिक', 'मंसिर', 'पुस', 'माघ', 'फागुन', 'चैत', 'वैशाख', 'जेठ', 'असार'
] as const;

export const BS_CALENDAR_MONTH_NAMES = [
  'वैशाख', 'जेठ', 'असार', 'साउन', 'भदौ', 'असोज', 'कात्तिक', 'मंसिर', 'पुस', 'माघ', 'फागुन', 'चैत'
] as const;

export const VACCINE_ITEMS = [
  { id: 'bcg', label: 'BCG (बि.सि.जि.)', name: 'BCG' },
  { id: 'dpt', label: 'DPT (डी.पी.टी. - १, २, ३)', name: 'DPT' },
  { id: 'opv', label: 'OPV (ओ.पी.भी. - १, २, ३)', name: 'OPV' },
  { id: 'rota', label: 'Rota (रोटा - १, २)', name: 'Rota' },
  { id: 'pcv', label: 'PCV (पी.सी.भी. - १, २, ३)', name: 'PCV' },
  { id: 'fipv', label: 'FIPV (एफ.आई.पी.भी. - १, २)', name: 'FIPV' },
  { id: 'mr', label: 'MR (एम.आर. - १, २)', name: 'MR' },
  { id: 'je', label: 'JE (जे.ई.)', name: 'JE' },
  { id: 'typhoid', label: 'Typhoid (टाईफाईड)', name: 'Typhoid' },
  { id: 'hpv', label: 'HPV (एच.पी.भी.)', name: 'HPV' },
  { id: 'td', label: 'TD (टी.डी. - गर्भवती महिला)', name: 'TD' }
] as const;

export const SUPPLY_ITEMS = [
  { id: 's_05', name: 's_0_05_ml_AD_syringe', label: '0.05 ml AD Syringe' },
  { id: 's_1', name: 's_0_1_ml_AD_syringe', label: '0.1 ml AD Syringe' },
  { id: 's_5_ml', name: 's_0_5_ml_AD_syringe', label: '0.5 ml AD Syringe' },
  { id: 's_2_rec', name: 's_2_ml_reconstituent_syringe', label: '2 ml Reconstituent Syringe' },
  { id: 's_5_rec', name: 's_5_ml_reconstituent_syringe', label: '5 ml Reconstituent Syringe' },
  { id: 'fid_card', name: 'fid_card', label: 'FID Card (खोप कार्ड)' },
  { id: 'safety_box', name: 'safety_box', label: 'Safety Box (सुरक्षित बाकस)' }
] as const;

export interface SessionVaccineLedgerRecord {
  usageId: string;
  sessionDateBs: string;
  sessionCenterName: string;
  sessionTitle: string;
  vaccineCode: string;
  vaccineName: string;
  batchNumber?: string;
  vvmStage?: number;
  unitType?: 'DOSE' | 'VIAL' | string;
  receivedQty?: number;
  usedQty?: number;
  wastageQty?: number;
  returnedQty?: number;
  openedVialsCount?: number;
  dosesPerVial?: number;
  vaccinatorName?: string;
  remarks?: string;
  fiscalYear?: string;
  recordedAtMillis?: number;
  lastModifiedMillis?: number;
  enteredBy?: string;
  enteredByName?: string;
  updatedAt?: string;
}

export interface VialOpeningRecordItem {
  recordId: string;
  vaccineCode: string;
  vaccineName: string;
  batchNumber?: string;
  vvmStage?: number;
  vialsOpened?: number;
  dosesPerVial?: number;
  openedDateBs?: string;
  openedTime?: string;
  openedAtMillis?: number;
  sessionCenterName?: string;
  mdvpPolicyNote?: string;
  status?: 'OPEN' | 'USED_UP' | 'DISCARDED' | string;
  closedTime?: string;
  remarks?: string;
  vaccinatorName?: string;
  fiscalYear?: string;
  lastModifiedMillis?: number;
}

const NEPALI_DIGIT_MAP: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export const toAsciiDigits = (input?: string | number | null): string => {
  if (input === undefined || input === null) return '';
  return String(input).replace(/[०-९]/g, (ch) => NEPALI_DIGIT_MAP[ch] ?? ch);
};

export const normalizeFiscalYear = (fy?: string | null): string => {
  if (!fy) return '';
  return toAsciiDigits(fy)
    .trim()
    .replace(/\s+/g, '')
    .replace(/[/\\]/g, '-');
};

export const areFiscalYearsEqual = (a?: string | null, b?: string | null): boolean => {
  const na = normalizeFiscalYear(a);
  const nb = normalizeFiscalYear(b);
  return Boolean(na && nb && na === nb);
};

export const getPreviousFiscalYearKey = (fy?: string | null): string | null => {
  const norm = normalizeFiscalYear(fy);
  const match = norm.match(/^(\d{4})-(\d{2,4})$/);
  if (!match) return null;
  const startYear = parseInt(match[1], 10);
  const endPartNum = parseInt(match[2], 10);
  if (Number.isNaN(startYear) || Number.isNaN(endPartNum) || startYear <= 2000 || endPartNum <= 0) {
    return null;
  }
  const prevStart = startYear - 1;
  const prevEnd = String(endPartNum - 1).padStart(match[2].length, '0');
  return `${prevStart}-${prevEnd}`;
};

export const normalizeBsDate = (dateBs?: string | null): string => {
  if (!dateBs) return '';
  const ascii = toAsciiDigits(dateBs).trim();
  const parts = ascii.split(/[-/.]/);
  if (parts.length !== 3) return ascii;
  const [y, m, d] = parts.map((p) => parseInt(p, 10));
  if ([y, m, d].some((n) => Number.isNaN(n))) return ascii;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

export const getMonthFromBsDate = (dateBs?: string | null): string | null => {
  if (!dateBs) return null;
  const ascii = toAsciiDigits(dateBs).trim();
  const parts = ascii.split(/[-/.]/);
  if (parts.length < 2) return null;
  const monthNum = parseInt(parts[1], 10);
  if (Number.isNaN(monthNum) || monthNum < 1 || monthNum > 12) return null;
  return BS_CALENDAR_MONTH_NAMES[monthNum - 1] || null;
};

export const mapVaccineCodeToMonthlyKey = (
  vaccineCode?: string | null,
  fallbackName?: string | null
): string => {
  const raw = (vaccineCode || fallbackName || '').trim().toUpperCase();
  if (!raw) return 'Other';

  if (raw === 'BCG' || raw.startsWith('BCG_') || raw.startsWith('BCG-') || raw.startsWith('BCG ')) {
    return 'BCG';
  }
  if (
    raw.startsWith('DPT_HEPB_HIB') ||
    raw.startsWith('DPT-HEPB-HIB') ||
    raw === 'DPT' ||
    raw.startsWith('DPT_') ||
    raw.startsWith('DPT-') ||
    raw.startsWith('DPT ') ||
    raw.includes('PENTA')
  ) {
    return 'DPT';
  }
  if (raw === 'OPV' || raw.startsWith('OPV_') || raw.startsWith('OPV-') || raw.startsWith('OPV ')) {
    return 'OPV';
  }
  if (raw === 'ROTA' || raw.startsWith('ROTA_') || raw.startsWith('ROTA-') || raw.startsWith('ROTA ')) {
    return 'Rota';
  }
  if (raw === 'PCV' || raw.startsWith('PCV_') || raw.startsWith('PCV-') || raw.startsWith('PCV ')) {
    return 'PCV';
  }
  if (raw === 'FIPV' || raw.startsWith('FIPV_') || raw.startsWith('FIPV-') || raw.startsWith('FIPV ')) {
    return 'FIPV';
  }
  if (raw === 'MR' || raw.startsWith('MR_') || raw.startsWith('MR-') || raw.startsWith('MR ')) {
    return 'MR';
  }
  if (raw === 'JE' || raw.startsWith('JE_') || raw.startsWith('JE-') || raw.startsWith('JE ')) {
    return 'JE';
  }
  if (raw === 'TYPHOID' || raw.startsWith('TYPHOID_') || raw.startsWith('TYPHOID-') || raw.startsWith('TCV')) {
    return 'Typhoid';
  }
  if (raw === 'HPV' || raw.startsWith('HPV_') || raw.startsWith('HPV-') || raw.startsWith('HPV ')) {
    return 'HPV';
  }
  if (raw === 'TD' || raw.startsWith('TD')) {
    return 'TD';
  }

  return (vaccineCode || fallbackName || 'Other').trim();
};

export const toDoses = (
  qty?: number | null,
  unitType?: string | null,
  dosesPerVial?: number | null
): number => {
  const numericQty = Number(qty) || 0;
  const normalizedUnit = (unitType || 'DOSE').trim().toUpperCase();
  if (normalizedUnit === 'VIAL') {
    const dpv = Number(dosesPerVial);
    const multiplier = !Number.isNaN(dpv) && dpv > 0 ? dpv : 1;
    return numericQty * multiplier;
  }
  return numericQty;
};

export const calculateWastagePercent = (usedDoses: number, wastageDoses: number): number => {
  const used = Math.max(0, Number(usedDoses) || 0);
  const wastage = Math.max(0, Number(wastageDoses) || 0);
  const denom = used + wastage;
  if (denom <= 0) return 0;
  return (wastage / denom) * 100;
};

export const calculateBalance = (opening: number, received: number, expended: number): number => {
  return (Number(opening) || 0) + (Number(received) || 0) - (Number(expended) || 0);
};

export const formatTimestampDisplay = (millis?: number | null, isoString?: string | null): string => {
  if (millis && Number.isFinite(millis) && millis > 0) {
    try {
      return new Date(millis).toLocaleString('ne-NP', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return new Date(millis).toISOString();
    }
  }
  if (isoString) {
    try {
      const d = new Date(isoString);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleString('ne-NP', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      }
    } catch {
      // ignore
    }
    return isoString;
  }
  return '';
};

export const buildCsvWithBom = (headers: string[], rows: Array<Array<string | number | null | undefined>>): string => {
  const escapeCell = (cell: string | number | null | undefined) => {
    const s = cell === undefined || cell === null ? '' : String(cell);
    return `"${s.replace(/"/g, '""')}"`;
  };
  return (
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n')
  );
};

export const downloadCsvFile = (filename: string, csvContent: string): void => {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
