import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  Search,
  Printer,
  FileSpreadsheet,
  Phone,
  MapPin,
  Baby,
  AlertTriangle,
  Clock,
  CheckCircle2,
  TrendingDown,
  ArrowRight,
  Edit3,
  Save,
  MessageSquareText
} from 'lucide-react';
import { utils, writeFile } from 'xlsx';
import {
  ChildImmunizationRecord,
  ChildImmunizationVaccine,
  getChildDisplayName
} from '../types/healthTypes';
import { OrganizationSettings } from '../types/coreTypes';
import {
  NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE,
  calculateImmunizationDate
} from './ChildImmunizationRegistration';
import { toNepaliDigits } from '../lib/tableUtils';
// @ts-ignore
import NepaliDate from 'nepali-date-converter';

export type DropoutModalType = 'dpt1_mr2' | 'dpt1_dpt3' | 'mr1_mr2';

interface DropoutChildrenModalProps {
  isOpen: boolean;
  dropoutType: DropoutModalType | null;
  onClose: () => void;
  records: ChildImmunizationRecord[];
  currentFiscalYear: string;
  generalSettings: OrganizationSettings;
  stats: {
    dpt1Given: number;
    dpt3Given: number;
    mr1Given: number;
    mr2Given: number;
    dropoutCount: number;
    dptDropoutCount: number;
    mrDropoutCount: number;
  };
  onOpenTracking?: () => void;
  onUpdateRecord?: (record: ChildImmunizationRecord) => Promise<void> | boolean | void;
}

type DropoutItemStatus = 'overdue' | 'upcoming' | 'elsewhere';

interface DropoutChildRow {
  record: ChildImmunizationRecord;
  firstDoseName: string;
  firstDoseDateBs: string;
  secondDoseName: string;
  secondScheduledBs: string;
  normalizedScheduledBs: string;
  twoMonthCutoffBs?: string;
  status: DropoutItemStatus;
  overdueDays: number;
  elsewhereDateBs?: string;
}

const DROPOUT_REASON_PRESETS = [
  'बसाइँ सरेको / अन्यत्र गएको',
  'अन्य स्वास्थ्य संस्थामा खोप लगाएको',
  'अभिभावक सम्पर्कमा नआएको / फोन नलागेको',
  'अभिभावकको अनिच्छा / अस्वीकार',
  'बच्चा बिरामी भएको',
  'खोप उपलब्ध नभएको / सेसन छुटेको',
  'समय नपुगेको / आगामी तालिका बाँकी',
  'मृत्यु भएको'
];

const toAsciiDigits = (input?: string | null): string => {
  if (!input) return '';
  return String(input)
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)))
    .trim();
};

const normalizeBsDate = (dateBs?: string | null): string => {
  if (!dateBs) return '';
  const ascii = toAsciiDigits(dateBs).split('T')[0].trim();
  const parts = ascii.split(/[-/.]/).map(p => p.trim()).filter(Boolean);
  if (parts.length !== 3) return '';
  let y = parseInt(parts[0], 10);
  let m = parseInt(parts[1], 10);
  let d = parseInt(parts[2], 10);
  if (Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) return '';
  // Handle DD-MM-YYYY / DD/MM/YYYY format (e.g., 25-09-2083)
  if (parts[0].length <= 2 && parts[2].length === 4) {
    const swap = y;
    y = d;
    d = swap;
  }
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 32) return '';
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

const normalizeFy = (fy?: string | null): string => {
  if (!fy) return '';
  const clean = toAsciiDigits(fy).replace(/[^0-9]/g, '');
  if (clean.length === 7) return `${clean.slice(0, 4)}/${clean.slice(4)}`;
  if (clean.length === 6) return `${clean.slice(0, 4)}/0${clean.slice(4)}`;
  if (clean.length === 8) return `${clean.slice(0, 4)}/0${clean.slice(6, 8)}`;
  return toAsciiDigits(fy).trim();
};

const getFyFromDateBs = (dateBs?: string | null): string => {
  const norm = normalizeBsDate(dateBs);
  if (!norm) return '';
  const parts = norm.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (Number.isNaN(year) || Number.isNaN(month)) return '';
  if (month >= 4) {
    const nextYearShort = (year + 1) % 100;
    const nextYearStr = nextYearShort < 10 ? `0${nextYearShort}` : `${nextYearShort}`;
    return `${year}/0${nextYearStr}`;
  } else {
    const prevYear = year - 1;
    const yearShort = year % 100;
    const yearStr = yearShort < 10 ? `0${yearShort}` : `${yearShort}`;
    return `${prevYear}/0${yearStr}`;
  }
};

const isDpt1 = (v: ChildImmunizationVaccine): boolean => {
  const nameLower = (v.name || '').toLowerCase();
  return (
    nameLower.includes('dpt-hepb-hib-1') ||
    nameLower.includes('dpt-hepb-hib 1') ||
    nameLower.includes('dpt 1') ||
    nameLower.includes('penta-1') ||
    nameLower.includes('penta 1') ||
    nameLower.includes('pentavalent-1') ||
    nameLower.includes('pentavalent 1')
  );
};

const isDpt3 = (v: ChildImmunizationVaccine): boolean => {
  const nameLower = (v.name || '').toLowerCase();
  return (
    nameLower.includes('dpt-hepb-hib-3') ||
    nameLower.includes('dpt-hepb-hib 3') ||
    nameLower.includes('dpt 3') ||
    nameLower.includes('penta-3') ||
    nameLower.includes('penta 3') ||
    nameLower.includes('pentavalent-3') ||
    nameLower.includes('pentavalent 3')
  );
};

const isMr1 = (v: ChildImmunizationVaccine): boolean => {
  const nameLower = (v.name || '').toLowerCase();
  return (
    nameLower.includes('mr-1') ||
    nameLower.includes('mr 1') ||
    nameLower.includes('measles 1') ||
    nameLower.includes('mr-१') ||
    nameLower.includes('mr १')
  );
};

const isMr2 = (v: ChildImmunizationVaccine): boolean => {
  const nameLower = (v.name || '').toLowerCase();
  return (
    nameLower.includes('mr-2') ||
    nameLower.includes('mr 2') ||
    nameLower.includes('measles 2') ||
    nameLower.includes('mr-२') ||
    nameLower.includes('mr २')
  );
};

const calcDaysDiffBs = (earlierBs: string, laterBs: string): number => {
  try {
    const eNorm = normalizeBsDate(earlierBs);
    const lNorm = normalizeBsDate(laterBs);
    if (!eNorm || !lNorm) return 0;
    const d1 = new NepaliDate(eNorm).toJsDate();
    const d2 = new NepaliDate(lNorm).toJsDate();
    const utc1 = Date.UTC(d1.getFullYear(), d1.getMonth(), d1.getDate());
    const utc2 = Date.UTC(d2.getFullYear(), d2.getMonth(), d2.getDate());
    return Math.max(0, Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24)));
  } catch {
    return 0;
  }
};

const addMonthsToBsDate = (
  dateBs?: string | null,
  monthsToAdd: number = 2,
  fallbackAd?: string | null
): string => {
  let norm = normalizeBsDate(dateBs);
  if (!norm && fallbackAd) {
    try {
      const ad = new Date(fallbackAd);
      if (!Number.isNaN(ad.getTime())) {
        norm = normalizeBsDate(new NepaliDate(ad).format('YYYY-MM-DD'));
      }
    } catch {
      // ignore invalid AD date
    }
  }
  if (!norm) return '';
  const [y, m, d] = norm.split('-').map(Number);
  if (!y || !m || !d) return '';
  const totalMonths = m + monthsToAdd;
  const addedYears = Math.floor((totalMonths - 1) / 12);
  const newYear = y + addedYears;
  const newMonth = ((totalMonths - 1) % 12) + 1;

  // Keep within the target BS month even if the source day (e.g. 31/32) exceeds target month days
  for (let tryDay = d; tryDay >= 28; tryDay--) {
    try {
      const nd = new NepaliDate(newYear, newMonth - 1, tryDay);
      if (nd.getYear() === newYear && nd.getMonth() === newMonth - 1) {
        return normalizeBsDate(nd.format('YYYY-MM-DD'));
      }
    } catch {
      // retry with smaller day
    }
  }
  try {
    return normalizeBsDate(new NepaliDate(newYear, newMonth - 1, Math.min(d, 28)).format('YYYY-MM-DD'));
  } catch {
    return '';
  }
};

export const DropoutChildrenModal: React.FC<DropoutChildrenModalProps> = ({
  isOpen,
  dropoutType,
  onClose,
  records,
  currentFiscalYear,
  generalSettings,
  stats,
  onOpenTracking,
  onUpdateRecord
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'pending_all' | 'overdue' | 'upcoming' | 'elsewhere'>('pending_all');
  const [includeOtherAddress, setIncludeOtherAddress] = useState<boolean>(true);
  const [addressFilter, setAddressFilter] = useState<'all' | 'local' | 'other'>('all');
  const [centerFilter, setCenterFilter] = useState<string>('all');

  // Inline reason editing states
  const [editingChildId, setEditingChildId] = useState<string | null>(null);
  const [reasonDraft, setReasonDraft] = useState<string>('');
  const [savingChildId, setSavingChildId] = useState<string | null>(null);
  const [savedFeedbackId, setSavedFeedbackId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSearchTerm('');
      setStatusFilter('pending_all');
      setIncludeOtherAddress(true);
      setAddressFilter('all');
      setCenterFilter('all');
      setEditingChildId(null);
      setReasonDraft('');
      setSavingChildId(null);
      setSavedFeedbackId(null);
    }
  }, [isOpen, dropoutType]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingChildId) {
          setEditingChildId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, editingChildId]);

  const todayBs = useMemo(() => {
    try {
      return normalizeBsDate(new NepaliDate().format('YYYY-MM-DD'));
    } catch {
      return '';
    }
  }, [isOpen]);

  const config = useMemo(() => {
    switch (dropoutType) {
      case 'dpt1_dpt3':
        return {
          title: 'DPT1 vs DPT3 खोप छुटेका / बाँकी बालबालिका',
          subtitle: 'यस संस्थामा DPT1 लगाएका तर DPT3 (१४ हप्ता) खोप नलगाएका बालबालिका (DPT1 पाएको २ महिना पछि मात्र म्याद नाघेको मानिने)',
          firstLabel: 'DPT1',
          secondLabel: 'DPT3',
          firstGivenCount: stats.dpt1Given,
          secondGivenCount: stats.dpt3Given,
          cardDropoutCount: stats.dptDropoutCount,
          isFirst: isDpt1,
          isSecond: isDpt3,
          secondTemplateName:
            NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.find(t => t.name.includes('DPT-HepB-Hib-3'))?.name ||
            'DPT-HepB-Hib-3 (१४ हप्ता)'
        };
      case 'mr1_mr2':
        return {
          title: 'MR1 vs MR2 खोप छुटेका / बाँकी बालबालिका',
          subtitle: 'यस संस्थामा MR1 (९ महिना) लगाएका तर MR2 (१५ महिना) खोप नलगाएका बालबालिकाको विवरण',
          firstLabel: 'MR1',
          secondLabel: 'MR2',
          firstGivenCount: stats.mr1Given,
          secondGivenCount: stats.mr2Given,
          cardDropoutCount: stats.mrDropoutCount,
          isFirst: isMr1,
          isSecond: isMr2,
          secondTemplateName:
            NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.find(t => t.name.includes('MR-2'))?.name ||
            'MR-2 (१५ महिना)'
        };
      case 'dpt1_mr2':
      default:
        return {
          title: 'DPT1 vs MR2 खोप छुटेका / बाँकी बालबालिका',
          subtitle: 'यस संस्थामा DPT1 लगाएका तर MR2 (१५ महिना) खोप नलगाएका बालबालिकाको विवरण',
          firstLabel: 'DPT1',
          secondLabel: 'MR2',
          firstGivenCount: stats.dpt1Given,
          secondGivenCount: stats.mr2Given,
          cardDropoutCount: stats.dropoutCount,
          isFirst: isDpt1,
          isSecond: isMr2,
          secondTemplateName:
            NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.find(t => t.name.includes('MR-2'))?.name ||
            'MR-2 (१५ महिना)'
        };
    }
  }, [dropoutType, stats]);

  const getSavedReason = (rec: ChildImmunizationRecord): string => {
    if (dropoutType && rec.dropoutReasons && Object.prototype.hasOwnProperty.call(rec.dropoutReasons, dropoutType)) {
      return rec.dropoutReasons[dropoutType] || '';
    }
    return rec.dropoutReason || '';
  };

  const allDropoutRows = useMemo<DropoutChildRow[]>(() => {
    if (!isOpen || !dropoutType) return [];
    const targetFyNorm = normalizeFy(currentFiscalYear);

    const matchesDoseFy = (vaccine: ChildImmunizationVaccine, recordFy?: string) => {
      if (vaccine.givenDateBs) {
        const doseFy = normalizeFy(getFyFromDateBs(vaccine.givenDateBs));
        if (doseFy) return doseFy === targetFyNorm;
      }
      return normalizeFy(recordFy) === targetFyNorm;
    };

    const secondTemplateItem = NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.find(
      t => t.name === config.secondTemplateName
    );

    const rows: DropoutChildRow[] = [];

    (records || []).forEach(record => {
      const vaccines = record.vaccines || [];
      const firstDose = vaccines.find(
        v => v.status === 'Given' && !v.vaccinatedElsewhere && config.isFirst(v) && matchesDoseFy(v, record.fiscalYear)
      );
      if (!firstDose) return;

      // Check if child received second dose at this facility
      const secondGivenHere = vaccines.some(
        v => v.status === 'Given' && !v.vaccinatedElsewhere && config.isSecond(v)
      );
      if (secondGivenHere) return;

      // Check if received elsewhere
      const secondElsewhereVax = vaccines.find(
        v => v.status === 'Given' && !!v.vaccinatedElsewhere && config.isSecond(v)
      );

      const secondVax = vaccines.find(v => config.isSecond(v));

      let effectiveScheduledBs = secondVax?.scheduledDateBs || '';
      if (!effectiveScheduledBs && secondVax?.scheduledDateAd) {
        try {
          const adDate = new Date(secondVax.scheduledDateAd);
          if (!Number.isNaN(adDate.getTime())) {
            effectiveScheduledBs = new NepaliDate(adDate).format('YYYY-MM-DD');
          }
        } catch {
          // ignore invalid AD date
        }
      }

      if (secondTemplateItem && (record.dobAd || record.dobBs)) {
        try {
          const normDobBs = normalizeBsDate(record.dobBs) || record.dobBs;
          const normVaccines = vaccines.map(v => ({
            ...v,
            givenDateBs: normalizeBsDate(v.givenDateBs) || v.givenDateBs
          }));
          const { bs } = calculateImmunizationDate(
            record.dobAd,
            secondTemplateItem.relativeDays,
            secondTemplateItem.base,
            normVaccines,
            normDobBs,
            (secondTemplateItem as any).relativeMonths,
            (secondTemplateItem as any).relativeYears
          );
          if (bs && bs !== 'N/A' && bs !== 'Error') {
            effectiveScheduledBs = bs;
          }
        } catch {
          // keep stored scheduledDateBs
        }
      }

      const normScheduled = normalizeBsDate(effectiveScheduledBs);
      const twoMonthCutoffBs =
        dropoutType === 'dpt1_dpt3'
          ? addMonthsToBsDate(firstDose.givenDateBs || firstDose.scheduledDateBs, 2, firstDose.givenDateAd)
          : '';

      // For DPT1 vs DPT3, child is overdue ONLY after 2 months from receiving DPT1
      // (and after any later scheduled date if DPT2 was delayed).
      const effectiveOverdueCheckBs =
        dropoutType === 'dpt1_dpt3' && twoMonthCutoffBs
          ? (!normScheduled || twoMonthCutoffBs > normScheduled ? twoMonthCutoffBs : normScheduled)
          : normScheduled;

      const displayScheduledBs =
        normScheduled && (!twoMonthCutoffBs || normScheduled >= twoMonthCutoffBs)
          ? normScheduled
          : twoMonthCutoffBs || normScheduled || effectiveScheduledBs || '-';

      let status: DropoutItemStatus = 'upcoming';
      let overdueDays = 0;

      if (secondElsewhereVax) {
        status = 'elsewhere';
      } else if (effectiveOverdueCheckBs && todayBs) {
        // Date comparison takes precedence: a today/future cutoff date is never overdue
        if (effectiveOverdueCheckBs < todayBs) {
          status = 'overdue';
          overdueDays = Math.max(1, calcDaysDiffBs(effectiveOverdueCheckBs, todayBs));
        } else {
          status = 'upcoming';
          overdueDays = 0;
        }
      } else if (secondVax?.status === 'Missed') {
        status = 'overdue';
        overdueDays = 0;
      }

      rows.push({
        record,
        firstDoseName: firstDose.name,
        firstDoseDateBs: firstDose.givenDateBs || firstDose.scheduledDateBs || '-',
        secondDoseName: secondVax?.name || config.secondTemplateName,
        secondScheduledBs: displayScheduledBs,
        normalizedScheduledBs: effectiveOverdueCheckBs || normScheduled,
        twoMonthCutoffBs: twoMonthCutoffBs || undefined,
        status,
        overdueDays,
        elsewhereDateBs: secondElsewhereVax?.givenDateBs || undefined
      });
    });

    const priority: Record<DropoutItemStatus, number> = {
      overdue: 0,
      upcoming: 1,
      elsewhere: 2
    };

    return rows.sort((a, b) => {
      if (priority[a.status] !== priority[b.status]) {
        return priority[a.status] - priority[b.status];
      }
      if (a.status === 'overdue' && b.status === 'overdue') {
        return b.overdueDays - a.overdueDays;
      }
      return (a.normalizedScheduledBs || '9999-99-99').localeCompare(
        b.normalizedScheduledBs || '9999-99-99'
      );
    });
  }, [isOpen, dropoutType, records, currentFiscalYear, config, todayBs]);

  const counts = useMemo(() => {
    const visibleRows = allDropoutRows.filter(r => includeOtherAddress || !r.record.isOtherAddress);
    const overdue = visibleRows.filter(r => r.status === 'overdue').length;
    const upcoming = visibleRows.filter(r => r.status === 'upcoming').length;
    const elsewhere = visibleRows.filter(r => r.status === 'elsewhere').length;
    const allElsewhere = allDropoutRows.filter(r => r.status === 'elsewhere').length;
    const pendingRowsAll = allDropoutRows.filter(r => r.status !== 'elsewhere');
    const otherAddress = pendingRowsAll.filter(r => !!r.record.isOtherAddress).length;
    const localAddress = pendingRowsAll.length - otherAddress;
    return {
      totalPendingAll: pendingRowsAll.length,
      pendingAll: overdue + upcoming,
      overdue,
      upcoming,
      elsewhere,
      allElsewhere,
      otherAddress,
      localAddress
    };
  }, [allDropoutRows, includeOtherAddress]);

  const uniqueCenters = useMemo(() => {
    const set = new Set<string>();
    allDropoutRows.forEach(r => {
      if (r.record.vaccinationCenter?.trim()) {
        set.add(r.record.vaccinationCenter.trim());
      }
    });
    return Array.from(set).sort();
  }, [allDropoutRows]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allDropoutRows.filter(row => {
      if (!includeOtherAddress && row.record.isOtherAddress) return false;

      if (statusFilter === 'pending_all') {
        if (row.status === 'elsewhere') return false;
      } else if (row.status !== statusFilter) {
        return false;
      }

      if (addressFilter === 'other' && !row.record.isOtherAddress) return false;
      if (addressFilter === 'local' && !!row.record.isOtherAddress) return false;

      if (centerFilter !== 'all') {
        if ((row.record.vaccinationCenter || '').trim() !== centerFilter) return false;
      }

      if (q) {
        const rec = row.record;
        const reasonText =
          dropoutType && rec.dropoutReasons && Object.prototype.hasOwnProperty.call(rec.dropoutReasons, dropoutType)
            ? rec.dropoutReasons[dropoutType] || ''
            : rec.dropoutReason || '';
        const haystack = [
          getChildDisplayName(rec),
          rec.regNo,
          rec.motherName,
          rec.fatherName,
          rec.phone,
          rec.address,
          rec.vaccinationCenter,
          reasonText
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [allDropoutRows, includeOtherAddress, statusFilter, addressFilter, centerFilter, searchTerm, dropoutType]);

  const filteredOtherAddressCount = useMemo(
    () => filteredRows.filter(r => !!r.record.isOtherAddress).length,
    [filteredRows]
  );

  if (!isOpen || !dropoutType) return null;

  const handleStartEditReason = (rec: ChildImmunizationRecord) => {
    setEditingChildId(rec.id);
    setReasonDraft(getSavedReason(rec));
  };

  const handleSaveReason = async (rec: ChildImmunizationRecord) => {
    if (!onUpdateRecord || !dropoutType) return;
    const trimmed = reasonDraft.trim();
    setSavingChildId(rec.id);
    try {
      const updatedRecord: ChildImmunizationRecord = {
        ...rec,
        dropoutReason: trimmed,
        dropoutReasons: {
          ...(rec.dropoutReasons || {}),
          [dropoutType]: trimmed
        }
      };
      const result = await onUpdateRecord(updatedRecord);
      if (result === false) {
        return;
      }
      setEditingChildId(null);
      setSavedFeedbackId(rec.id);
      setTimeout(() => {
        setSavedFeedbackId(prev => (prev === rec.id ? null : prev));
      }, 2500);
    } finally {
      setSavingChildId(null);
    }
  };

  const handleExportExcel = () => {
    const headers = [
      'सि.नं.',
      'दर्ता नं.',
      'बच्चाको नाम',
      'लिङ्ग',
      'जन्म मिति (BS)',
      'आमाको नाम',
      'बुबाको नाम',
      'सम्पर्क नं.',
      'ठेगाना',
      'अन्यत्र ठेगाना',
      'खोप केन्द्र',
      `${config.firstLabel} लगाएको मिति`,
      `${config.secondLabel} तालिका मिति`,
      'अवस्था',
      'ड्रपआउटको कारण'
    ];

    const dataRows = filteredRows.map((row, idx) => {
      const rec = row.record;
      const genderLabel = rec.gender === 'Female' ? 'महिला' : rec.gender === 'Male' ? 'पुरुष' : 'अन्य';
      const statusLabel =
        row.status === 'overdue'
          ? `म्याद नाघेको / छुटेको${row.overdueDays > 0 ? ` (${row.overdueDays} दिन)` : ''}`
          : row.status === 'elsewhere'
          ? `अन्यत्र लगाएको (${row.elsewhereDateBs || '-'})`
          : 'आगामी समय बाँकी';

      return [
        idx + 1,
        rec.regNo || '-',
        getChildDisplayName(rec),
        genderLabel,
        rec.dobBs || '-',
        rec.motherName || '-',
        rec.fatherName || '-',
        rec.phone || '-',
        rec.address || '-',
        rec.isOtherAddress ? 'हो (अन्यत्र ठेगाना)' : 'होइन',
        rec.vaccinationCenter || '-',
        row.firstDoseDateBs,
        row.secondScheduledBs,
        statusLabel,
        getSavedReason(rec) || '-'
      ];
    });

    const worksheet = utils.aoa_to_sheet([headers, ...dataRows]);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, 'Dropout_List');
    const safeFy = currentFiscalYear.replace('/', '-');
    writeFile(workbook, `${config.firstLabel}_vs_${config.secondLabel}_Dropout_${safeFy}.xlsx`);
  };

  const handlePrintList = () => {
    const printEl = document.getElementById('dropout-children-print-area');
    if (!printEl) return;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) return;

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${config.title}</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
          @page { size: A4 landscape; margin: 1cm; }
          body { font-family: 'Mukta', sans-serif; padding: 16px; color: #0f172a; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
          th { background-color: #f1f5f9; font-weight: 700; }
          .print-only { display: block !important; }
          .no-print-in-iframe { display: none !important; }
        </style>
      </head>
      <body>
        ${printEl.innerHTML}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 700);
          };
        </script>
      </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, 5000);
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 border border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 sm:px-8 sm:py-5 border-b bg-gradient-to-r from-rose-50 via-amber-50/50 to-white flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="p-2.5 sm:p-3 rounded-2xl bg-rose-100 text-rose-600 shrink-0">
              <TrendingDown size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg sm:text-xl font-black text-slate-800 font-nepali">
                  {config.title}
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 font-nepali">
                  आ.व. {toNepaliDigits(currentFiscalYear)}
                </span>
                {todayBs && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 font-nepali">
                    आज: {toNepaliDigits(todayBs)}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-600 font-nepali mt-0.5">
                {config.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-full text-slate-500 hover:text-slate-800 transition-colors shrink-0"
            aria-label="बन्द गर्नुहोस्"
          >
            <X size={22} />
          </button>
        </div>

        {/* Summary & Controls */}
        <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-nepali">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700">
                {config.firstLabel} पाएका: <span className="text-indigo-700 font-black">{toNepaliDigits(config.firstGivenCount)}</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700">
                {config.secondLabel} पाएका: <span className="text-emerald-700 font-black">{toNepaliDigits(config.secondGivenCount)}</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 font-bold text-rose-800">
                कार्ड ड्रपआउट (अन्तर): <span className="font-black">{toNepaliDigits(config.cardDropoutCount)}</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 font-bold text-purple-800">
                अन्यत्र ठेगाना भएका: <span className="font-black">{toNepaliDigits(counts.otherAddress)}</span> जना
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 font-bold text-teal-800">
                यहीँको ठेगाना भएका: <span className="font-black">{toNepaliDigits(counts.localAddress)}</span> जना
              </span>
            </div>
            {counts.totalPendingAll !== config.cardDropoutCount && (
              <p className="text-[11px] text-slate-500">
                * अघिल्लो आ.व. मा {config.firstLabel} लगाएर यस आ.व. मा {config.secondLabel} लगाउने वा पछि खोप पूरा गरेका कारण सूची संख्या फरक हुन सक्छ।
              </p>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Status Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter('pending_all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold font-nepali transition-all border ${
                  statusFilter === 'pending_all'
                    ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                सबै बाँकी ({toNepaliDigits(counts.pendingAll)})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('overdue')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold font-nepali transition-all border flex items-center gap-1.5 ${
                  statusFilter === 'overdue'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                    : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                }`}
              >
                <AlertTriangle size={13} />
                म्याद नाघेका / छुटेका ({toNepaliDigits(counts.overdue)})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('upcoming')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold font-nepali transition-all border flex items-center gap-1.5 ${
                  statusFilter === 'upcoming'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <Clock size={13} />
                समय बाँकी ({toNepaliDigits(counts.upcoming)})
              </button>
              {(counts.allElsewhere > 0 || counts.elsewhere > 0) && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('elsewhere')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold font-nepali transition-all border flex items-center gap-1.5 ${
                    statusFilter === 'elsewhere'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  <CheckCircle2 size={13} />
                  अन्यत्र लगाएको ({toNepaliDigits(counts.elsewhere)})
                </button>
              )}
            </div>

            {/* Include/Exclude Other Address Checkbox, Address Filter, Center Filter & Search */}
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold font-nepali border cursor-pointer select-none transition-colors ${
                  includeOtherAddress
                    ? 'bg-purple-50 text-purple-800 border-purple-300 hover:bg-purple-100/70'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
                title="सूचीमा अन्यत्र ठेगाना भएका बालबालिका समावेश गर्न वा हटाउन टिक लगाउनुहोस्/हटाउनुहोस्"
              >
                <input
                  type="checkbox"
                  checked={includeOtherAddress}
                  onChange={e => {
                    const checked = e.target.checked;
                    setIncludeOtherAddress(checked);
                    if (!checked && addressFilter === 'other') {
                      setAddressFilter('all');
                    }
                  }}
                  className="w-3.5 h-3.5 rounded text-purple-600 focus:ring-purple-500 border-slate-300 cursor-pointer"
                />
                <span>अन्यत्र ठेगाना समावेश ({toNepaliDigits(counts.otherAddress)})</span>
              </label>
              <select
                value={addressFilter}
                onChange={e => {
                  const val = e.target.value as 'all' | 'local' | 'other';
                  setAddressFilter(val);
                  if (val === 'other') {
                    setIncludeOtherAddress(true);
                  }
                }}
                aria-label="ठेगाना अनुसार फिल्टर"
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 font-nepali focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              >
                <option value="all">
                  {includeOtherAddress
                    ? `सबै ठेगाना (${toNepaliDigits(counts.totalPendingAll)})`
                    : `यहीँको ठेगाना (${toNepaliDigits(counts.localAddress)})`}
                </option>
                <option value="other">अन्यत्र ठेगाना मात्र ({toNepaliDigits(counts.otherAddress)})</option>
                <option value="local">यहीँको ठेगाना मात्र ({toNepaliDigits(counts.localAddress)})</option>
              </select>
              {uniqueCenters.length > 1 && (
                <select
                  value={centerFilter}
                  onChange={e => setCenterFilter(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 font-nepali focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  <option value="all">सबै खोप केन्द्र</option>
                  {uniqueCenters.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}
              <div className="relative flex-1 min-w-[180px] sm:w-56">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="नाम, दर्ता नं, फोन, कारण..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-nepali focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 overflow-auto p-4 sm:p-6" id="dropout-children-print-area">
          {/* Hidden print header */}
          <div className="hidden print-only text-center mb-4">
            <h1 className="text-lg font-bold text-slate-900">{generalSettings?.orgNameNepali || ''}</h1>
            <h2 className="text-base font-bold underline mt-1">{config.title} (आ.व. {toNepaliDigits(currentFiscalYear)})</h2>
            <p className="text-xs text-slate-600 mt-1">
              प्रिन्ट मिति: {todayBs ? toNepaliDigits(todayBs) : '-'} | जम्मा संख्या: {toNepaliDigits(filteredRows.length)} जना | अन्यत्र ठेगाना भएका: {toNepaliDigits(filteredOtherAddressCount)} जना
            </p>
          </div>

          {filteredRows.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Baby size={26} />
              </div>
              <p className="text-sm font-bold text-slate-600 font-nepali">
                यस खण्डमा कुनै बच्चा फेला परेनन्।
              </p>
              <p className="text-xs text-slate-400 font-nepali">
                फिल्टर वा खोजी शब्द परिवर्तन गरी हेर्नुहोस्।
              </p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <table className="w-full text-xs sm:text-sm text-left border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-bold font-nepali sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-3 border-b border-slate-200 text-center w-12">सि.नं.</th>
                    <th className="px-3 py-3 border-b border-slate-200">बच्चाको विवरण</th>
                    <th className="px-3 py-3 border-b border-slate-200">आमा / बुबाको नाम</th>
                    <th className="px-3 py-3 border-b border-slate-200">सम्पर्क र ठेगाना</th>
                    <th className="px-3 py-3 border-b border-slate-200 whitespace-nowrap">{config.firstLabel} लगाएको मिति</th>
                    <th className="px-3 py-3 border-b border-slate-200 whitespace-nowrap">{config.secondLabel} तालिका / अवस्था</th>
                    <th className="px-3 py-3 border-b border-slate-200 min-w-[210px]">ड्रपआउटको कारण (Reason)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredRows.map((row, index) => {
                    const rec = row.record;
                    const childName = getChildDisplayName(rec);
                    const genderBadge = rec.gender === 'Female' ? 'बालिका' : rec.gender === 'Male' ? 'बालक' : 'अन्य';
                    const savedReason = getSavedReason(rec);
                    const isEditing = editingChildId === rec.id;
                    const isSaving = savingChildId === rec.id;
                    const justSaved = savedFeedbackId === rec.id;

                    return (
                      <tr
                        key={`${rec.id}-${index}`}
                        className={`transition-colors ${
                          row.status === 'overdue'
                            ? 'bg-rose-50/30 hover:bg-rose-50/70'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-3 text-center font-bold text-slate-500 align-top">
                          {toNepaliDigits(index + 1)}
                        </td>
                        <td className="px-3 py-3 align-top">
                          <div className="font-bold text-slate-800 font-nepali">{childName}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 font-nepali">
                            <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-semibold">
                              दर्ता: {rec.regNo ? toNepaliDigits(rec.regNo) : '-'}
                            </span>
                            <span>• {genderBadge}</span>
                            {rec.dobBs && <span>• जन्म: {toNepaliDigits(rec.dobBs)}</span>}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-nepali align-top">
                          <div className="font-semibold text-slate-700">आमा: {rec.motherName || '-'}</div>
                          {rec.fatherName && (
                            <div className="text-[11px] text-slate-500">बुबा: {rec.fatherName}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top">
                          {rec.phone ? (
                            <a
                              href={`tel:${toAsciiDigits(rec.phone)}`}
                              className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-bold text-xs"
                              title="फोन गर्न क्लिक गर्नुहोस्"
                            >
                              <Phone size={12} />
                              {toNepaliDigits(rec.phone)}
                            </a>
                          ) : (
                            <span className="text-slate-400 text-xs">-</span>
                          )}
                          <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500 font-nepali mt-0.5">
                            <MapPin size={11} className="shrink-0 text-slate-400" />
                            <span>{rec.address || '-'}</span>
                            {rec.isOtherAddress && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200 font-bold text-[10px]">
                                अन्यत्र ठेगाना
                              </span>
                            )}
                            {rec.vaccinationCenter && (
                              <span className="text-slate-400">({rec.vaccinationCenter})</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-nepali align-top">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-xs">
                            {row.firstDoseDateBs ? toNepaliDigits(row.firstDoseDateBs) : '-'}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-nepali align-top">
                          <div className="text-xs font-bold text-slate-700">
                            तालिका: {row.secondScheduledBs ? toNepaliDigits(row.secondScheduledBs) : '-'}
                          </div>
                          {row.twoMonthCutoffBs && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              DPT1 + २ महिना: {toNepaliDigits(row.twoMonthCutoffBs)}
                            </div>
                          )}
                          <div className="mt-1">
                            {row.status === 'overdue' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                <AlertTriangle size={11} />
                                म्याद नाघेको{row.overdueDays > 0 ? ` (${toNepaliDigits(row.overdueDays)} दिन)` : ''}
                              </span>
                            ) : row.status === 'elsewhere' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 size={11} />
                                अन्यत्र लगाएको ({row.elsewhereDateBs ? toNepaliDigits(row.elsewhereDateBs) : '-'})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                <Clock size={11} />
                                समय बाँकी
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-nepali align-top">
                          {isEditing ? (
                            <div className="space-y-1.5 no-print-in-iframe">
                              <select
                                value={DROPOUT_REASON_PRESETS.includes(reasonDraft) ? reasonDraft : ''}
                                onChange={e => {
                                  if (e.target.value) setReasonDraft(e.target.value);
                                }}
                                className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                              >
                                <option value="">-- तयार कारण छान्नुहोस् --</option>
                                {DROPOUT_REASON_PRESETS.map(preset => (
                                  <option key={preset} value={preset}>{preset}</option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={reasonDraft}
                                onChange={e => setReasonDraft(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveReason(rec);
                                  }
                                }}
                                placeholder="वा कारण यहाँ लेख्नुहोस्..."
                                autoFocus
                                className="w-full px-2.5 py-1 bg-white border border-indigo-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSaveReason(rec)}
                                  disabled={isSaving}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold transition-colors"
                                >
                                  <Save size={11} />
                                  {isSaving ? 'सेभ हुँदैछ...' : 'सेभ गर्नुहोस्'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingChildId(null)}
                                  disabled={isSaving}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition-colors"
                                >
                                  रद्द
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {savedReason ? (
                                <div className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 flex items-start gap-1.5">
                                  <MessageSquareText size={12} className="text-indigo-500 shrink-0 mt-0.5" />
                                  <span className="break-words">{savedReason}</span>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic hidden print-only">-</span>
                              )}
                              <div className="flex items-center gap-2 no-print-in-iframe">
                                {onUpdateRecord && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditReason(rec)}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                      savedReason
                                        ? 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                        : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                    }`}
                                  >
                                    <Edit3 size={11} />
                                    {savedReason ? 'परिमार्जन' : '+ कारण लेख्नुहोस्'}
                                  </button>
                                )}
                                {justSaved && (
                                  <span className="text-[11px] font-bold text-emerald-600">
                                    सेभ भयो ✓
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold text-slate-600 font-nepali flex flex-wrap items-center gap-3">
            <span>
              देखाइएको संख्या: <span className="text-slate-900 font-black">{toNepaliDigits(filteredRows.length)}</span> जना बालबालिका
            </span>
            <span className="text-purple-700">
              (अन्यत्र ठेगाना: <span className="font-black">{toNepaliDigits(filteredOtherAddressCount)}</span> जना)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenTracking && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTracking();
                }}
                className="px-4 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-bold font-nepali flex items-center gap-1.5 transition-colors"
              >
                खोप अनुगमनमा जानुहोस् <ArrowRight size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredRows.length === 0}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 text-xs font-bold font-nepali flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <FileSpreadsheet size={15} /> Excel निर्यात
            </button>
            <button
              type="button"
              onClick={handlePrintList}
              disabled={filteredRows.length === 0}
              className="px-4 py-2 rounded-xl bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-50 text-xs font-bold font-nepali flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Printer size={15} /> प्रिन्ट
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold font-nepali transition-colors"
            >
              बन्द गर्नुहोस्
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
