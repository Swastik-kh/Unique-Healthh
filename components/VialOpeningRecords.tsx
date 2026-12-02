import React, { useState, useEffect, useMemo } from 'react';
import {
  FlaskConical,
  Calendar,
  Clock,
  MapPin,
  Syringe,
  User,
  Search,
  Printer,
  Download,
  RotateCcw,
  AlertCircle,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Timer,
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
  VialOpeningRecordItem,
  normalizeFiscalYear,
  areFiscalYearsEqual,
  normalizeBsDate,
  getMonthFromBsDate,
  mapVaccineCodeToMonthlyKey,
  buildCsvWithBom,
  downloadCsvFile,
} from '../lib/vaccineInventoryUtils';

interface VialOpeningRecordsProps {
  currentFiscalYear: string;
  activeOrgName: string;
  generalSettings: OrganizationSettings;
}

interface EnrichedVialRecord extends VialOpeningRecordItem {
  normalizedDateBs: string;
  monthName: string | null;
  mappedVaccineKey: string;
  totalDoses: number;
}

const getStatusBadgeProps = (status?: string) => {
  const s = (status || '').trim().toUpperCase();
  if (s === 'OPEN') {
    return {
      label: 'खुला (OPEN)',
      className: 'bg-blue-50 text-blue-700 border-blue-200',
      icon: <Timer size={11} />,
    };
  }
  if (s === 'USED_UP') {
    return {
      label: 'प्रयोग सकियो (USED UP)',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      icon: <CheckCircle2 size={11} />,
    };
  }
  if (s === 'DISCARDED') {
    return {
      label: 'नष्ट गरिएको (DISCARDED)',
      className: 'bg-rose-50 text-rose-700 border-rose-200',
      icon: <XCircle size={11} />,
    };
  }
  return {
    label: status || '-',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: null,
  };
};

export const VialOpeningRecords: React.FC<VialOpeningRecordsProps> = ({
  currentFiscalYear,
  activeOrgName,
  generalSettings,
}) => {
  const [rawRecords, setRawRecords] = useState<VialOpeningRecordItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  // Filters
  const [filterFy, setFilterFy] = useState<string>(currentFiscalYear);
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [filterVaccine, setFilterVaccine] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterCenter, setFilterCenter] = useState<string>('all');
  const [batchSearch, setBatchSearch] = useState<string>('');

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(100);

  useEffect(() => {
    setFilterFy(currentFiscalYear);
  }, [currentFiscalYear]);

  // Read-only Firebase listener
  useEffect(() => {
    if (!activeOrgName || activeOrgName === 'All') {
      setRawRecords([]);
      setIsLoading(false);
      setPermissionError(
        activeOrgName === 'All'
          ? 'कृपया भायल खोल्ने रेकर्ड हेर्न कुनै एक संस्था (Health Facility) छनोट गर्नुहोस्।'
          : 'संस्थाको नाम उपलब्ध छैन।'
      );
      return;
    }

    setIsLoading(true);
    setPermissionError(null);
    const encodedOrg = sanitizeOrgName(activeOrgName);
    const vialRef = ref(db, `orgData/${encodedOrg}/vialOpeningRecords`);

    const unsubscribe = onValue(
      vialRef,
      (snapshot) => {
        const val = snapshot.val();
        if (val && typeof val === 'object') {
          const list: VialOpeningRecordItem[] = Object.entries(val).map(([key, item]: [string, any]) => ({
            ...item,
            recordId: item?.recordId || key,
          }));
          setRawRecords(list);
        } else {
          setRawRecords([]);
        }
        setIsLoading(false);
        setPermissionError(null);
      },
      (error: any) => {
        console.error('Error loading vialOpeningRecords:', error);
        const msg =
          error?.code === 'PERMISSION_DENIED' || String(error?.message || '').toLowerCase().includes('permission')
            ? `Firebase अनुमति त्रुटि (Permission Denied): orgData/${encodedOrg}/vialOpeningRecords पढ्ने अनुमति छैन। कृपया Firebase Database Rules जाँच गर्नुहोस्।`
            : `भायल खोल्ने रेकर्ड लोड गर्दा त्रुटि भयो: ${error?.message || 'Unknown error'}`;
        setPermissionError(msg);
        setRawRecords([]);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [activeOrgName]);

  const enrichedRecords = useMemo<EnrichedVialRecord[]>(() => {
    return rawRecords.map((r) => {
      const normalizedDateBs = normalizeBsDate(r.openedDateBs);
      const monthName = getMonthFromBsDate(normalizedDateBs || r.openedDateBs);
      const mappedVaccineKey = mapVaccineCodeToMonthlyKey(r.vaccineCode, r.vaccineName);
      const vials = Number(r.vialsOpened) || 0;
      const dpv = Number(r.dosesPerVial) || 0;
      return {
        ...r,
        normalizedDateBs,
        monthName,
        mappedVaccineKey,
        totalDoses: vials * dpv,
      };
    });
  }, [rawRecords]);

  const centerOptions = useMemo(() => {
    const set = new Set<string>(generalSettings?.vaccinationCenters || []);
    enrichedRecords.forEach((r) => {
      if (r.sessionCenterName) set.add(r.sessionCenterName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRecords, generalSettings?.vaccinationCenters]);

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

  const filteredRecords = useMemo<EnrichedVialRecord[]>(() => {
    const normFrom = normalizeBsDate(dateFrom);
    const normTo = normalizeBsDate(dateTo);
    const searchLower = batchSearch.trim().toLowerCase();

    return enrichedRecords
      .filter((r) => {
        if (filterFy !== 'all' && !areFiscalYearsEqual(r.fiscalYear, filterFy)) {
          return false;
        }
        if (filterMonth !== 'all' && r.monthName !== filterMonth) {
          return false;
        }
        if (normFrom && (!r.normalizedDateBs || r.normalizedDateBs < normFrom)) {
          return false;
        }
        if (normTo && (!r.normalizedDateBs || r.normalizedDateBs > normTo)) {
          return false;
        }
        if (filterVaccine !== 'all' && r.mappedVaccineKey !== filterVaccine) {
          return false;
        }
        if (filterStatus !== 'all' && (r.status || '').toUpperCase() !== filterStatus) {
          return false;
        }
        if (filterCenter !== 'all' && (r.sessionCenterName || '').trim() !== filterCenter) {
          return false;
        }
        if (searchLower) {
          const hay = [
            r.batchNumber || '',
            r.vaccineName || '',
            r.vaccineCode || '',
            r.vaccinatorName || '',
            r.remarks || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = (b.normalizedDateBs || '').localeCompare(a.normalizedDateBs || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.openedAtMillis || b.lastModifiedMillis || 0) - (a.openedAtMillis || a.lastModifiedMillis || 0);
      });
  }, [
    enrichedRecords,
    filterFy,
    filterMonth,
    dateFrom,
    dateTo,
    filterVaccine,
    filterStatus,
    filterCenter,
    batchSearch,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterFy, filterMonth, dateFrom, dateTo, filterVaccine, filterStatus, filterCenter, batchSearch, pageSize]);

  const summary = useMemo(() => {
    let totalVialsOpened = 0;
    let totalDoses = 0;
    let openCount = 0;
    let usedUpCount = 0;
    let discardedCount = 0;
    let vvmWarningCount = 0;

    filteredRecords.forEach((r) => {
      totalVialsOpened += Number(r.vialsOpened) || 0;
      totalDoses += r.totalDoses;
      const st = (r.status || '').toUpperCase();
      if (st === 'OPEN') openCount += 1;
      else if (st === 'USED_UP') usedUpCount += 1;
      else if (st === 'DISCARDED') discardedCount += 1;

      const vvm = Number(r.vvmStage);
      if (vvm === 3 || vvm === 4) vvmWarningCount += 1;
    });

    return {
      totalRecords: filteredRecords.length,
      totalVialsOpened,
      totalDoses,
      openCount,
      usedUpCount,
      discardedCount,
      vvmWarningCount,
    };
  }, [filteredRecords]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage, pageSize]);

  const handleResetFilters = () => {
    setFilterFy(currentFiscalYear);
    setFilterMonth('all');
    setDateFrom('');
    setDateTo('');
    setFilterVaccine('all');
    setFilterStatus('all');
    setFilterCenter('all');
    setBatchSearch('');
  };

  const handleExportCsv = () => {
    const headers = [
      'क्र.सं.',
      'खोलेको मिति (BS)',
      'खोलेको समय',
      'महिना',
      'खोप नाम',
      'खोप कोड',
      'ब्याच नं',
      'VVM चरण',
      'खोलिएको भायल',
      'प्रति भायल डोज',
      'जम्मा डोज',
      'खोप केन्द्र',
      'स्थिति (Status)',
      'बन्द समय',
      'MDVP नीति नोट',
      'खोपकर्ता',
      'कैफियत',
    ];

    const rows = filteredRecords.map((r, idx) => [
      idx + 1,
      r.normalizedDateBs || r.openedDateBs || '',
      r.openedTime || '',
      r.monthName || '',
      r.vaccineName || '',
      r.vaccineCode || '',
      r.batchNumber || '',
      r.vvmStage ?? '',
      r.vialsOpened ?? 0,
      r.dosesPerVial ?? 0,
      r.totalDoses,
      r.sessionCenterName || '',
      r.status || '',
      r.closedTime || '',
      r.mdvpPolicyNote || '',
      r.vaccinatorName || '',
      r.remarks || '',
    ]);

    const csv = buildCsvWithBom(headers, rows);
    const fyTag = normalizeFiscalYear(filterFy === 'all' ? 'All' : filterFy);
    const monthTag = filterMonth === 'all' ? 'AllMonths' : filterMonth;
    downloadCsvFile(`Vial_Opening_Records_${fyTag}_${monthTag}.csv`, csv);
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

    const rowsHtml = filteredRecords
      .map((r, idx) => {
        const vvm = Number(r.vvmStage);
        const vvmStyle =
          vvm === 3 || vvm === 4
            ? 'color:#b91c1c;font-weight:bold;background:#fee2e2;padding:1px 5px;border-radius:4px;'
            : 'color:#047857;font-weight:bold;background:#d1fae5;padding:1px 5px;border-radius:4px;';
        return `
          <tr>
            <td class="text-center">${toNepaliNumber(idx + 1)}</td>
            <td class="text-center font-mono">${r.normalizedDateBs || r.openedDateBs || '-'}<br/><span style="font-size:10px;color:#64748b;">${r.openedTime || ''}</span></td>
            <td><strong>${r.vaccineName || r.vaccineCode}</strong></td>
            <td class="text-center font-mono">${r.batchNumber || '-'}</td>
            <td class="text-center"><span style="${vvmStyle}">Stage ${r.vvmStage ?? '-'}</span></td>
            <td class="text-center font-mono font-bold">${toNepaliNumber(r.vialsOpened ?? 0)}</td>
            <td class="text-center font-mono">${toNepaliNumber(r.dosesPerVial ?? 0)}</td>
            <td>${r.sessionCenterName || '-'}</td>
            <td class="text-center font-bold">${r.status || '-'}</td>
            <td class="text-center font-mono">${r.closedTime || '-'}</td>
            <td>${r.vaccinatorName || '-'}</td>
            <td>${r.mdvpPolicyNote ? `${r.mdvpPolicyNote} ` : ''}${r.remarks || ''}</td>
          </tr>
        `;
      })
      .join('');

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>भायल खोल्ने रेकर्ड (VVM / Vial Opening Records)</title>
        <link href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
          @page { margin: 10mm; size: A4 landscape; }
          body { font-family: 'Mukta', sans-serif; color: #0f172a; padding: 12px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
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
          <div style="font-size:14px;font-weight:bold;color:#4f46e5;">भायल खोल्ने तथा VVM रेकर्ड (Vial Opening Records - Read Only)</div>
          <div style="font-size:11px;color:#475569;margin-top:4px;">
            आ.व.: ${filterFy === 'all' ? 'सबै' : filterFy} | महिना: ${filterMonth === 'all' ? 'सबै' : filterMonth}
            ${filterCenter !== 'all' ? ` | केन्द्र: ${filterCenter}` : ''}
            ${filterStatus !== 'all' ? ` | स्थिति: ${filterStatus}` : ''}
            | जम्मा भायल खोलिएको: ${toNepaliNumber(summary.totalVialsOpened)}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>क्र.सं.</th>
              <th>मिति / समय</th>
              <th>खोप</th>
              <th>ब्याच नं</th>
              <th>VVM</th>
              <th>खोलिएको भायल</th>
              <th>डोज/भायल</th>
              <th>खोप केन्द्र</th>
              <th>स्थिति</th>
              <th>बन्द समय</th>
              <th>खोपकर्ता</th>
              <th>MDVP नोट / कैफियत</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="12" class="text-center">कुनै रेकर्ड फेला परेन।</td></tr>'}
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

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header & Actions */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-bold text-slate-800 font-nepali flex items-center gap-2 text-lg">
              <FlaskConical className="text-indigo-600" size={22} />
              भायल खोल्ने रेकर्ड (VVM & Vial Opening Records)
              <span className="text-[11px] bg-slate-100 text-slate-600 px-2.5 py-0.5 rounded-full font-bold">
                Read-Only
              </span>
            </h3>
            <p className="text-xs text-slate-500 font-nepali">
              खोप भायल खोलिएको मिति/समय, VVM अवस्था (Stage 1–4), MDVP नीति नोट र भायलको हालको स्थिति (OPEN / USED_UP / DISCARDED)।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRecords.length === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold font-nepali transition-all shadow-xs cursor-pointer"
            >
              <Download size={15} /> Excel / CSV निर्यात
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredRecords.length === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold font-nepali transition-all shadow-xs cursor-pointer"
            >
              <Printer size={15} /> प्रिन्ट गर्नुहोस्
            </button>
          </div>
        </div>

        {/* Filters */}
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
            <label className="block text-[11px] font-bold text-slate-600 font-nepali mb-1">स्थिति (Status)</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="all">सबै स्थिति</option>
              <option value="OPEN">OPEN (खुला)</option>
              <option value="USED_UP">USED_UP (प्रयोग सकियो)</option>
              <option value="DISCARDED">DISCARDED (नष्ट गरिएको)</option>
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
                  placeholder="ब्याच नं वा खोपकर्ता..."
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

      {isLoading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
          <Loader2 className="animate-spin text-indigo-600 mx-auto" size={28} />
          <p className="text-sm font-bold text-slate-500 font-nepali">भायल खोल्ने रेकर्ड लोड हुँदैछ...</p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
          <FlaskConical className="text-slate-300 mx-auto" size={36} />
          <p className="text-base font-bold text-slate-600 font-nepali">
            छानिएको फिल्टर अनुसार कुनै भायल खोल्ने (VVM) रेकर्ड फेला परेन।
          </p>
        </div>
      ) : (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 font-nepali">जम्मा भायल खोलिएको</div>
              <div className="text-lg font-black text-slate-800 font-mono mt-0.5">
                {toNepaliNumber(summary.totalVialsOpened)} <span className="text-[10px]">Vials</span>
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-indigo-200 shadow-2xs">
              <div className="text-[11px] font-bold text-indigo-700 font-nepali">कुल डोज क्षमता</div>
              <div className="text-lg font-black text-indigo-700 font-mono mt-0.5">
                {toNepaliNumber(summary.totalDoses)} <span className="text-[10px]">Doses</span>
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-blue-200 shadow-2xs">
              <div className="text-[11px] font-bold text-blue-700 font-nepali">OPEN</div>
              <div className="text-lg font-black text-blue-700 font-mono mt-0.5">
                {toNepaliNumber(summary.openCount)}
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
              <div className="text-[11px] font-bold text-emerald-700 font-nepali">USED UP</div>
              <div className="text-lg font-black text-emerald-700 font-mono mt-0.5">
                {toNepaliNumber(summary.usedUpCount)}
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-rose-200 shadow-2xs">
              <div className="text-[11px] font-bold text-rose-700 font-nepali">DISCARDED</div>
              <div className="text-lg font-black text-rose-600 font-mono mt-0.5">
                {toNepaliNumber(summary.discardedCount)}
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-red-300 shadow-2xs">
              <div className="text-[11px] font-bold text-red-700 font-nepali">VVM Stage 3/4 चेतावनी</div>
              <div className="text-lg font-black text-red-600 font-mono mt-0.5">
                {toNepaliNumber(summary.vvmWarningCount)}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">मिति र समय (Opened)</th>
                    <th className="px-3 py-3">खोप (Vaccine)</th>
                    <th className="px-3 py-3">ब्याच नं</th>
                    <th className="px-3 py-3 text-center">VVM चरण</th>
                    <th className="px-3 py-3 text-center">खोलिएको भायल</th>
                    <th className="px-3 py-3 text-center">डोज / भायल</th>
                    <th className="px-3 py-3">खोप केन्द्र</th>
                    <th className="px-3 py-3 text-center">स्थिति (Status)</th>
                    <th className="px-3 py-3">बन्द समय / MDVP नोट</th>
                    <th className="px-3 py-3">खोपकर्ता</th>
                    <th className="px-4 py-3">कैफियत</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedRecords.map((r) => {
                    const vvm = Number(r.vvmStage);
                    const isHighVvm = vvm === 3 || vvm === 4;
                    const statusProps = getStatusBadgeProps(r.status);

                    return (
                      <tr key={r.recordId} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-800 flex items-center gap-1">
                            <Calendar size={12} className="text-indigo-500" />
                            <span>{r.normalizedDateBs || r.openedDateBs || '-'}</span>
                          </div>
                          {r.openedTime && (
                            <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1 mt-0.5">
                              <Clock size={11} className="text-slate-400" />
                              <span>{r.openedTime}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-800 flex items-center gap-1.5">
                            <Syringe size={13} className="text-indigo-500 shrink-0" />
                            <span>{r.vaccineName || r.vaccineCode}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            {r.vaccineCode} ({r.mappedVaccineKey})
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-slate-700">
                          {r.batchNumber || '-'}
                        </td>
                        <td className="px-3 py-3 text-center">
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
                        <td className="px-3 py-3 text-center font-mono font-black text-indigo-700">
                          {toNepaliNumber(r.vialsOpened ?? 0)}
                        </td>
                        <td className="px-3 py-3 text-center font-mono font-semibold text-slate-700">
                          {toNepaliNumber(r.dosesPerVial ?? 0)}
                          <div className="text-[10px] text-slate-400">
                            (कुल: {toNepaliNumber(r.totalDoses)} डोज)
                          </div>
                        </td>
                        <td className="px-3 py-3 font-nepali font-semibold text-slate-700">
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={12} className="text-indigo-500 shrink-0" />
                            {r.sessionCenterName || '-'}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusProps.className}`}
                          >
                            {statusProps.icon}
                            {statusProps.label}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono font-semibold text-slate-700">
                            {r.closedTime || '-'}
                          </div>
                          {r.mdvpPolicyNote && (
                            <div className="text-[10px] text-amber-700 bg-amber-50 border border-amber-100 rounded px-1.5 py-0.5 mt-0.5 font-nepali">
                              {r.mdvpPolicyNote}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                            <User size={11} className="text-slate-400" />
                            {r.vaccinatorName || '-'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-nepali max-w-[200px]">
                          {r.remarks || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {filteredRecords.length > 50 && (
            <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-nepali">
              <div className="flex items-center gap-2 text-slate-600 font-semibold">
                <span>
                  देखाएको: {toNepaliNumber((currentPage - 1) * pageSize + 1)} –{' '}
                  {toNepaliNumber(Math.min(currentPage * pageSize, filteredRecords.length))} / जम्मा{' '}
                  {toNepaliNumber(filteredRecords.length)} रेकर्ड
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
        </>
      )}
    </div>
  );
};
