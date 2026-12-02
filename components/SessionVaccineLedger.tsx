import React, { useState, useEffect, useMemo } from 'react';
import {
  ClipboardList,
  Calendar,
  MapPin,
  Syringe,
  User,
  Search,
  Printer,
  Download,
  RotateCcw,
  AlertCircle,
  Loader2,
  ArrowRightLeft,
  X,
  ChevronLeft,
  ChevronRight,
  Info,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { db, sanitizeOrgName } from '../firebase';
import { ref, onValue } from 'firebase/database';
import { OrganizationSettings } from '../types/coreTypes';
import { FISCAL_YEARS } from '../constants';
import { NepaliDatePicker } from './NepaliDatePicker';
import { toNepaliNumber } from './nepaliUtils';
import {
  NEPALI_MONTHS,
  VACCINE_ITEMS,
  SessionVaccineLedgerRecord,
  normalizeFiscalYear,
  areFiscalYearsEqual,
  normalizeBsDate,
  getMonthFromBsDate,
  mapVaccineCodeToMonthlyKey,
  toDoses,
  calculateWastagePercent,
  formatTimestampDisplay,
  buildCsvWithBom,
  downloadCsvFile,
} from '../lib/vaccineInventoryUtils';

interface SessionVaccineLedgerProps {
  currentFiscalYear: string;
  activeOrgName: string;
  generalSettings: OrganizationSettings;
  monthlyRecords?: Record<string, any>;
  onPrefillMonthlyExpenses?: (monthName: string, expensesByVaccine: Record<string, number>) => void;
}

interface EnrichedLedgerRow extends SessionVaccineLedgerRecord {
  normalizedDateBs: string;
  monthName: string | null;
  mappedVaccineKey: string;
  receivedDoses: number;
  usedDoses: number;
  wastageDoses: number;
  returnedDoses: number;
  openedVials: number;
}

interface SessionGroup {
  groupKey: string;
  sessionDateBs: string;
  sessionCenterName: string;
  sessionTitle: string;
  rows: EnrichedLedgerRow[];
  totalReceivedDoses: number;
  totalUsedDoses: number;
  totalWastageDoses: number;
  totalReturnedDoses: number;
  totalOpenedVials: number;
  wastagePercent: number;
}

export const SessionVaccineLedger: React.FC<SessionVaccineLedgerProps> = ({
  currentFiscalYear,
  activeOrgName,
  generalSettings,
  monthlyRecords = {},
  onPrefillMonthlyExpenses,
}) => {
  const [rawRecords, setRawRecords] = useState<SessionVaccineLedgerRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  // Filters
  const [filterFy, setFilterFy] = useState<string>(currentFiscalYear);
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [filterCenter, setFilterCenter] = useState<string>('all');
  const [filterVaccine, setFilterVaccine] = useState<string>('all');
  const [filterVaccinator, setFilterVaccinator] = useState<string>('all');
  const [batchSearch, setBatchSearch] = useState<string>('');

  // Pagination for thousands of rows
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(100);

  // Expense comparison modal
  const [showCompareModal, setShowCompareModal] = useState<boolean>(false);

  useEffect(() => {
    setFilterFy(currentFiscalYear);
  }, [currentFiscalYear]);

  // Read-only real-time Firebase subscription
  useEffect(() => {
    if (!activeOrgName || activeOrgName === 'All') {
      setRawRecords([]);
      setIsLoading(false);
      setPermissionError(
        activeOrgName === 'All'
          ? 'कृपया सेसन अनुसार खोप रेकर्ड हेर्न कुनै एक संस्था (Health Facility) छनोट गर्नुहोस्।'
          : 'संस्थाको नाम उपलब्ध छैन।'
      );
      return;
    }

    setIsLoading(true);
    setPermissionError(null);
    const encodedOrg = sanitizeOrgName(activeOrgName);
    const ledgerRef = ref(db, `orgData/${encodedOrg}/sessionVaccineLedger`);

    const unsubscribe = onValue(
      ledgerRef,
      (snapshot) => {
        const val = snapshot.val();
        if (val && typeof val === 'object') {
          const list: SessionVaccineLedgerRecord[] = Object.entries(val).map(([key, item]: [string, any]) => ({
            ...item,
            usageId: item?.usageId || key,
          }));
          setRawRecords(list);
        } else {
          setRawRecords([]);
        }
        setIsLoading(false);
        setPermissionError(null);
      },
      (error: any) => {
        console.error('Error loading sessionVaccineLedger:', error);
        const msg = error?.code === 'PERMISSION_DENIED' || String(error?.message || '').toLowerCase().includes('permission')
          ? `Firebase अनुमति त्रुटि (Permission Denied): orgData/${encodedOrg}/sessionVaccineLedger पढ्ने अनुमति छैन। कृपया Firebase Database Rules जाँच गर्नुहोस्।`
          : `सेसन खोप रेकर्ड लोड गर्दा त्रुटि भयो: ${error?.message || 'Unknown error'}`;
        setPermissionError(msg);
        setRawRecords([]);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [activeOrgName]);

  // Enrich rows once
  const enrichedRecords = useMemo<EnrichedLedgerRow[]>(() => {
    return rawRecords.map((r) => {
      const normalizedDateBs = normalizeBsDate(r.sessionDateBs);
      const monthName = getMonthFromBsDate(normalizedDateBs || r.sessionDateBs);
      const mappedVaccineKey = mapVaccineCodeToMonthlyKey(r.vaccineCode, r.vaccineName);
      return {
        ...r,
        normalizedDateBs,
        monthName,
        mappedVaccineKey,
        receivedDoses: toDoses(r.receivedQty, r.unitType, r.dosesPerVial),
        usedDoses: toDoses(r.usedQty, r.unitType, r.dosesPerVial),
        wastageDoses: toDoses(r.wastageQty, r.unitType, r.dosesPerVial),
        returnedDoses: toDoses(r.returnedQty, r.unitType, r.dosesPerVial),
        openedVials: Number(r.openedVialsCount) || 0,
      };
    });
  }, [rawRecords]);

  // Distinct dropdown options
  const centerOptions = useMemo(() => {
    const set = new Set<string>(generalSettings?.vaccinationCenters || []);
    enrichedRecords.forEach((r) => {
      if (r.sessionCenterName) set.add(r.sessionCenterName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRecords, generalSettings?.vaccinationCenters]);

  const vaccinatorOptions = useMemo(() => {
    const set = new Set<string>();
    enrichedRecords.forEach((r) => {
      if (r.vaccinatorName && r.vaccinatorName.trim()) set.add(r.vaccinatorName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRecords]);

  const fyOptions = useMemo(() => {
    const map = new Map<string, string>();
    FISCAL_YEARS.forEach((fy) => map.set(normalizeFiscalYear(fy.value), fy.value));
    enrichedRecords.forEach((r) => {
      const norm = normalizeFiscalYear(r.fiscalYear);
      if (norm && !map.has(norm)) {
        map.set(norm, norm.replace('-', '/'));
      }
    });
    return Array.from(map.entries()).map(([norm, label]) => ({ norm, label }));
  }, [enrichedRecords]);

  // Apply filters
  const filteredRows = useMemo<EnrichedLedgerRow[]>(() => {
    const normDateFrom = normalizeBsDate(dateFrom);
    const normDateTo = normalizeBsDate(dateTo);
    const searchLower = batchSearch.trim().toLowerCase();

    return enrichedRecords
      .filter((r) => {
        if (filterFy !== 'all' && !areFiscalYearsEqual(r.fiscalYear, filterFy)) {
          return false;
        }
        if (filterMonth !== 'all' && r.monthName !== filterMonth) {
          return false;
        }
        if (normDateFrom && (!r.normalizedDateBs || r.normalizedDateBs < normDateFrom)) {
          return false;
        }
        if (normDateTo && (!r.normalizedDateBs || r.normalizedDateBs > normDateTo)) {
          return false;
        }
        if (filterCenter !== 'all' && (r.sessionCenterName || '').trim() !== filterCenter) {
          return false;
        }
        if (filterVaccine !== 'all' && r.mappedVaccineKey !== filterVaccine) {
          return false;
        }
        if (filterVaccinator !== 'all' && (r.vaccinatorName || '').trim() !== filterVaccinator) {
          return false;
        }
        if (searchLower) {
          const hay = [
            r.batchNumber || '',
            r.vaccineName || '',
            r.vaccineCode || '',
            r.sessionTitle || '',
            r.remarks || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dCmp = (b.normalizedDateBs || '').localeCompare(a.normalizedDateBs || '');
        if (dCmp !== 0) return dCmp;
        const cCmp = (a.sessionCenterName || '').localeCompare(b.sessionCenterName || '');
        if (cCmp !== 0) return cCmp;
        const tCmp = (a.sessionTitle || '').localeCompare(b.sessionTitle || '');
        if (tCmp !== 0) return tCmp;
        return (b.lastModifiedMillis || b.recordedAtMillis || 0) - (a.lastModifiedMillis || a.recordedAtMillis || 0);
      });
  }, [
    enrichedRecords,
    filterFy,
    filterMonth,
    dateFrom,
    dateTo,
    filterCenter,
    filterVaccine,
    filterVaccinator,
    batchSearch,
  ]);

  // Reset pagination when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filterFy, filterMonth, dateFrom, dateTo, filterCenter, filterVaccine, filterVaccinator, batchSearch, pageSize]);

  // Group all filtered rows by sessionDateBs -> sessionCenterName -> sessionTitle
  const allSessionGroups = useMemo<SessionGroup[]>(() => {
    const map = new Map<string, SessionGroup>();
    filteredRows.forEach((row) => {
      const dateKey = row.normalizedDateBs || row.sessionDateBs || 'मिति नखुलेको';
      const centerKey = row.sessionCenterName || 'केन्द्र नखुलेको';
      const titleKey = row.sessionTitle || 'नियमित खोप सेसन';
      const groupKey = `${dateKey}__${centerKey}__${titleKey}`;

      let grp = map.get(groupKey);
      if (!grp) {
        grp = {
          groupKey,
          sessionDateBs: dateKey,
          sessionCenterName: centerKey,
          sessionTitle: titleKey,
          rows: [],
          totalReceivedDoses: 0,
          totalUsedDoses: 0,
          totalWastageDoses: 0,
          totalReturnedDoses: 0,
          totalOpenedVials: 0,
          wastagePercent: 0,
        };
        map.set(groupKey, grp);
      }

      grp.rows.push(row);
      grp.totalReceivedDoses += row.receivedDoses;
      grp.totalUsedDoses += row.usedDoses;
      grp.totalWastageDoses += row.wastageDoses;
      grp.totalReturnedDoses += row.returnedDoses;
      grp.totalOpenedVials += row.openedVials;
    });

    const groups = Array.from(map.values());
    groups.forEach((g) => {
      g.wastagePercent = calculateWastagePercent(g.totalUsedDoses, g.totalWastageDoses);
    });
    return groups;
  }, [filteredRows]);

  const sessionGroupStatsByKey = useMemo(() => {
    const map = new Map<string, SessionGroup>();
    allSessionGroups.forEach((g) => map.set(g.groupKey, g));
    return map;
  }, [allSessionGroups]);

  // Paginated rows -> visible grouped view (preserves full session totals in header)
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage, pageSize]);

  const visibleSessionGroups = useMemo<SessionGroup[]>(() => {
    const map = new Map<string, SessionGroup>();
    paginatedRows.forEach((row) => {
      const dateKey = row.normalizedDateBs || row.sessionDateBs || 'मिति नखुलेको';
      const centerKey = row.sessionCenterName || 'केन्द्र नखुलेको';
      const titleKey = row.sessionTitle || 'नियमित खोप सेसन';
      const groupKey = `${dateKey}__${centerKey}__${titleKey}`;

      let grp = map.get(groupKey);
      if (!grp) {
        const fullGroup = sessionGroupStatsByKey.get(groupKey);
        grp = {
          groupKey,
          sessionDateBs: dateKey,
          sessionCenterName: centerKey,
          sessionTitle: titleKey,
          rows: [],
          totalReceivedDoses: fullGroup?.totalReceivedDoses ?? 0,
          totalUsedDoses: fullGroup?.totalUsedDoses ?? 0,
          totalWastageDoses: fullGroup?.totalWastageDoses ?? 0,
          totalReturnedDoses: fullGroup?.totalReturnedDoses ?? 0,
          totalOpenedVials: fullGroup?.totalOpenedVials ?? 0,
          wastagePercent: fullGroup?.wastagePercent ?? 0,
        };
        map.set(groupKey, grp);
      }
      grp.rows.push(row);
    });
    return Array.from(map.values());
  }, [paginatedRows, sessionGroupStatsByKey]);

  // Aggregate overall & per-vaccine totals across ALL filtered rows
  const summaryTotals = useMemo(() => {
    let totalReceivedDoses = 0;
    let totalUsedDoses = 0;
    let totalWastageDoses = 0;
    let totalReturnedDoses = 0;
    let totalOpenedVials = 0;

    const perVaccine = new Map<
      string,
      {
        vaccineKey: string;
        label: string;
        receivedDoses: number;
        usedDoses: number;
        wastageDoses: number;
        returnedDoses: number;
        openedVials: number;
        totalExpenseDoses: number;
        wastagePercent: number;
      }
    >();

    VACCINE_ITEMS.forEach((v) => {
      perVaccine.set(v.name, {
        vaccineKey: v.name,
        label: v.label,
        receivedDoses: 0,
        usedDoses: 0,
        wastageDoses: 0,
        returnedDoses: 0,
        openedVials: 0,
        totalExpenseDoses: 0,
        wastagePercent: 0,
      });
    });

    filteredRows.forEach((r) => {
      totalReceivedDoses += r.receivedDoses;
      totalUsedDoses += r.usedDoses;
      totalWastageDoses += r.wastageDoses;
      totalReturnedDoses += r.returnedDoses;
      totalOpenedVials += r.openedVials;

      const existing = perVaccine.get(r.mappedVaccineKey) || {
        vaccineKey: r.mappedVaccineKey,
        label: r.mappedVaccineKey,
        receivedDoses: 0,
        usedDoses: 0,
        wastageDoses: 0,
        returnedDoses: 0,
        openedVials: 0,
        totalExpenseDoses: 0,
        wastagePercent: 0,
      };
      existing.receivedDoses += r.receivedDoses;
      existing.usedDoses += r.usedDoses;
      existing.wastageDoses += r.wastageDoses;
      existing.returnedDoses += r.returnedDoses;
      existing.openedVials += r.openedVials;
      existing.totalExpenseDoses = existing.usedDoses + existing.wastageDoses;
      perVaccine.set(r.mappedVaccineKey, existing);
    });

    const perVaccineList = Array.from(perVaccine.values())
      .map((item) => ({
        ...item,
        wastagePercent: calculateWastagePercent(item.usedDoses, item.wastageDoses),
      }))
      .filter(
        (item) =>
          item.receivedDoses > 0 ||
          item.usedDoses > 0 ||
          item.wastageDoses > 0 ||
          item.returnedDoses > 0 ||
          item.openedVials > 0
      );

    return {
      totalReceivedDoses,
      totalUsedDoses,
      totalWastageDoses,
      totalReturnedDoses,
      totalOpenedVials,
      wastagePercent: calculateWastagePercent(totalUsedDoses, totalWastageDoses),
      perVaccineList,
      perVaccineMap: perVaccine,
    };
  }, [filteredRows]);

  const handleResetFilters = () => {
    setFilterFy(currentFiscalYear);
    setFilterMonth('all');
    setDateFrom('');
    setDateTo('');
    setFilterCenter('all');
    setFilterVaccine('all');
    setFilterVaccinator('all');
    setBatchSearch('');
  };

  const handleExportCsv = () => {
    const headers = [
      'क्र.सं.',
      'सेसन मिति (BS)',
      'महिना',
      'खोप केन्द्र',
      'सेसन शीर्षक',
      'खोप नाम',
      'खोप कोड',
      'मासिक वर्ग',
      'ब्याच नं',
      'VVM चरण',
      'एकाइ',
      'प्रति भायल डोज',
      'प्राप्त (डोज)',
      'प्रयोग (डोज)',
      'खेर गएको (डोज)',
      'फिर्ता (डोज)',
      'खोलिएको भायल',
      'खोपकर्ता',
      'प्रविष्ट गर्ने',
      'अपडेट समय',
      'कैफियत',
    ];

    const rows = filteredRows.map((r, idx) => [
      idx + 1,
      r.normalizedDateBs || r.sessionDateBs || '',
      r.monthName || '',
      r.sessionCenterName || '',
      r.sessionTitle || '',
      r.vaccineName || '',
      r.vaccineCode || '',
      r.mappedVaccineKey,
      r.batchNumber || '',
      r.vvmStage ?? '',
      r.unitType || 'DOSE',
      r.dosesPerVial ?? '',
      r.receivedDoses,
      r.usedDoses,
      r.wastageDoses,
      r.returnedDoses,
      r.openedVials,
      r.vaccinatorName || '',
      r.enteredByName || '',
      formatTimestampDisplay(r.lastModifiedMillis || r.recordedAtMillis, r.updatedAt),
      r.remarks || '',
    ]);

    const csv = buildCsvWithBom(headers, rows);
    const fyTag = normalizeFiscalYear(filterFy === 'all' ? 'All' : filterFy);
    const monthTag = filterMonth === 'all' ? 'AllMonths' : filterMonth;
    downloadCsvFile(`Session_Vaccine_Ledger_${fyTag}_${monthTag}.csv`, csv);
  };

  const handlePrint = () => {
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

    const sessionSectionsHtml = allSessionGroups
      .map((grp) => {
        const rowsHtml = grp.rows
          .map((r, i) => {
            const vvm = Number(r.vvmStage);
            const vvmBadgeStyle =
              vvm === 3 || vvm === 4
                ? 'color:#b91c1c;font-weight:bold;background:#fee2e2;padding:1px 5px;border-radius:4px;'
                : 'color:#047857;font-weight:bold;background:#d1fae5;padding:1px 5px;border-radius:4px;';
            return `
              <tr>
                <td class="text-center">${toNepaliNumber(i + 1)}</td>
                <td><strong>${r.vaccineName || r.vaccineCode}</strong> <span style="color:#64748b;font-size:10px;">(${r.mappedVaccineKey})</span></td>
                <td class="text-center font-mono">${r.batchNumber || '-'}</td>
                <td class="text-center"><span style="${vvmBadgeStyle}">Stage ${r.vvmStage ?? '-'}</span></td>
                <td class="text-center">${r.unitType || 'DOSE'}${r.dosesPerVial ? ` (${r.dosesPerVial})` : ''}</td>
                <td class="text-center font-mono">${toNepaliNumber(r.receivedDoses)}</td>
                <td class="text-center font-mono font-bold">${toNepaliNumber(r.usedDoses)}</td>
                <td class="text-center font-mono" style="color:#be123c;">${toNepaliNumber(r.wastageDoses)}</td>
                <td class="text-center font-mono">${toNepaliNumber(r.returnedDoses)}</td>
                <td class="text-center font-mono">${toNepaliNumber(r.openedVials)}</td>
                <td>${r.vaccinatorName || '-'}</td>
                <td>${r.remarks || ''}</td>
              </tr>
            `;
          })
          .join('');

        return `
          <div style="margin-bottom: 14px; page-break-inside: avoid;">
            <div style="background:#eef2ff;border:1px solid #c7d2fe;padding:6px 10px;font-size:12px;font-weight:bold;display:flex;justify-content:space-between;">
              <span>मिति: ${grp.sessionDateBs} | केन्द्र: ${grp.sessionCenterName} | सेसन: ${grp.sessionTitle}</span>
              <span>प्रयोग: ${toNepaliNumber(grp.totalUsedDoses)} | खेर: ${toNepaliNumber(grp.totalWastageDoses)} (${grp.wastagePercent.toFixed(1)}%) | फिर्ता: ${toNepaliNumber(grp.totalReturnedDoses)} | भायल: ${toNepaliNumber(grp.totalOpenedVials)}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>क्र.सं.</th>
                  <th>खोप</th>
                  <th>ब्याच नं</th>
                  <th>VVM</th>
                  <th>एकाइ</th>
                  <th>प्राप्त (डोज)</th>
                  <th>प्रयोग (डोज)</th>
                  <th>खेर (डोज)</th>
                  <th>फिर्ता (डोज)</th>
                  <th>खोलिएको भायल</th>
                  <th>खोपकर्ता</th>
                  <th>कैफियत</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `;
      })
      .join('');

    const perVaccineSummaryHtml = summaryTotals.perVaccineList
      .map(
        (v) => `
        <tr>
          <td class="font-bold">${v.label}</td>
          <td class="text-center font-mono">${toNepaliNumber(v.receivedDoses)}</td>
          <td class="text-center font-mono font-bold">${toNepaliNumber(v.usedDoses)}</td>
          <td class="text-center font-mono">${toNepaliNumber(v.wastageDoses)}</td>
          <td class="text-center font-mono font-bold">${toNepaliNumber(v.totalExpenseDoses)}</td>
          <td class="text-center font-mono">${toNepaliNumber(v.returnedDoses)}</td>
          <td class="text-center font-mono">${toNepaliNumber(v.openedVials)}</td>
          <td class="text-center font-mono">${v.wastagePercent.toFixed(1)}%</td>
        </tr>
      `
      )
      .join('');

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>सेसन अनुसार खोप रेकर्ड (Session Vaccine Ledger)</title>
        <link href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
          @page { margin: 10mm; size: A4 landscape; }
          body { font-family: 'Mukta', sans-serif; color: #0f172a; padding: 12px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 10px; }
          th, td { border: 1px solid #94a3b8; padding: 4px 6px; }
          thead th { background: #f1f5f9; font-weight: bold; }
          .text-center { text-align: center; }
          .font-bold { font-weight: bold; }
          .font-mono { font-family: monospace; }
        </style>
      </head>
      <body>
        <div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:12px;">
          <div style="font-size:13px;font-weight:bold;color:#dc2626;">नेपाल सरकार</div>
          <div style="font-size:18px;font-weight:bold;">${activeOrgName || generalSettings.organizationName || 'स्वास्थ्य संस्था'}</div>
          <div style="font-size:14px;font-weight:bold;color:#3730a3;">सेसन अनुसार खोप रेकर्ड (Session Vaccine Ledger - Read Only)</div>
          <div style="font-size:11px;color:#475569;margin-top:4px;">
            आ.व.: ${filterFy === 'all' ? 'सबै' : filterFy} | महिना: ${filterMonth === 'all' ? 'सबै' : filterMonth}
            ${filterCenter !== 'all' ? ` | केन्द्र: ${filterCenter}` : ''}
            ${filterVaccine !== 'all' ? ` | खोप: ${filterVaccine}` : ''}
            | नोट: VIAL एकाइलाई dosesPerVial ले गुणन गरी डोजमा रूपान्तरण गरिएको छ।
          </div>
        </div>
        ${sessionSectionsHtml || '<p style="text-align:center;color:#64748b;">कुनै रेकर्ड फेला परेन।</p>'}
        <h4 style="margin-top:14px;margin-bottom:6px;font-size:13px;">खोप अनुसार कुल सारांश (Per-Vaccine Totals - Doses)</h4>
        <table>
          <thead>
            <tr>
              <th>खोप</th>
              <th>प्राप्त (डोज)</th>
              <th>प्रयोग (डोज)</th>
              <th>खेर (डोज)</th>
              <th>जम्मा खर्च (प्रयोग+खेर)</th>
              <th>फिर्ता (डोज)</th>
              <th>खोलिएको भायल</th>
              <th>खेर %</th>
            </tr>
          </thead>
          <tbody>
            ${perVaccineSummaryHtml}
            <tr style="background:#f8fafc;font-weight:bold;">
              <td>कुल जम्मा (Total)</td>
              <td class="text-center font-mono">${toNepaliNumber(summaryTotals.totalReceivedDoses)}</td>
              <td class="text-center font-mono">${toNepaliNumber(summaryTotals.totalUsedDoses)}</td>
              <td class="text-center font-mono">${toNepaliNumber(summaryTotals.totalWastageDoses)}</td>
              <td class="text-center font-mono">${toNepaliNumber(summaryTotals.totalUsedDoses + summaryTotals.totalWastageDoses)}</td>
              <td class="text-center font-mono">${toNepaliNumber(summaryTotals.totalReturnedDoses)}</td>
              <td class="text-center font-mono">${toNepaliNumber(summaryTotals.totalOpenedVials)}</td>
              <td class="text-center font-mono">${summaryTotals.wastagePercent.toFixed(1)}%</td>
            </tr>
          </tbody>
        </table>
        <script>
          window.onload = function() { setTimeout(function() { window.print(); }, 600); };
        </script>
      </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      if (document.body.contains(iframe)) document.body.removeChild(iframe);
    }, 5000);
  };

  // Data for comparison modal ("मासिक खर्चमा लैजानुहोस्")
  const comparisonRows = useMemo(() => {
    const targetMonthRecord = filterMonth !== 'all' ? monthlyRecords?.[filterMonth] : null;
    const savedExpenses: Record<string, number> = targetMonthRecord?.vaccineExpenses || {};
    return VACCINE_ITEMS.map((v) => {
      const sessionItem = summaryTotals.perVaccineMap.get(v.name);
      const computedExpense = sessionItem ? sessionItem.totalExpenseDoses : 0;
      const enteredMonthlyExpense = Number(savedExpenses[v.name]) || 0;
      return {
        key: v.name,
        label: v.label,
        usedDoses: sessionItem?.usedDoses || 0,
        wastageDoses: sessionItem?.wastageDoses || 0,
        computedExpense,
        enteredMonthlyExpense,
        diff: computedExpense - enteredMonthlyExpense,
      };
    });
  }, [filterMonth, monthlyRecords, summaryTotals.perVaccineMap]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header & Actions */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-bold text-slate-800 font-nepali flex items-center gap-2 text-lg">
              <ClipboardList className="text-indigo-600" size={22} />
              सेसन अनुसार खोप रेकर्ड (Session-wise Vaccine Ledger)
              <span className="text-[11px] bg-slate-100 text-slate-600 px-2.5 py-0.5 rounded-full font-bold">
                Read-Only
              </span>
            </h3>
            <p className="text-xs text-slate-500 font-nepali">
              Khop Sewa मोबाइल एपबाट प्रविष्ट गरिएका सेसन अनुसारको खोप प्रयोग, खेर (Wastage), फिर्ता र भायल विवरण। (नोट: VIAL एकाइलाई dosesPerVial ले गुणन गरी डोजमा गणना गरिएको छ।)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCompareModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold font-nepali transition-all cursor-pointer"
              title="सेसन खर्च र मासिक खर्च तुलना गर्नुहोस् (स्वतः सुरक्षित हुँदैन)"
            >
              <ArrowRightLeft size={15} />
              मासिक खर्चमा लैजानुहोस्
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold font-nepali transition-all shadow-xs cursor-pointer"
            >
              <Download size={15} /> Excel / CSV निर्यात
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredRows.length === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold font-nepali transition-all shadow-xs cursor-pointer"
            >
              <Printer size={15} /> प्रिन्ट गर्नुहोस्
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 font-nepali mb-1">आर्थिक वर्ष</label>
            <select
              value={filterFy}
              onChange={(e) => setFilterFy(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="all">सबै आ.व. (All FY)</option>
              {fyOptions.map((fy) => (
                <option key={fy.norm} value={fy.label}>
                  {fy.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 font-nepali mb-1">महिना</label>
            <select
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="all">सबै महिना (All Months)</option>
              {NEPALI_MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 font-nepali mb-1">खोप केन्द्र</label>
            <select
              value={filterCenter}
              onChange={(e) => setFilterCenter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="all">सबै केन्द्रहरू</option>
              {centerOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 font-nepali mb-1">खोप</label>
            <select
              value={filterVaccine}
              onChange={(e) => setFilterVaccine(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="all">सबै खोपहरू</option>
              {VACCINE_ITEMS.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 font-nepali mb-1">खोपकर्ता (Vaccinator)</label>
            <select
              value={filterVaccinator}
              onChange={(e) => setFilterVaccinator(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="all">सबै खोपकर्ता</option>
              {vaccinatorOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <NepaliDatePicker
              label="मिति देखि (From BS)"
              value={dateFrom}
              onChange={setDateFrom}
              placeholder="YYYY-MM-DD"
              inputClassName="text-xs py-2 rounded-xl"
            />
            {dateFrom && (
              <button
                type="button"
                onClick={() => setDateFrom('')}
                className="absolute right-8 top-7 text-slate-400 hover:text-rose-500 p-1"
                title="खाली गर्नुहोस्"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="relative">
            <NepaliDatePicker
              label="मिति सम्म (To BS)"
              value={dateTo}
              onChange={setDateTo}
              placeholder="YYYY-MM-DD"
              inputClassName="text-xs py-2 rounded-xl"
            />
            {dateTo && (
              <button
                type="button"
                onClick={() => setDateTo('')}
                className="absolute right-8 top-7 text-slate-400 hover:text-rose-500 p-1"
                title="खाली गर्नुहोस्"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-bold text-slate-600 font-nepali mb-1">ब्याच / खोज</label>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  placeholder="ब्याच नं वा सेसन खोज्नुहोस्..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold flex items-center gap-1"
              title="फिल्टर रिसेट गर्नुहोस्"
            >
              <RotateCcw size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Permission / Error Banner */}
      {permissionError && (
        <div className="bg-rose-50 border-l-4 border-rose-500 p-4 rounded-r-xl shadow-xs flex items-start gap-3">
          <AlertCircle className="text-rose-600 shrink-0 mt-0.5" size={20} />
          <div className="text-sm text-rose-800 font-nepali font-semibold">{permissionError}</div>
        </div>
      )}

      {/* Loading State */}
      {isLoading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
          <Loader2 className="animate-spin text-indigo-600 mx-auto" size={28} />
          <p className="text-sm font-bold text-slate-500 font-nepali">सेसन अनुसार खोप रेकर्ड लोड हुँदैछ...</p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
          <ClipboardList className="text-slate-300 mx-auto" size={36} />
          <p className="text-base font-bold text-slate-600 font-nepali">
            छानिएको फिल्टर अनुसार कुनै सेसन खोप रेकर्ड फेला परेन।
          </p>
          <p className="text-xs text-slate-400 font-nepali">
            आर्थिक वर्ष, महिना वा अन्य फिल्टर परिवर्तन गरी पुनः जाँच गर्नुहोस्।
          </p>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 font-nepali">जम्मा सेसन / रेकर्ड</div>
              <div className="text-lg font-black text-slate-800 font-mono mt-0.5">
                {toNepaliNumber(allSessionGroups.length)} / {toNepaliNumber(filteredRows.length)}
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
              <div className="text-[11px] font-bold text-emerald-700 font-nepali">प्रयोग भएको (Used)</div>
              <div className="text-lg font-black text-emerald-700 font-mono mt-0.5">
                {toNepaliNumber(summaryTotals.totalUsedDoses)} <span className="text-[10px]">Doses</span>
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-rose-200 shadow-2xs">
              <div className="text-[11px] font-bold text-rose-700 font-nepali">खेर गएको (Wastage)</div>
              <div className="text-lg font-black text-rose-600 font-mono mt-0.5">
                {toNepaliNumber(summaryTotals.totalWastageDoses)} <span className="text-[10px]">Doses</span>
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
              <div className="text-[11px] font-bold text-amber-700 font-nepali">खेर प्रतिशत (Wastage %)</div>
              <div className="text-lg font-black text-amber-700 font-mono mt-0.5">
                {summaryTotals.wastagePercent.toFixed(1)}%
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-indigo-200 shadow-2xs">
              <div className="text-[11px] font-bold text-indigo-700 font-nepali">फिर्ता भएको (Returned)</div>
              <div className="text-lg font-black text-indigo-700 font-mono mt-0.5">
                {toNepaliNumber(summaryTotals.totalReturnedDoses)} <span className="text-[10px]">Doses</span>
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-purple-200 shadow-2xs">
              <div className="text-[11px] font-bold text-purple-700 font-nepali">खोलिएको भायल</div>
              <div className="text-lg font-black text-purple-700 font-mono mt-0.5">
                {toNepaliNumber(summaryTotals.totalOpenedVials)} <span className="text-[10px]">Vials</span>
              </div>
            </div>
          </div>

          {/* Grouped Session Cards */}
          <div className="space-y-4">
            {visibleSessionGroups.map((grp) => (
              <div
                key={grp.groupKey}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                {/* Per-session Header */}
                <div className="bg-gradient-to-r from-indigo-50 via-slate-50 to-blue-50 px-4 py-3 border-b border-indigo-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-800">
                    <span className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-indigo-200 text-indigo-700 font-mono">
                      <Calendar size={13} /> {grp.sessionDateBs}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-nepali">
                      <MapPin size={14} className="text-indigo-500" /> {grp.sessionCenterName}
                    </span>
                    <span className="inline-flex items-center gap-1 bg-indigo-600 text-white px-2.5 py-0.5 rounded-md font-nepali text-[11px]">
                      {grp.sessionTitle}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold font-nepali">
                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md">
                      प्रयोग: <strong className="font-mono">{toNepaliNumber(grp.totalUsedDoses)}</strong> डोज
                    </span>
                    <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-md">
                      खेर: <strong className="font-mono">{toNepaliNumber(grp.totalWastageDoses)}</strong> डोज ({grp.wastagePercent.toFixed(1)}%)
                    </span>
                    <span className="bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-md">
                      फिर्ता: <strong className="font-mono">{toNepaliNumber(grp.totalReturnedDoses)}</strong> डोज
                    </span>
                    <span className="bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-md">
                      भायल: <strong className="font-mono">{toNepaliNumber(grp.totalOpenedVials)}</strong>
                    </span>
                  </div>
                </div>

                {/* Session Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-2.5">खोप (Vaccine)</th>
                        <th className="px-3 py-2.5">ब्याच नं</th>
                        <th className="px-3 py-2.5 text-center">VVM</th>
                        <th className="px-3 py-2.5 text-center">एकाइ</th>
                        <th className="px-3 py-2.5 text-center">प्राप्त (डोज)</th>
                        <th className="px-3 py-2.5 text-center">प्रयोग (डोज)</th>
                        <th className="px-3 py-2.5 text-center">खेर (डोज)</th>
                        <th className="px-3 py-2.5 text-center">फिर्ता (डोज)</th>
                        <th className="px-3 py-2.5 text-center">खोलिएको भायल</th>
                        <th className="px-3 py-2.5">खोपकर्ता / प्रविष्टि</th>
                        <th className="px-4 py-2.5">कैफियत</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {grp.rows.map((r) => {
                        const vvm = Number(r.vvmStage);
                        const isHighVvm = vvm === 3 || vvm === 4;
                        const isVial = (r.unitType || '').toUpperCase() === 'VIAL';
                        const updatedDisplay = formatTimestampDisplay(
                          r.lastModifiedMillis || r.recordedAtMillis,
                          r.updatedAt
                        );

                        return (
                          <tr key={r.usageId} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-4 py-2.5">
                              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                                <Syringe size={13} className="text-indigo-500 shrink-0" />
                                <span>{r.vaccineName || r.vaccineCode}</span>
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                {r.vaccineCode} → {r.mappedVaccineKey}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-mono font-semibold text-slate-700">
                              {r.batchNumber || '-'}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                  isHighVvm
                                    ? 'bg-rose-100 text-rose-700 border-rose-300 font-black'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {isHighVvm && <ShieldAlert size={11} />}
                                Stage {r.vvmStage ?? '-'}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span className="font-mono font-bold text-slate-600">
                                {r.unitType || 'DOSE'}
                              </span>
                              {r.dosesPerVial ? (
                                <div className="text-[10px] text-slate-400">
                                  ({r.dosesPerVial} डोज/भायल)
                                </div>
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-700">
                              {toNepaliNumber(r.receivedDoses)}
                              {isVial && (
                                <div className="text-[9px] text-slate-400">
                                  ({r.receivedQty ?? 0} भायल)
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono font-black text-emerald-700">
                              {toNepaliNumber(r.usedDoses)}
                              {isVial && (
                                <div className="text-[9px] text-slate-400 font-normal">
                                  ({r.usedQty ?? 0} भायल)
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono font-bold text-rose-600">
                              {toNepaliNumber(r.wastageDoses)}
                              {isVial && (
                                <div className="text-[9px] text-slate-400 font-normal">
                                  ({r.wastageQty ?? 0} भायल)
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono font-bold text-blue-600">
                              {toNepaliNumber(r.returnedDoses)}
                              {isVial && (
                                <div className="text-[9px] text-slate-400 font-normal">
                                  ({r.returnedQty ?? 0} भायल)
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono font-bold text-purple-700">
                              {toNepaliNumber(r.openedVials)}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-slate-700 flex items-center gap-1">
                                <User size={11} className="text-slate-400" />
                                <span>{r.vaccinatorName || '-'}</span>
                              </div>
                              {(r.enteredByName || updatedDisplay) && (
                                <div className="text-[10px] text-slate-400 mt-0.5 flex flex-col">
                                  {r.enteredByName && <span>प्रविष्टि: {r.enteredByName}</span>}
                                  {updatedDisplay && (
                                    <span className="inline-flex items-center gap-0.5">
                                      <Clock size={9} /> {updatedDisplay}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600 font-nepali max-w-[200px]">
                              {r.remarks || '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination Controls */}
          {filteredRows.length > 50 && (
            <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-nepali">
              <div className="flex items-center gap-2 text-slate-600 font-semibold">
                <span>
                  देखाएको: {toNepaliNumber((currentPage - 1) * pageSize + 1)} –{' '}
                  {toNepaliNumber(Math.min(currentPage * pageSize, filteredRows.length))} / जम्मा{' '}
                  {toNepaliNumber(filteredRows.length)} रेकर्ड
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-bold"
                >
                  <option value={50}>५० / पेज</option>
                  <option value={100}>१०० / पेज</option>
                  <option value={200}>२०० / पेज</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 font-bold flex items-center gap-1"
                >
                  <ChevronLeft size={14} /> अघिल्लो
                </button>
                <span className="font-mono font-bold text-slate-700">
                  {toNepaliNumber(currentPage)} / {toNepaliNumber(totalPages)}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 font-bold flex items-center gap-1"
                >
                  अर्को <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Bottom Per-Vaccine & Month Totals Summary */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <h4 className="font-bold text-slate-800 font-nepali text-base flex items-center gap-2">
                <Syringe size={18} className="text-indigo-600" />
                {filterMonth === 'all' ? 'फिल्टर अनुसार' : `${filterMonth} महिनाको`} खोपगत कुल सारांश (Per-Vaccine Totals — डोजमा)
              </h4>
              <span className="text-[11px] text-slate-500 font-nepali flex items-center gap-1">
                <Info size={13} className="text-indigo-500" />
                VIAL एकाइलाई dosesPerVial ले गुणन गरी डोजमा जोडिएको छ।
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b">
                  <tr>
                    <th className="px-4 py-2.5">खोप वर्ग</th>
                    <th className="px-3 py-2.5 text-center">प्राप्त (डोज)</th>
                    <th className="px-3 py-2.5 text-center">प्रयोग (डोज)</th>
                    <th className="px-3 py-2.5 text-center">खेर (डोज)</th>
                    <th className="px-3 py-2.5 text-center">जम्मा खर्च (प्रयोग + खेर)</th>
                    <th className="px-3 py-2.5 text-center">फिर्ता (डोज)</th>
                    <th className="px-3 py-2.5 text-center">खोलिएको भायल</th>
                    <th className="px-3 py-2.5 text-center">खेर %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summaryTotals.perVaccineList.map((v) => (
                    <tr key={v.vaccineKey} className="hover:bg-indigo-50/20">
                      <td className="px-4 py-2 font-bold text-slate-700 font-nepali">{v.label}</td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-slate-700">
                        {toNepaliNumber(v.receivedDoses)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-emerald-700">
                        {toNepaliNumber(v.usedDoses)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-rose-600">
                        {toNepaliNumber(v.wastageDoses)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-black text-indigo-700">
                        {toNepaliNumber(v.totalExpenseDoses)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-blue-600">
                        {toNepaliNumber(v.returnedDoses)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-purple-700">
                        {toNepaliNumber(v.openedVials)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-amber-700">
                        {v.wastagePercent.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100/80 font-black text-slate-800 border-t-2 border-slate-200">
                    <td className="px-4 py-2.5 font-nepali">कुल जम्मा (Total)</td>
                    <td className="px-3 py-2.5 text-center font-mono">{toNepaliNumber(summaryTotals.totalReceivedDoses)}</td>
                    <td className="px-3 py-2.5 text-center font-mono text-emerald-700">
                      {toNepaliNumber(summaryTotals.totalUsedDoses)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-rose-600">
                      {toNepaliNumber(summaryTotals.totalWastageDoses)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-indigo-700">
                      {toNepaliNumber(summaryTotals.totalUsedDoses + summaryTotals.totalWastageDoses)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-blue-600">
                      {toNepaliNumber(summaryTotals.totalReturnedDoses)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-purple-700">
                      {toNepaliNumber(summaryTotals.totalOpenedVials)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-amber-700">
                      {summaryTotals.wastagePercent.toFixed(1)}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Expense Comparison Modal (Non-auto-saving helper) */}
      {showCompareModal && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCompareModal(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-amber-600 to-orange-600 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base font-nepali flex items-center gap-2">
                  <ArrowRightLeft size={18} />
                  सेसन खर्च र मासिक खर्च तुलना ({filterMonth === 'all' ? 'सबै महिना' : `${filterMonth} महिना`})
                </h3>
                <p className="text-[11px] text-amber-100 font-nepali mt-0.5">
                  सेसन लेजरबाट गणना गरिएको खर्च (प्रयोग + खेर डोज) र मासिक रेकर्डमा प्रविष्ट खर्च बीचको तुलना। (स्वतः सुरक्षित हुँदैन)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCompareModal(false)}
                className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {filterMonth === 'all' && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-xl text-xs font-nepali flex items-center gap-2">
                  <Info size={16} className="shrink-0" />
                  <span>
                    मासिक खर्चसँग ठ्याक्कै तुलना गर्न माथि फिल्टरबाट कुनै एक महिना (जस्तै: साउन, भदौ) छनोट गर्नुहोस्।
                  </span>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border border-slate-200 rounded-xl overflow-hidden">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b">
                    <tr>
                      <th className="px-3 py-2.5">खोप</th>
                      <th className="px-3 py-2.5 text-center">प्रयोग (डोज)</th>
                      <th className="px-3 py-2.5 text-center">खेर (डोज)</th>
                      <th className="px-3 py-2.5 text-center bg-indigo-50/70 text-indigo-800">
                        सेसन गणना खर्च (प्रयोग+खेर)
                      </th>
                      {filterMonth !== 'all' && (
                        <>
                          <th className="px-3 py-2.5 text-center">प्रविष्ट मासिक खर्च</th>
                          <th className="px-3 py-2.5 text-center">फरक (Diff)</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {comparisonRows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-bold text-slate-700 font-nepali">{row.label}</td>
                        <td className="px-3 py-2 text-center font-mono text-emerald-700 font-bold">
                          {toNepaliNumber(row.usedDoses)}
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-rose-600 font-bold">
                          {toNepaliNumber(row.wastageDoses)}
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-black text-indigo-700 bg-indigo-50/40">
                          {toNepaliNumber(row.computedExpense)}
                        </td>
                        {filterMonth !== 'all' && (
                          <>
                            <td className="px-3 py-2 text-center font-mono font-bold text-slate-700">
                              {toNepaliNumber(row.enteredMonthlyExpense)}
                            </td>
                            <td
                              className={`px-3 py-2 text-center font-mono font-black ${
                                row.diff === 0 ? 'text-emerald-600' : 'text-amber-600'
                              }`}
                            >
                              {row.diff > 0 ? `+${toNepaliNumber(row.diff)}` : toNepaliNumber(row.diff)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 font-nepali">
                * डेटाबेसमा स्वतः सेभ (Auto-save) हुँदैन; मासिक फारममा सारेपछि आफैं सुरक्षित गर्नुपर्छ।
              </span>
              <div className="flex items-center gap-2">
                {filterMonth !== 'all' && onPrefillMonthlyExpenses && (
                  <button
                    type="button"
                    onClick={() => {
                      const map: Record<string, number> = {};
                      comparisonRows.forEach((r) => {
                        map[r.key] = r.computedExpense;
                      });
                      onPrefillMonthlyExpenses(filterMonth, map);
                      setShowCompareModal(false);
                    }}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold font-nepali cursor-pointer"
                  >
                    मासिक फारममा सार्नुहोस् (No Auto-Save)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCompareModal(false)}
                  className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold font-nepali cursor-pointer"
                >
                  बन्द गर्नुहोस्
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
