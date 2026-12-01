
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Save, RotateCcw, Baby, Calendar, CalendarDays, FileDigit, User as UserIcon, Phone, MapPin, Plus, Edit, Trash2, Search, UsersRound, Weight, Droplets, CheckCircle2, AlertTriangle, Info, Code, CalendarClock, MapPinned, X, ShieldCheck, Activity, Award, UserPlus, TrendingUp, Syringe, Printer, Clock, FileText, RefreshCw } from 'lucide-react';
import { Input } from './Input';
import { Select } from './Select';
import { NepaliDatePicker } from './NepaliDatePicker';
import { Option, OrganizationSettings, User } from '../types/coreTypes';
import { ChildImmunizationRecord, ChildImmunizationVaccine, getChildDisplayName, hasAssignedName } from '../types/healthTypes';
import { matchRegNo } from './nepaliUtils';
// @ts-ignore
import NepaliDate from 'nepali-date-converter';

interface ChildImmunizationRegistrationProps {
  currentFiscalYear: string;
  records: ChildImmunizationRecord[];
  generalSettings: OrganizationSettings;
  onAddRecord: (record: ChildImmunizationRecord) => void;
  onUpdateRecord: (record: ChildImmunizationRecord) => void;
  onDeleteRecord: (recordId: string) => void;
  onUpdateGeneralSettings?: (settings: OrganizationSettings) => void;
  currentUser?: User | null;
}

const genderOptions: Option[] = [
  { id: 'male', value: 'Male', label: 'पुरुष (Male)' },
  { id: 'female', value: 'Female', label: 'महिला (Female)' },
  { id: 'other', value: 'Other', label: 'अन्य (Other)' },
];

const jatCodeOptions: Option[] = [
  { id: '01', value: '01', label: '०१' },
  { id: '02', value: '02', label: '०२' },
  { id: '03', value: '03', label: '०३' },
  { id: '04', value: '04', label: '०४' },
  { id: '05', value: '05', label: '०५' },
  { id: '06', value: '06', label: '०६' },
];

export const NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE = [
    { name: 'BCG (जन्ममा)', relativeDays: 0, relativeMonths: 0, base: 'dob', cluster: 'जन्ममा' },
    { name: 'DPT-HepB-Hib-1 (६ हप्ता)', relativeDays: 42, base: 'dob', cluster: '६ हप्ता' },
    { name: 'OPV-1 (६ हप्ता)', relativeDays: 42, base: 'dob', cluster: '६ हप्ता' },
    { name: 'PCV-1 (६ हप्ता)', relativeDays: 42, base: 'dob', cluster: '६ हप्ता' },
    { name: 'Rota-1 (६ हप्ता)', relativeDays: 42, base: 'dob', cluster: '६ हप्ता' },
    { name: 'DPT-HepB-Hib-2 (१० हप्ता)', relativeDays: 28, base: 'DPT-HepB-Hib-1 (६ हप्ता)', cluster: '१० हप्ता' },
    { name: 'OPV-2 (१० हप्ता)', relativeDays: 28, base: 'OPV-1 (६ हप्ता)', cluster: '१० हप्ता' },
    { name: 'Rota-2 (१० हप्ता)', relativeDays: 28, base: 'Rota-1 (६ हप्ता)', cluster: '१० हप्ता' },
    { name: 'PCV-2 (१० हप्ता)', relativeDays: 28, base: 'PCV-1 (६ हप्ता)', cluster: '१० हप्ता' },
    { name: 'FIPV-1 (१४ हप्ता)', relativeDays: 28, base: 'DPT-HepB-Hib-2 (१० हप्ता)', cluster: '१४ हप्ता' },
    { name: 'DPT-HepB-Hib-3 (१४ हप्ता)', relativeDays: 28, base: 'DPT-HepB-Hib-2 (१० हप्ता)', cluster: '१४ हप्ता' },
    { name: 'OPV-3 (१४ हप्ता)', relativeDays: 28, base: 'OPV-2 (१० हप्ता)', cluster: '१४ हप्ता' },
    { name: 'MR-1 (९ महिना)', relativeDays: 270, relativeMonths: 9, base: 'dob', cluster: '९ महिना' },
    { name: 'PCV-3 (९ महिना)', relativeDays: 270, relativeMonths: 9, base: 'dob', cluster: '९ महिना' }, 
    { name: 'FIPV-2 (९ महिना)', relativeDays: 270, relativeMonths: 9, base: 'dob', cluster: '९ महिना' }, 
    { name: 'JE (१२ महिना)', relativeDays: 365, relativeMonths: 12, base: 'dob', cluster: '१२ महिना' }, 
    { name: 'MR-2 (१५ महिना)', relativeDays: 456, relativeMonths: 15, base: 'dob', cluster: '१५ महिना' },
    { name: 'Typhoid (१५ महिना)', relativeDays: 456, relativeMonths: 15, base: 'dob', cluster: '१५ महिना' },
    { name: 'HPV (१४ वर्ष)', relativeDays: 5110, relativeYears: 14, base: 'dob', femaleOnly: true, cluster: '१४ वर्ष' }, 
];

export const isChildFullyImmunized = (record: ChildImmunizationRecord): boolean => {
  if (!record || !record.vaccines) return false;
  
  const requiredVaccines = NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.filter(v => !v.name.includes('HPV'));
  
  // A child is fully immunized if they have received all required vaccines (excluding HPV)
  const hasAllRequired = requiredVaccines.every(reqVax => {
    return record.vaccines.some(v => {
      if (v.status !== 'Given') return false;
      const nameLower = (v.name || '').toLowerCase();
      const reqLower = reqVax.name.toLowerCase();
      const normalize = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normalize(v.name) === normalize(reqVax.name)) return true;
      
      // Fallbacks
      if (reqLower.includes('bcg') && nameLower.includes('bcg')) return true;
      if (reqLower.includes('dpt-hepb-hib-1') && (
        nameLower.includes('dpt-hepb-hib-1') || 
        nameLower.includes('dpt 1') || 
        nameLower.includes('penta-1') || 
        nameLower.includes('penta 1') || 
        nameLower.includes('pentavalent-1') || 
        nameLower.includes('pentavalent 1')
      )) return true;
      if (reqLower.includes('opv-1') && (nameLower.includes('opv-1') || nameLower.includes('opv 1') || nameLower.includes('polio 1'))) return true;
      if (reqLower.includes('pcv-1') && (nameLower.includes('pcv-1') || nameLower.includes('pcv 1'))) return true;
      if (reqLower.includes('rota-1') && (
        nameLower.includes('rota-1') || 
        nameLower.includes('rota 1') || 
        nameLower.includes('rotavirus-1') || 
        nameLower.includes('rotavirus 1')
      )) return true;
      if (reqLower.includes('dpt-hepb-hib-2') && (
        nameLower.includes('dpt-hepb-hib-2') || 
        nameLower.includes('dpt 2') || 
        nameLower.includes('penta-2') || 
        nameLower.includes('penta 2') || 
        nameLower.includes('pentavalent-2') || 
        nameLower.includes('pentavalent 2')
      )) return true;
      if (reqLower.includes('opv-2') && (nameLower.includes('opv-2') || nameLower.includes('opv 2') || nameLower.includes('polio 2'))) return true;
      if (reqLower.includes('rota-2') && (
        nameLower.includes('rota-2') || 
        nameLower.includes('rota 2') || 
        nameLower.includes('rotavirus-2') || 
        nameLower.includes('rotavirus 2')
      )) return true;
      if (reqLower.includes('pcv-2') && (nameLower.includes('pcv-2') || nameLower.includes('pcv 2'))) return true;
      if (reqLower.includes('fipv-1') && (
        nameLower.includes('fipv-1') || 
        nameLower.includes('fipv 1') || 
        (nameLower.includes('fipv') && !nameLower.includes('2') && !nameLower.includes('२'))
      )) return true;
      if (reqLower.includes('dpt-hepb-hib-3') && (
        nameLower.includes('dpt-hepb-hib-3') || 
        nameLower.includes('dpt 3') || 
        nameLower.includes('penta-3') || 
        nameLower.includes('penta 3') || 
        nameLower.includes('pentavalent-3') || 
        nameLower.includes('pentavalent 3')
      )) return true;
      if (reqLower.includes('opv-3') && (nameLower.includes('opv-3') || nameLower.includes('opv 3') || nameLower.includes('polio 3'))) return true;
      if (reqLower.includes('mr-1') && (nameLower.includes('mr-1') || nameLower.includes('mr 1') || nameLower.includes('measles 1'))) return true;
      if (reqLower.includes('pcv-3') && (nameLower.includes('pcv-3') || nameLower.includes('pcv 3'))) return true;
      if (reqLower.includes('fipv-2') && (nameLower.includes('fipv-2') || nameLower.includes('fipv 2'))) return true;
      if (reqLower.includes('je') && (nameLower.includes('je') || nameLower.includes('जे.ई.') || nameLower.includes('japanese'))) return true;
      if (reqLower.includes('mr-2') && (nameLower.includes('mr-2') || nameLower.includes('mr 2') || nameLower.includes('measles 2'))) return true;
      if (reqLower.includes('typhoid') && (nameLower.includes('typhoid') || nameLower.includes('टाइफाइड') || nameLower.includes('tcv'))) return true;
      return false;
    });
  });

  // Fallback or shortcut: if they received MR-2 or Typhoid (given here, not elsewhere)
  const hasCompletionVax = record.vaccines.some(v => v.status === 'Given' && !v.vaccinatedElsewhere && (v.name.toLowerCase().includes('mr-2') || v.name.toLowerCase().includes('typhoid')));

  return hasAllRequired || hasCompletionVax;
};

const normalizeBsDate = (s?: string): string => {
  if (!s) return '';
  const ascii = s.replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));   // Nepali digits -> ASCII
  const parts = ascii.trim().split(/[-/.]/);                                // accept - / .
  if (parts.length !== 3) return ascii.trim();
  const [y, m, d] = parts.map(p => parseInt(p, 10));
  if ([y, m, d].some(n => Number.isNaN(n))) return ascii.trim();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

const parseDateLocal = (dateStr: string) => {
    if (!dateStr) return new Date();
    const parts = dateStr.split('-');
    if (parts.length === 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        if (!isNaN(y) && !isNaN(m) && !isNaN(d) && y >= 1943 && y <= 2034) {
            const dateObj = new Date(y, m, d, 12, 0, 0);
            if (!isNaN(dateObj.getTime())) {
                return dateObj;
            }
        }
    }
    const today = new Date();
    return (today.getFullYear() >= 1943 && today.getFullYear() <= 2034) ? today : new Date(2024, 0, 1, 12, 0, 0);
};

const toLocalISO = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const calculateImmunizationDate = (
    dobAd: string,
    relativeDays: number,
    baseName: string,
    allVaccines: ChildImmunizationVaccine[] = [],
    dobBs?: string,
    relativeMonths?: number,
    relativeYears?: number
): { bs: string; ad: string; } => {
    try {
        let actualBaseAdDate: Date;
        
        if (baseName === 'dob') {
            if (dobAd && dobAd.trim() !== '') {
                actualBaseAdDate = parseDateLocal(dobAd);
            } else if (dobBs && dobBs.trim() !== '') {
                try {
                    const nd = new NepaliDate(dobBs);
                    actualBaseAdDate = parseDateLocal(toLocalISO(nd.toJsDate()));
                } catch (e) {
                    return { bs: "N/A", ad: "N/A" };
                }
            } else {
                return { bs: "N/A", ad: "N/A" };
            }
        } else {
            const baseVaccine = allVaccines.find(v => v.name === baseName);
            if (baseVaccine && baseVaccine.status === 'Given') {
                if (baseVaccine.givenDateAd && baseVaccine.givenDateAd.trim() !== '') {
                    actualBaseAdDate = parseDateLocal(baseVaccine.givenDateAd);
                } else if (baseVaccine.givenDateBs && baseVaccine.givenDateBs.trim() !== '') {
                    try {
                        const nd = new NepaliDate(baseVaccine.givenDateBs);
                        actualBaseAdDate = parseDateLocal(toLocalISO(nd.toJsDate()));
                    } catch (e) {
                        return { bs: "N/A", ad: "N/A" };
                    }
                } else {
                    return { bs: "N/A", ad: "N/A" };
                }
            } else {
                return { bs: "N/A", ad: "N/A" };
            }
        }

        if (isNaN(actualBaseAdDate.getTime())) {
            return { bs: "N/A", ad: "N/A" };
        }

        // Exact month / year calculation for milestone vaccines based on DOB (9m, 12m JE, 15m MR-2/Typhoid, 14y HPV)
        if (baseName === 'dob') {
            let monthsToAdd: number | null = null;
            let yearsToAdd: number | null = null;

            if (typeof relativeMonths === 'number') {
                monthsToAdd = relativeMonths;
            } else if (typeof relativeYears === 'number') {
                yearsToAdd = relativeYears;
            } else if (relativeDays === 0) {
                monthsToAdd = 0;
            } else if (relativeDays >= 260 && relativeDays <= 280) { // 9 महिना (MR-1, PCV-3, FIPV-2)
                monthsToAdd = 9;
            } else if (relativeDays >= 355 && relativeDays <= 370) { // 12 महिना (JE)
                monthsToAdd = 12;
            } else if (relativeDays >= 440 && relativeDays <= 470) { // 15 महिना (MR-2, Typhoid)
                monthsToAdd = 15;
            } else if (relativeDays >= 5000) { // 14 वर्ष (HPV)
                yearsToAdd = 14;
            }

            if (monthsToAdd !== null || yearsToAdd !== null) {
                let currentDobBs = dobBs;
                if (!currentDobBs) {
                    try {
                        const baseNd = new NepaliDate(actualBaseAdDate);
                        currentDobBs = baseNd.format('YYYY-MM-DD');
                    } catch (e) {}
                }

                if (currentDobBs) {
                    const parts = currentDobBs.split('-').map(Number);
                    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
                        const y = parts[0];
                        const m = parts[1]; // 1-12
                        const d = parts[2];

                        let newYear = y;
                        let newMonth = m;

                        if (yearsToAdd !== null) {
                            newYear = y + yearsToAdd;
                        }

                        if (monthsToAdd !== null) {
                            const totalMonths = m + monthsToAdd;
                            const addedYears = Math.floor((totalMonths - 1) / 12);
                            newMonth = ((totalMonths - 1) % 12) + 1;
                            newYear = y + addedYears;
                        }

                        const targetNd = new NepaliDate(newYear, newMonth - 1, d);
                        const targetBs = targetNd.format('YYYY-MM-DD');
                        const targetJsDate = targetNd.toJsDate();
                        const targetAd = toLocalISO(targetJsDate);

                        return {
                            bs: targetBs,
                            ad: targetAd
                        };
                    }
                }
            }
        }

        // Exact day addition for 6 weeks (42 days) and interval vaccines
        const scheduledAdDate = new Date(actualBaseAdDate.getTime());
        scheduledAdDate.setDate(actualBaseAdDate.getDate() + relativeDays);
        
        const schedYear = scheduledAdDate.getFullYear();
        if (isNaN(schedYear) || schedYear < 1943 || schedYear > 2034) {
            return { bs: "N/A", ad: "N/A" };
        }

        const scheduledAdDateString = toLocalISO(scheduledAdDate);
        let scheduledNepaliDate = new NepaliDate(scheduledAdDate);
        
        return {
            bs: scheduledNepaliDate.format('YYYY-MM-DD'),
            ad: scheduledAdDateString,
        };
    } catch (e) {
        return { bs: "N/A", ad: "N/A" };
    }
};

const getInitialVaccineSchedule = (dobAd: string, gender: string, dobBs?: string): ChildImmunizationVaccine[] => {
  try {
    const filteredTemplate = NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.filter(v => {
      if (v.name.includes('HPV') && gender === 'Male') return false;
      return true;
    });

    return filteredTemplate.map(vaccine => {
      const { bs: scheduledDateBs, ad: scheduledDateAdString } = calculateImmunizationDate(
        dobAd,
        vaccine.relativeDays,
        vaccine.base,
        [],
        dobBs,
        (vaccine as any).relativeMonths,
        (vaccine as any).relativeYears
      );

      return {
        name: vaccine.name,
        cluster: vaccine.cluster,
        scheduledDateAd: scheduledDateAdString,
        scheduledDateBs: scheduledDateBs,
        givenDateAd: null, 
        givenDateBs: null, 
        status: 'Pending',
      } as ChildImmunizationVaccine;
    });
  } catch (e) {
    console.error("Error in getInitialVaccineSchedule:", e);
    return [];
  }
};

const calculateAge = (dobBs: string) => {
    if (!dobBs) return "N/A";
    try {
      const today = new NepaliDate();
      const birth = new NepaliDate(dobBs);
      
      let years = today.getYear() - birth.getYear();
      let months = today.getMonth() - birth.getMonth();
      let days = today.getDate() - birth.getDate();

      if (days < 0) {
        months -= 1;
        days += 30; 
      }
      if (months < 0) {
        years -= 1;
        months += 12;
      }
      return `${years} व, ${months} म, ${days} दि`;
    } catch (e) { 
        return "Invalid"; 
    } 
};

// Normalizes and synchronizes any child record's vaccine schedule to match the exact Nepali month/year milestone calculation
export const normalizeRecordVaccineSchedule = (record: ChildImmunizationRecord): { updatedRecord: ChildImmunizationRecord; hasChanged: boolean } => {
  if (!record || !record.vaccines || !Array.isArray(record.vaccines)) {
    return { updatedRecord: record, hasChanged: false };
  }

  let hasChanged = false;
  const currentVaccines = [...record.vaccines];
  const dobAd = record.dobAd;
  const dobBs = record.dobBs;

  const newVaccines = currentVaccines.map(v => {
    const templateItem = NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.find(t => t.name === v.name);
    if (!templateItem) return v;

    const { bs: calcBs, ad: calcAd } = calculateImmunizationDate(
      dobAd,
      templateItem.relativeDays,
      templateItem.base,
      currentVaccines,
      dobBs,
      (templateItem as any).relativeMonths,
      (templateItem as any).relativeYears
    );

    if (calcBs && calcBs !== 'N/A' && calcBs !== 'Error') {
      const scheduledBsDifferent = v.scheduledDateBs !== calcBs;
      const scheduledAdDifferent = calcAd && calcAd !== 'N/A' && v.scheduledDateAd !== calcAd;

      if (scheduledBsDifferent || scheduledAdDifferent) {
        hasChanged = true;
        return {
          ...v,
          scheduledDateBs: calcBs,
          scheduledDateAd: (calcAd && calcAd !== 'N/A') ? calcAd : v.scheduledDateAd,
        };
      }
    }
    return v;
  });

  if (hasChanged) {
    return {
      updatedRecord: {
        ...record,
        vaccines: newVaccines,
      },
      hasChanged: true,
    };
  }

  return { updatedRecord: record, hasChanged: false };
};

export const ChildImmunizationRegistration: React.FC<ChildImmunizationRegistrationProps> = ({
  currentFiscalYear,
  records,
  generalSettings,
  onAddRecord,
  onUpdateRecord,
  onDeleteRecord,
  onUpdateGeneralSettings,
  currentUser
}) => {
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const childNameRef = useRef<HTMLInputElement>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchDob, setSearchDob] = useState('');
  const [filterMode, setFilterMode] = useState<'default' | 'today' | 'all_fy' | 'fully_immunized' | 'partially_immunized'>('default');
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [pendingDuplicates, setPendingDuplicates] = useState<ChildImmunizationRecord[] | null>(null);
  const [pendingSaveData, setPendingSaveData] = useState<ChildImmunizationRecord | null>(null);
  const [selectedVaccineForUpdate, setSelectedVaccineForUpdate] = useState<{ record: ChildImmunizationRecord; vaccineIndex: number; } | null>(null);
  const [selectedChildForCard, setSelectedChildForCard] = useState<ChildImmunizationRecord | null>(null);
  const [modalGivenDateBs, setModalGivenDateBs] = useState('');
  const [modalVaccinatedElsewhere, setModalVaccinatedElsewhere] = useState(false);
  const [modalVaccinationCenter, setModalVaccinationCenter] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);

  const getTodayAd = () => toLocalISO(new Date());
  const getTodayBs = () => {
    try {
      return new NepaliDate().format('YYYY-MM-DD');
    } catch (e) {
      return '';
    }
  };

  const todayBs = getTodayBs();

  // Helper to find effective scheduled date dynamically based on preceding vaccine given dates (6-week -> 10-week -> 14-week)
  const getEffectiveVaccineScheduledBs = useCallback((child: ChildImmunizationRecord, vaccine: ChildImmunizationVaccine) => {
    const templateItem = NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.find(t => t.name === vaccine.name);
    if (templateItem && (child.dobAd || child.dobBs)) {
      const { bs } = calculateImmunizationDate(
        child.dobAd, 
        templateItem.relativeDays, 
        templateItem.base, 
        child.vaccines || [], 
        child.dobBs, 
        (templateItem as any).relativeMonths, 
        (templateItem as any).relativeYears
      );
      if (bs && bs !== 'N/A' && bs !== 'Error') return bs;
      if (templateItem.base !== 'dob') {
        return 'N/A';
      }
    }
    return vaccine.scheduledDateBs || '-';
  }, []);

  const getVaccinesGivenCount = (vaccines: ChildImmunizationVaccine[] = []) => {
    return vaccines.filter(v => v.status === 'Given').length;
  };

  const getVaccinesStatusPercent = (vaccines: ChildImmunizationVaccine[] = []) => {
    const total = vaccines.length;
    if (total === 0) return 0;
    return Math.round((vaccines.filter(v => v.status === 'Given').length / total) * 100);
  };

  const getCompletionDate = (child: ChildImmunizationRecord) => {
    const relevantVaccines = (child.vaccines || []).filter(v => 
        (v.name.includes('MR-2') || v.name.includes('Typhoid')) && 
        v.status === 'Given'
    );
    if (relevantVaccines.length === 0) return '-';
    
    const dates = relevantVaccines
        .map(v => v.givenDateBs || '')
        .filter(d => d !== '')
        .sort();
        
    return dates[dates.length - 1] || '-';
  };

  const handlePrintCard = (child: ChildImmunizationRecord) => {
    const printContent = document.getElementById('single-card-print-registration');
    if (!printContent) return;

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
        <title>खोप विवरण कार्ड - ${child.childName || child.regNo}</title>
        <link href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700;800&family=Fira+Code:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
          @page { 
            size: A4 portrait; 
            margin: 0 !important; 
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            color: black !important;
            height: 100% !important;
            width: 100% !important;
            font-family: 'Mukta', sans-serif !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #single-card-print-registration { 
            border: 3px double #115e59 !important; 
            padding: 5mm 6mm !important; 
            margin: 4mm auto !important;
            text-align: left !important; 
            width: calc(100% - 8mm) !important;
            max-height: 285mm !important;
            box-sizing: border-box !important;
            background: white !important;
            box-shadow: none !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-after: avoid !important;
            break-after: avoid !important;
          }
          #single-card-print-registration * {
            box-sizing: border-box !important;
          }
          #single-card-print-registration .print-card-header {
            position: relative !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            min-height: 48px !important;
            padding-bottom: 2px !important;
            margin-bottom: 2px !important;
          }
          #single-card-print-registration .print-card-logo-container {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            height: 100% !important;
            display: flex !important;
            align-items: center !important;
          }
          #single-card-print-registration .print-card-logo {
            height: 46px !important;
            width: 46px !important;
            object-fit: contain !important;
          }
          #single-card-print-registration table {
            width: 100% !important;
            border-collapse: collapse !important;
            margin: 0 !important;
          }
          #single-card-print-registration th, #single-card-print-registration td {
            padding: 1px 3px !important;
            font-size: 7.5pt !important;
            line-height: 1.1 !important;
            border: 1px solid #cbd5e1 !important;
          }
          #single-card-print-registration th {
            background-color: #f1f5f9 !important;
            font-weight: bold !important;
          }
        </style>
      </head>
      <body>
        ${printContent.outerHTML}
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
              setTimeout(function() {
                if (window.frameElement && window.frameElement.parentNode) {
                  window.frameElement.parentNode.removeChild(window.frameElement);
                }
              }, 1000);
            }, 300);
          };
        </script>
      </body>
      </html>
    `);
    doc.close();
  };

  const normalizeDate = (d?: string) => {
    if (!d) return '';
    const parts = d.trim().split('-');
    if (parts.length === 3) {
      const y = parts[0];
      const m = parts[1].padStart(2, '0');
      const day = parts[2].padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    return d.trim();
  };

  const isTodayDate = (dateBs?: string) => {
    if (!dateBs || !todayBs) return false;
    return normalizeDate(dateBs) === normalizeDate(todayBs);
  };

  const getVaccinesGivenToday = useCallback((r: ChildImmunizationRecord) => {
    return (r.vaccines || []).filter(v => v.status === 'Given' && !v.vaccinatedElsewhere && isTodayDate(v.givenDateBs));
  }, [todayBs]);

  const hasVaccinatedToday = useCallback((r: ChildImmunizationRecord) => {
    return (r.vaccines || []).some(v => v.status === 'Given' && !v.vaccinatedElsewhere && isTodayDate(v.givenDateBs));
  }, [todayBs]);

  const handlePrintAllChildren = () => {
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

    const orgName = generalSettings?.orgNameNepali || 'स्वास्थ्य संस्था';
    const subTitle = generalSettings?.subTitleNepali || 'स्वास्थ्य तथा जनसंख्या मन्त्रालय';
    const district = generalSettings?.districtNepali || generalSettings?.district || '';
    const province = generalSettings?.provinceNepali || generalSettings?.province || '';
    const logoUrl = generalSettings?.logoUrl || '';

    const listTitle = filterMode === 'today'
      ? `आज (मिति: ${todayBs}) खोप लगाएका बालबालिकाहरूको सूची`
      : filterMode === 'all_fy'
      ? 'सबै आर्थिक वर्षका बालबालिका खोप दर्ता विवरण सूची'
      : filterMode === 'fully_immunized'
      ? 'पूर्ण खोप सुनिश्चित भएका बालबालिकाहरूको सूची'
      : filterMode === 'partially_immunized'
      ? 'आंशिक / बाँकी खोप रहेका बालबालिकाहरूको सूची'
      : 'बालबालिका खोप तालिका दर्ता विवरण सूची';

    const rowsHtml = filteredRecords.map((rec, idx) => {
      const givenVaccines = (rec.vaccines || [])
        .filter(v => v.status === 'Given')
        .map(v => `${v.name}${v.givenDateBs ? ` (${v.givenDateBs})` : ''}`)
        .join(', ');

      const pendingVaccines = (rec.vaccines || [])
        .filter(v => v.status !== 'Given')
        .map(v => `${v.name}`)
        .join(', ');

      const parents = [rec.motherName ? `${rec.motherName} (आमा)` : '', rec.fatherName ? `${rec.fatherName} (बुबा)` : ''].filter(Boolean).join(' / ');

      return `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="font-weight: bold; text-align: center; font-family: monospace;">${rec.regNo || '-'}</td>
          <td>${rec.vaccinationCenter || '-'}</td>
          <td style="font-weight: bold;">${getChildDisplayName(rec)} (${rec.gender === 'Female' ? 'महिला' : rec.gender === 'Male' ? 'पुरुष' : 'अन्य'})</td>
          <td style="text-align: center; font-family: monospace;">${rec.dobBs || '-'}</td>
          <td>${parents}<br/><span style="font-size: 10px; color: #555;">फोन: ${rec.phone || '-'}</span></td>
          <td>${rec.address || '-'}${rec.isOtherAddress ? ' (अन्य)' : ''}</td>
          <td style="font-size: 10px; color: #047857; font-weight: 600;">${givenVaccines || '-'}</td>
          <td style="font-size: 10px; color: #1d4ed8;">${pendingVaccines || '-'}</td>
        </tr>
      `;
    }).join('');

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${listTitle}</title>
        <link href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: 'Mukta', sans-serif; margin: 0; padding: 15px; color: #1e293b; font-size: 12px; }
          .header { text-align: center; margin-bottom: 12px; border-bottom: 2px solid #0284c7; padding-bottom: 8px; position: relative; }
          .logo { position: absolute; left: 10px; top: 0; width: 60px; height: 60px; object-fit: contain; }
          .header h1 { margin: 0; font-size: 18px; color: #0f172a; font-weight: 700; }
          .header h2 { margin: 2px 0; font-size: 13px; color: #334155; font-weight: 600; }
          .header h3 { margin: 2px 0; font-size: 11px; color: #64748b; font-weight: 400; }
          .title-box { background: #f0f9ff; border: 1px solid #bae6fd; padding: 8px 12px; border-radius: 6px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; }
          .title-box h4 { margin: 0; font-size: 14px; color: #0369a1; font-weight: 700; }
          .meta-info { font-size: 11px; color: #475569; font-weight: 600; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 5px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: top; }
          th { background-color: #f1f5f9; color: #334155; font-weight: 700; text-align: center; }
          tr:nth-child(even) { background-color: #f8fafc; }
          .footer { margin-top: 25px; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; font-weight: 600; }
        </style>
      </head>
      <body>
        <div class="header">
          ${logoUrl ? `<img src="${logoUrl}" class="logo" />` : ''}
          <h2>${subTitle}</h2>
          <h1>${orgName}</h1>
          ${district || province ? `<h3>${district}${district && province ? ', ' : ''}${province}</h3>` : ''}
        </div>
        <div class="title-box">
          <h4>${listTitle}</h4>
          <div class="meta-info">
            जम्मा बालबालिका संख्या: ${filteredRecords.length} जना | मुद्रण मिति: ${todayBs}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 4%;">क्र.सं.</th>
              <th style="width: 8%;">दर्ता नं</th>
              <th style="width: 12%;">खोप केन्द्र</th>
              <th style="width: 15%;">बच्चाको नाम (लिङ्ग)</th>
              <th style="width: 9%;">जन्म मिति</th>
              <th style="width: 16%;">अभिभावक / सम्पर्क</th>
              <th style="width: 10%;">ठेगाना</th>
              <th style="width: 14%;">लगाइसकेका खोपहरू (मिति)</th>
              <th style="width: 12%;">बाँकी खोपहरू</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="9" style="text-align: center; padding: 20px; color: #94a3b8;">कुनै विवरण फेला परेन।</td></tr>`}
          </tbody>
        </table>
        <div class="footer">
          <div>तैयार गर्ने: ..........................</div>
          <div>प्रमाणित गर्ने: ..........................</div>
          <div>कार्यालय छाप</div>
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 400);
          };
        </script>
      </body>
      </html>
    `);
    doc.close();
  };

  const stats = useMemo(() => {
    const total = records.length;
    const thisFy = records.filter(r => r.fiscalYear === currentFiscalYear).length;
    const todayVaccinatedCount = records.filter(r => hasVaccinatedToday(r)).length;
    const fullyImmunized = records.filter(r => isChildFullyImmunized(r)).length;
    const partiallyImmunized = total - fullyImmunized;
    
    return { total, thisFy, todayVaccinatedCount, fullyImmunized, partiallyImmunized };
  }, [records, currentFiscalYear, hasVaccinatedToday]);

  useEffect(() => {
    if (selectedVaccineForUpdate) {
      const { record, vaccineIndex } = selectedVaccineForUpdate;
      const currentVaccine = (record.vaccines || [])[vaccineIndex];
      if (currentVaccine) {
        setModalGivenDateBs(currentVaccine.givenDateBs || getTodayBs());
        setModalVaccinatedElsewhere(!!currentVaccine.vaccinatedElsewhere);

        // Calculate default vaccination center:
        // a. If this vaccine was already given with a specific center, use it
        // b. Else if child had any previously given dose with a center, use the most recent
        // c. Else use child's registration vaccinationCenter
        // d. Else fallback to first center in settings or 'मुख्य अस्पताल'
        let defaultCenter = currentVaccine.vaccinationCenter;
        if (!defaultCenter) {
          const prevGivenWithCenter = (record.vaccines || [])
            .slice()
            .reverse()
            .find(v => v.status === 'Given' && v.vaccinationCenter && !v.vaccinatedElsewhere);
          defaultCenter = prevGivenWithCenter?.vaccinationCenter || record.vaccinationCenter || (generalSettings.vaccinationCenters?.[0] || 'मुख्य अस्पताल');
        }
        setModalVaccinationCenter(defaultCenter || (generalSettings.vaccinationCenters?.[0] || 'मुख्य अस्पताल'));
      }
    } else {
      setModalGivenDateBs('');
      setModalVaccinatedElsewhere(false);
      setModalVaccinationCenter('');
    }
  }, [selectedVaccineForUpdate, generalSettings.vaccinationCenters]);

  const centerOptions: Option[] = (generalSettings.vaccinationCenters || ['मुख्य अस्पताल']).map(c => ({ id: c, value: c, label: c }));

  const generateRegNo = (fy: string, recordsList: ChildImmunizationRecord[]) => {
    try {
      const fyClean = fy.replace('/', '');
      const maxNum = (recordsList || [])
        .filter(p => p && p.fiscalYear === fy && typeof p.regNo === 'string' && p.regNo.startsWith(`CIP-${fyClean}-`))
        .map(p => {
          const parts = p.regNo.split('-');
          return parts.length >= 3 ? parseInt(parts[2]) : 0;
        })
        .filter(n => !isNaN(n))
        .reduce((max, num) => Math.max(max, num), 0);
      return `CIP-${fyClean}-${String(maxNum + 1).padStart(3, '0')}`;
    } catch (e) {
      console.error("Error generating reg no:", e);
      return `CIP-${fy.replace('/', '')}-001`;
    }
  };

  const [formData, setFormData] = useState<ChildImmunizationRecord>({
    id: '',
    fiscalYear: currentFiscalYear,
    regNo: generateRegNo(currentFiscalYear, records),
    childName: '',
    nameNotAssigned: false,
    gender: 'Male',
    dobBs: getTodayBs(),
    dobAd: getTodayAd(),
    jatCode: '',
    motherName: '',
    fatherName: '',
    address: '',
    phone: '',
    birthWeightKg: undefined,
    regDateBs: getTodayBs(),
    regDateAd: getTodayAd(),
    vaccines: getInitialVaccineSchedule(getTodayAd(), 'Male', getTodayBs()),
    remarks: '',
    vaccinationCenter: centerOptions[0]?.value || '',
  });

  useEffect(() => {
    if (!editingRecordId) {
        setFormData(prev => ({
            ...prev,
            fiscalYear: currentFiscalYear,
            regNo: generateRegNo(currentFiscalYear, records),
            childName: '',
            nameNotAssigned: false,
            dobBs: getTodayBs(),
            dobAd: getTodayAd(),
            regDateBs: getTodayBs(),
            regDateAd: getTodayAd(),
            jatCode: '',
            vaccines: getInitialVaccineSchedule(getTodayAd(), 'Male', getTodayBs()),
            vaccinationCenter: centerOptions[0]?.value || '',
        }));
    }
  }, [currentFiscalYear, records, editingRecordId, centerOptions[0]?.value]);

  useEffect(() => {
    if (formData.dobBs && !editingRecordId) {
        try {
            const filteredTemplate = NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.filter(v => {
                if (v.name.includes('HPV') && formData.gender === 'Male') return false;
                return true;
            });

            const existingVaccines = formData.vaccines || [];
            const newSchedule: ChildImmunizationVaccine[] = filteredTemplate.map(vaccine => {
                const existing = existingVaccines.find(v => v.name === vaccine.name);
                
                if (existing && existing.status === 'Given') {
                    return {
                        ...existing,
                        cluster: vaccine.cluster
                    };
                }

                const { bs: scheduledDateBs, ad: scheduledDateAdString } = calculateImmunizationDate(
                    formData.dobAd,
                    vaccine.relativeDays,
                    vaccine.base,
                    existingVaccines,
                    formData.dobBs,
                    (vaccine as any).relativeMonths,
                    (vaccine as any).relativeYears
                );

                return {
                    name: vaccine.name,
                    cluster: vaccine.cluster,
                    scheduledDateAd: scheduledDateAdString,
                    scheduledDateBs: scheduledDateBs,
                    givenDateAd: existing ? existing.givenDateAd : null, 
                    givenDateBs: existing ? existing.givenDateBs : null, 
                    status: existing ? existing.status : 'Pending',
                } as ChildImmunizationVaccine;
            });
            setFormData(prev => ({ ...prev, vaccines: newSchedule }));
        } catch (e) {
            setValidationError("Error calculating schedule.");
        }
    }
  }, [formData.dobBs, formData.dobAd, formData.gender, editingRecordId]);

  const handleDOBBsChange = (dateBs: string) => {
    let dateAd = '';
    if (dateBs) {
      try {
        const nd = new NepaliDate(dateBs);
        dateAd = toLocalISO(nd.toJsDate());
      } catch (e) {}
    }
    setFormData(prev => {
      const existingVaccines = prev.vaccines || [];
      const updatedVaccines = recalculateFutureDoses(
        existingVaccines, 
        "", 
        "", 
        "", 
        dateAd || prev.dobAd, 
        prev.gender, 
        dateBs
      );
      return { 
        ...prev, 
        dobBs: dateBs, 
        dobAd: dateAd,
        vaccines: updatedVaccines
      };
    });
  };

  const recalculateFutureDoses = useCallback((
    currentVaccines: ChildImmunizationVaccine[], 
    givenDoseName: string, 
    givenDateAd: string,
    givenDateBs: string,
    childDobAd: string,
    childGender: string,
    childDobBs?: string
  ): ChildImmunizationVaccine[] => {
    const updatedVaccinesMap = new Map<string, ChildImmunizationVaccine>();
    currentVaccines.forEach(v => updatedVaccinesMap.set(v.name, v));
    
    if (givenDoseName) {
        const justGivenVaccine = updatedVaccinesMap.get(givenDoseName);
        if (justGivenVaccine) {
            updatedVaccinesMap.set(givenDoseName, { 
                ...justGivenVaccine, 
                givenDateAd, 
                givenDateBs, 
                status: 'Given',
                vaccinatedElsewhere: justGivenVaccine.vaccinatedElsewhere,
                vaccinationCenter: justGivenVaccine.vaccinationCenter
            });
        }
    }

    const finalVaccinesOrdered: ChildImmunizationVaccine[] = [];

    NATIONAL_IMMUNIZATION_SCHEDULE_TEMPLATE.forEach(templateVaccine => {
        if (templateVaccine.name.includes('HPV') && childGender === 'Male') return;

        const existingVaccineInMap = updatedVaccinesMap.get(templateVaccine.name);

        if (existingVaccineInMap && existingVaccineInMap.status === 'Given') {
            finalVaccinesOrdered.push({
                ...existingVaccineInMap,
                cluster: templateVaccine.cluster || existingVaccineInMap.cluster,
            });
        } else {
            const { bs: newScheduledDateBs, ad: newScheduledDateAd } = calculateImmunizationDate(
                childDobAd,
                templateVaccine.relativeDays,
                templateVaccine.base,
                Array.from(updatedVaccinesMap.values()),
                childDobBs,
                (templateVaccine as any).relativeMonths,
                (templateVaccine as any).relativeYears
            );

            if (existingVaccineInMap) {
                finalVaccinesOrdered.push({
                    ...existingVaccineInMap,
                    cluster: templateVaccine.cluster,
                    scheduledDateAd: newScheduledDateAd,
                    scheduledDateBs: newScheduledDateBs,
                });
            } else {
                // This branch handles cases where a vaccine is in the template but not in existing vaccines
                finalVaccinesOrdered.push({
                    name: templateVaccine.name,
                    cluster: templateVaccine.cluster,
                    scheduledDateAd: newScheduledDateAd,
                    scheduledDateBs: newScheduledDateBs,
                    givenDateAd: null, givenDateBs: null,
                    status: 'Pending',
                });
            }
        }
    });

    return finalVaccinesOrdered;
  }, []);

  const cleanPhone = (phone?: string) => {
    if (!phone) return '';
    const nepaliToEnglishMap: Record<string, string> = {
      '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
      '५': '5', '६': '6', '७': '7', '८': '8', '९': '9'
    };
    let converted = String(phone).replace(/[०-९]/g, d => nepaliToEnglishMap[d] || d);
    let digits = converted.replace(/\D/g, '');

    if (digits.startsWith('977') && digits.length === 13) {
      digits = digits.slice(3);
    }
    if (digits.startsWith('0') && digits.length === 11) {
      digits = digits.slice(1);
    }
    if (digits.length > 10) {
      const match = digits.match(/(9[678]\d{8})/);
      if (match) return match[1];
      const genMatch = digits.match(/(9\d{9})/);
      if (genMatch) return genMatch[1];
    }
    return digits;
  };

  const isValid10DigitMobile = (phone?: string) => {
    const cleaned = cleanPhone(phone);
    return /^\d{10}$/.test(cleaned);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!formData.nameNotAssigned && !formData.childName.trim()) || !formData.dobBs.trim() || !formData.jatCode?.trim() || !formData.vaccinationCenter) {
      setValidationError("कृपया सबै तारा चिन्हित (*) विवरणहरू भर्नुहोस्।");
      return;
    }

    let cleanedPhone = formData.phone ? cleanPhone(formData.phone) : '';
    if (formData.phone && formData.phone.trim() !== '') {
      if (!isValid10DigitMobile(formData.phone)) {
        setValidationError("फोन नम्बर राखिएको खण्डमा ठ्याक्कै १० अंकको हुनुपर्छ। (उदा: 9841234567)");
        return;
      }
    }

    // RegNo hard conflict check
    const regNoConflict = records.some(r => r.regNo === formData.regNo && r.id !== editingRecordId);
    if (regNoConflict) {
      setValidationError(`यो दर्ता नम्बर (${formData.regNo}) पहिले नै अर्को रेकर्डमा प्रयोग भइसकेको छ।`);
      return;
    }

    const sanitizedChildName = formData.nameNotAssigned ? '' : formData.childName.trim();

    const existingRecord = editingRecordId ? records.find(r => r.id === editingRecordId) : null;
    const authorName = currentUser?.fullName || currentUser?.username || existingRecord?.createdBy || 'System';

    const updatedVaccinesForSave = (formData.vaccines || []).map(v => {
      const oldV = existingRecord?.vaccines?.find(ov => ov.name === v.name);
      if (v.status === 'Given') {
        if (!v.givenBy || (oldV && oldV.status !== 'Given')) {
          return { ...v, givenBy: authorName };
        }
      }
      return v;
    });

    // Sanitize optional fields to null if they are undefined
    const sanitizedData: ChildImmunizationRecord = {
      ...formData,
      vaccines: updatedVaccinesForSave,
      childName: sanitizedChildName,
      nameNotAssigned: !!formData.nameNotAssigned,
      phone: cleanedPhone || null,
      regDateBs: formData.regDateBs || getTodayBs(),
      regDateAd: formData.regDateAd || getTodayAd(),
      birthWeightKg: formData.birthWeightKg || null,
      remarks: formData.remarks || null,
      vaccinationCenter: formData.vaccinationCenter || null,
      jatCode: formData.jatCode || null,
      id: editingRecordId || Date.now().toString(),
      fiscalYear: currentFiscalYear,
      createdBy: existingRecord?.createdBy || authorName,
    };

    // Soft duplicate warning check on childName (only if name is assigned and non-empty)
    if (!formData.nameNotAssigned && sanitizedChildName && !pendingDuplicates) {
      const matches = records.filter(r => 
        !r.nameNotAssigned && 
        r.childName && 
        r.childName.trim().toLowerCase() === sanitizedChildName.toLowerCase() && 
        r.id !== editingRecordId
      );
      if (matches.length > 0) {
        setPendingDuplicates(matches);
        setPendingSaveData(sanitizedData);
        return;
      }
    }

    finalizeSaveRecord(sanitizedData);
  };

  const finalizeSaveRecord = (recordToSave: ChildImmunizationRecord) => {
    // Deduct stock for vaccines that are newly marked as "Given"
    if (onUpdateGeneralSettings) {
      const oldRecord = editingRecordId ? records.find(r => r.id === editingRecordId) : null;
      const oldGivenVaccines = new Set(oldRecord ? (oldRecord.vaccines || []).filter(v => v.status === 'Given').map(v => v.name) : []);
      
      let updatedInventory = { ...(generalSettings.vaccineInventory || {}) };
      let inventoryChanged = false;
      let outOfStockWarnings: string[] = [];

      (recordToSave.vaccines || []).forEach(v => {
        if (v.status === 'Given' && !v.vaccinatedElsewhere && !oldGivenVaccines.has(v.name)) {
          const currentStock = updatedInventory[v.name] || 0;
          if (currentStock > 0) {
            updatedInventory[v.name] = currentStock - 1;
            inventoryChanged = true;
          } else {
            outOfStockWarnings.push(v.name);
          }
        }
      });

      if (inventoryChanged) {
        onUpdateGeneralSettings({
          ...generalSettings,
          vaccineInventory: updatedInventory
        });
      }

      if (outOfStockWarnings.length > 0) {
        alert(`चेतावनी: निम्न खोपहरुको मौज्दात मौज्दात ० छ: ${outOfStockWarnings.join(', ')}। विवरण सुरक्षित गरिनेछ।`);
      }
    }

    if (editingRecordId) onUpdateRecord(recordToSave);
    else onAddRecord(recordToSave);
    
    setSuccessMessage('रेकर्ड सफलतापूर्वक सुरक्षित भयो!');
    handleReset();
    setPendingDuplicates(null);
    setPendingSaveData(null);
    
    // Scroll back to the edited/saved child in the table list
    setTimeout(() => {
      const el = document.getElementById(`child-row-${recordToSave.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('bg-green-100/90');
        setTimeout(() => el.classList.remove('bg-green-100/90'), 2000);
      }
    }, 250);
  };

  const handleEditRecord = (record: ChildImmunizationRecord) => {
    setEditingRecordId(record.id);
    setPendingDuplicates(null);
    setPendingSaveData(null);
    const hasNoName = !record.childName || !record.childName.trim();
    const loadedRecord = { 
        ...record,
        nameNotAssigned: !!record.nameNotAssigned || hasNoName,
        vaccines: (record.vaccines || []).map(v => ({
            ...v,
            givenDateAd: v.givenDateAd || null,
            givenDateBs: v.givenDateBs || null,
        }))
    };
    const reEvaluatedVaccines = recalculateFutureDoses(loadedRecord.vaccines || [], "", "", "", loadedRecord.dobAd, loadedRecord.gender, loadedRecord.dobBs);
    setFormData({ ...loadedRecord, vaccines: reEvaluatedVaccines });
    setIsFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Focus child's name field or first available input when Edit is clicked
    setTimeout(() => {
      if (!hasNoName && !loadedRecord.nameNotAssigned && childNameRef.current) {
        childNameRef.current.focus();
      } else {
        const firstInput = document.querySelector('input:not([disabled]), select:not([disabled])') as HTMLElement;
        firstInput?.focus();
      }
    }, 200);
  };

  const handleReset = () => {
    setEditingRecordId(null);
    setIsFormOpen(false);
    setPendingDuplicates(null);
    setPendingSaveData(null);
    setFormData(prev => ({
      ...prev,
      id: '',
      regNo: generateRegNo(currentFiscalYear, records),
      childName: '',
      nameNotAssigned: false,
      gender: 'Male',
      dobBs: getTodayBs(),
      dobAd: getTodayAd(),
      jatCode: '',
      motherName: '',
      fatherName: '',
      address: '',
      isOtherAddress: false,
      phone: '',
      birthWeightKg: undefined,
      regDateBs: getTodayBs(),
      regDateAd: getTodayAd(),
      vaccines: getInitialVaccineSchedule(getTodayAd(), 'Male', getTodayBs()),
      remarks: '',
      vaccinationCenter: centerOptions[0]?.value || '',
    }));
    setValidationError(null);
    setSuccessMessage(null); // Clear success message on reset
  };

  const handleFormVaccineChange = (
    vaccineName: string, 
    status: 'Given' | 'Pending', 
    givenDateBs: string, 
    vaccinatedElsewhere?: boolean,
    vaccinationCenter?: string
  ) => {
    let givenDateAd: string | null = null;
    if (status === 'Given' && givenDateBs) {
      try {
        const nd = new NepaliDate(givenDateBs);
        givenDateAd = toLocalISO(nd.toJsDate());
      } catch (e) {
        givenDateAd = formData.dobAd;
      }
    }

    const currentVaccines = formData.vaccines || [];
    const userName = currentUser?.fullName || currentUser?.username || 'System';
    const isElsewhere = vaccinatedElsewhere !== undefined ? vaccinatedElsewhere : false;
    const defaultCenter = vaccinationCenter || formData.vaccinationCenter || (generalSettings.vaccinationCenters?.[0] || 'मुख्य अस्पताल');

    // Map existing vaccines to update status and vaccinatedElsewhere for the target vaccine
    const targetVaccines = currentVaccines.map(v => {
      if (v.name === vaccineName) {
        const center = isElsewhere ? undefined : (vaccinationCenter || v.vaccinationCenter || defaultCenter);
        return {
          ...v,
          status,
          givenDateBs: status === 'Given' ? givenDateBs : null,
          givenDateAd: status === 'Given' ? givenDateAd : null,
          vaccinatedElsewhere: status === 'Given' ? (vaccinatedElsewhere !== undefined ? vaccinatedElsewhere : !!v.vaccinatedElsewhere) : undefined,
          vaccinationCenter: status === 'Given' ? center : undefined,
          givenBy: status === 'Given' ? (v.givenBy || userName) : undefined
        };
      }
      return v;
    });

    // Call recalculateFutureDoses
    const updated = recalculateFutureDoses(
      targetVaccines,
      vaccineName,
      givenDateAd || '',
      givenDateBs,
      formData.dobAd,
      formData.gender,
      formData.dobBs
    );

    if (status === 'Pending') {
      const foundIdx = updated.findIndex(v => v.name === vaccineName);
      if (foundIdx !== -1) {
        updated[foundIdx] = {
          ...updated[foundIdx],
          status: 'Pending',
          givenDateAd: null,
          givenDateBs: null,
          vaccinatedElsewhere: undefined,
          vaccinationCenter: undefined
        };
      }
      // Recalculate without any newly marked dose
      const finalRecalculated = recalculateFutureDoses(
        updated,
        "",
        "",
        "",
        formData.dobAd,
        formData.gender,
        formData.dobBs
      );
      setFormData(prev => ({ ...prev, vaccines: finalRecalculated }));
    } else {
      setFormData(prev => ({ ...prev, vaccines: updated }));
    }
  };

  const handleDeleteRecord = (recordId: string, childNameOrDisplay: string) => {
    if (window.confirm(`के तपाईं निश्चित हुनुहुन्छ कि तपाईं ${childNameOrDisplay} को रेकर्ड हटाउन चाहनुहुन्छ? यो कार्य पूर्ववत गर्न सकिँदैन।`)) {
      onDeleteRecord(recordId);
      setSuccessMessage(`${childNameOrDisplay} को रेकर्ड सफलतापूर्वक हटाइयो।`);
    }
  };

  const handleUpdateDoseStatus = () => {
    if (!selectedVaccineForUpdate) return;
    const { record: staleRecord, vaccineIndex } = selectedVaccineForUpdate;
    
    const latestRecord = (records || []).find(r => r.id === staleRecord.id) || staleRecord;
    const currentVaccine = (latestRecord.vaccines || [])[vaccineIndex];
    if (!currentVaccine) return;

    if (!modalGivenDateBs.trim()) {
        alert("कृपया खोप दिएको मिति भर्नुहोस्।");
        return;
    }

    if (!modalVaccinatedElsewhere && !modalVaccinationCenter.trim()) {
        alert("कृपया खोप केन्द्र छनोट गर्नुहोस् (Please select Vaccination Center)।");
        return;
    }
    
    const nd = new NepaliDate(modalGivenDateBs);
    const givenDateAd = toLocalISO(nd.toJsDate());

    // Consuming/Deducting vaccine stock once it is given to the child, UNLESS it's vaccinated elsewhere
    if (onUpdateGeneralSettings && currentVaccine.status !== 'Given' && !modalVaccinatedElsewhere) {
      const currentStock = generalSettings.vaccineInventory?.[currentVaccine.name] || 0;
      if (currentStock > 0) {
        const updatedInventory = {
          ...(generalSettings.vaccineInventory || {}),
          [currentVaccine.name]: currentStock - 1
        };
        onUpdateGeneralSettings({
          ...generalSettings,
          vaccineInventory: updatedInventory
        });
      } else {
        alert("चेतावनी: यस खोपको मौज्दात मौज्दात ० छ। विवरण त्यही पनि सुरक्षित गरिनेछ।");
      }
    }

    const userName = currentUser?.fullName || currentUser?.username || 'System';
    const preMappedVaccines = (latestRecord.vaccines || []).map((v, idx) => {
        if (idx === vaccineIndex) {
            return {
                ...v,
                status: 'Given' as const,
                givenDateAd,
                givenDateBs: modalGivenDateBs,
                vaccinatedElsewhere: modalVaccinatedElsewhere,
                vaccinationCenter: modalVaccinatedElsewhere ? undefined : modalVaccinationCenter.trim(),
                givenBy: v.givenBy || userName
            };
        }
        return v;
    });

    const finalVaccines = recalculateFutureDoses(preMappedVaccines, currentVaccine.name, givenDateAd, modalGivenDateBs, latestRecord.dobAd, latestRecord.gender, latestRecord.dobBs);
    onUpdateRecord({ ...latestRecord, vaccines: finalVaccines });
    
    // If this record is currently being edited on the top form, update the form state as well
    if (editingRecordId === latestRecord.id) {
      setFormData(prev => ({
        ...prev,
        vaccines: finalVaccines
      }));
    }

    setSuccessMessage(`${getChildDisplayName(latestRecord)} को खोप '${currentVaccine.name}' को विवरण सफलतापूर्वक सुरक्षित गरियो (Vaccine details successfully updated)`);
    setSelectedVaccineForUpdate(null);
  };

  const handleResetDoseToPending = () => {
    if (!selectedVaccineForUpdate) return;
    const { record: staleRecord, vaccineIndex } = selectedVaccineForUpdate;
    
    const latestRecord = (records || []).find(r => r.id === staleRecord.id) || staleRecord;
    const currentVaccine = (latestRecord.vaccines || [])[vaccineIndex];
    if (!currentVaccine) return;

    if (window.confirm(`के तपाईं निश्चित हुनुहुन्छ कि '${currentVaccine.name}' खोपलाई 'नलागेको (Pending)' बनाउन चाहनुहुन्छ?`)) {
      const preMappedVaccines = (latestRecord.vaccines || []).map((v, idx) => {
        if (idx === vaccineIndex) {
          return {
            ...v,
            status: 'Pending' as const,
            givenDateAd: null,
            givenDateBs: null,
            vaccinatedElsewhere: undefined,
            vaccinationCenter: undefined
          };
        }
        return v;
      });

      const finalVaccines = recalculateFutureDoses(preMappedVaccines, "", "", "", latestRecord.dobAd, latestRecord.gender, latestRecord.dobBs);
      onUpdateRecord({ ...latestRecord, vaccines: finalVaccines });
      
      if (editingRecordId === latestRecord.id) {
        setFormData(prev => ({
          ...prev,
          vaccines: finalVaccines
        }));
      }

      setSuccessMessage(`${getChildDisplayName(latestRecord)} को खोप '${currentVaccine.name}' स्थिति 'नलागेको (Pending)' बनाइयो।`);
      setSelectedVaccineForUpdate(null);
    }
  };

  // Auto-sync / migration check for existing records whose scheduledDateBs/Ad was calculated using old day offsets
  const outdatedCount = useMemo(() => {
    return (records || []).reduce((count, record) => {
      const { hasChanged } = normalizeRecordVaccineSchedule(record);
      return count + (hasChanged ? 1 : 0);
    }, 0);
  }, [records]);

  const [isSyncingAll, setIsSyncingAll] = useState(false);

  const handleSyncAllExistingRecords = useCallback(() => {
    if (!records || records.length === 0) return;
    setIsSyncingAll(true);
    let updatedCount = 0;
    try {
      for (const record of records) {
        const { updatedRecord, hasChanged } = normalizeRecordVaccineSchedule(record);
        if (hasChanged) {
          onUpdateRecord(updatedRecord);
          updatedCount++;
        }
      }
      if (updatedCount > 0) {
        setSuccessMessage(`सफलतापूर्वक ${updatedCount} वटा बालबालिकाको खोप तालिका (JE १२ महिना, MR-2 १५ महिना, Typhoid १५ महिना, ९ महिना) नयाँ नेपाली महिना प्रणाली अनुसार अद्यावधिक गरियो!`);
      } else {
        setSuccessMessage('सबै बालबालिकाको खोप तालिका पहिले नै नयाँ नेपाली महिना प्रणाली अनुसार अद्यावधिक छ!');
      }
    } catch (e) {
      console.error('Error syncing records schedule:', e);
      setValidationError('तालिका अद्यावधिक गर्दा समस्या आयो।');
    } finally {
      setIsSyncingAll(false);
    }
  }, [records, onUpdateRecord]);

  // Seamless background auto-update for existing records on load
  const hasAutoSyncedRef = useRef(false);
  useEffect(() => {
    if (!hasAutoSyncedRef.current && records && records.length > 0) {
      let changed = 0;
      for (const record of records) {
        const { updatedRecord, hasChanged } = normalizeRecordVaccineSchedule(record);
        if (hasChanged) {
          onUpdateRecord(updatedRecord);
          changed++;
        }
      }
      if (changed > 0) {
        hasAutoSyncedRef.current = true;
      }
    }
  }, [records, onUpdateRecord]);

  const filteredRecords = useMemo(() => {
    const query = (searchTerm || '').trim().toLowerCase();
    const dobQuery = (searchDob || '').trim();

    const baseList = dobQuery ? (records || []) : (records || []).filter(r => {
      if (!r) return false;
      if (filterMode === 'today') {
        return hasVaccinatedToday(r);
      }
      if (filterMode === 'all_fy') {
        return true;
      }
      if (filterMode === 'fully_immunized') {
        return isChildFullyImmunized(r);
      }
      if (filterMode === 'partially_immunized') {
        return !isChildFullyImmunized(r);
      }
      // Default view ("हालको खोप सूची"):
      const isCurrentFy = !r.fiscalYear || r.fiscalYear === currentFiscalYear;
      const isPendingFromPrevFy = !isCurrentFy && !isChildFullyImmunized(r);

      return isCurrentFy || isPendingFromPrevFy;
    });

    const normDobQuery = normalizeBsDate(dobQuery);

    return baseList
      .filter(r => {
        const matchesQuery = !query || (
          (r.childName || '').toLowerCase().includes(query) || 
          matchRegNo(r.regNo, query) ||
          (r.jatCode || '').toLowerCase().includes(query) ||
          (r.vaccinationCenter || '').toLowerCase().includes(query) ||
          (r.address || '').toLowerCase().includes(query) ||
          (r.motherName || '').toLowerCase().includes(query) ||
          (r.fatherName || '').toLowerCase().includes(query) ||
          (r.phone || '').includes(query)
        );

        let matchesDob = false;
        if (!dobQuery) {
          matchesDob = true;
        } else {
          // 1. normalizeBsDate(r.dobBs) === normalizeBsDate(dobQuery)
          try {
            const childBs = normalizeBsDate(r.dobBs);
            if (childBs && childBs === normDobQuery) {
              matchesDob = true;
            }
          } catch (e) {}

          // 2. r.dobBs is empty/invalid and dobAd converted to BS equals normalized query
          if (!matchesDob && r.dobAd) {
            try {
              const adDate = parseDateLocal(r.dobAd);
              const convertedBs = normalizeBsDate(new NepaliDate(adDate).format('YYYY-MM-DD'));
              if (convertedBs === normDobQuery) {
                matchesDob = true;
              }
            } catch (e) {}
          }

          // 3. normalizeBsDate(dobQuery) converted to AD equals r.dobAd
          if (!matchesDob && normDobQuery && r.dobAd) {
            try {
              const parts = normDobQuery.split('-').map(Number);
              if (parts.length === 3 && !parts.some(isNaN)) {
                const npDate = new NepaliDate(parts[0], parts[1] - 1, parts[2]);
                const adIso = toLocalISO(npDate.toJsDate());
                const childAdClean = (r.dobAd || '').trim().split('T')[0];
                if (childAdClean === adIso) {
                  matchesDob = true;
                }
              }
            } catch (e) {}
          }
        }

        return matchesQuery && matchesDob;
      })
      .sort((a, b) => {
        // Primary sort: Registration Number descending (Sequential)
        const regA = a.regNo || '';
        const regB = b.regNo || '';
        const regCompare = regB.localeCompare(regA);
        if (regCompare !== 0) return regCompare;

        // Secondary sort: Registration date descending
        const dateA = a.regDateBs || '';
        const dateB = b.regDateBs || '';
        const dateCompare = dateB.localeCompare(dateA);
        if (dateCompare !== 0) return dateCompare;
        
        // Final fallback to ID descending
        return (b.id || '').localeCompare(a.id || '');
      });
  }, [records, currentFiscalYear, searchTerm, searchDob, filterMode, hasVaccinatedToday]);

  return (
    <div className="space-y-6">
      {/* Attractive Dashboard for Child Immunization */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 no-print">
        <div 
          onClick={() => setFilterMode(filterMode === 'all_fy' ? 'default' : 'all_fy')}
          className={`bg-gradient-to-br from-blue-500 to-blue-600 p-4 rounded-2xl shadow-sm text-white flex flex-col justify-between overflow-hidden relative group cursor-pointer transition-all ${
            filterMode === 'all_fy' ? 'ring-4 ring-blue-300 scale-102 shadow-lg' : 'hover:scale-102 hover:shadow-md'
          }`}
          title="सबै आर्थिक वर्षका सबै बालबालिकाको सूची हेर्न थिच्नुहोस्"
        >
          <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
            <UsersRound size={100} />
          </div>
          <div className="flex justify-between items-start">
            <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm">
              <UsersRound size={20} />
            </div>
            <span className="text-[10px] bg-white/30 text-white font-bold px-2 py-0.5 rounded-full font-nepali">
              {filterMode === 'all_fy' ? '✓ देखाउँदै' : 'क्लिक गर्नुहोस्'}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-blue-100 text-xs font-bold font-nepali">कुल दर्ता संख्या</p>
            <h3 className="text-2xl font-black mt-0.5 font-mono">{stats.total}</h3>
          </div>
        </div>

        <div 
          onClick={() => setFilterMode('default')}
          className={`bg-gradient-to-br from-teal-500 to-teal-600 p-4 rounded-2xl shadow-sm text-white flex flex-col justify-between overflow-hidden relative group cursor-pointer transition-all ${
            filterMode === 'default' ? 'ring-4 ring-teal-300 scale-102 shadow-lg' : 'hover:scale-102 hover:shadow-md'
          }`}
          title="चालु आ.व. तथा अघिल्ला आ.व. का बाँकी खोप रहेका बालबालिकाको सूची"
        >
          <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
            <CalendarDays size={100} />
          </div>
          <div className="flex justify-between items-start">
            <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm">
              <CalendarDays size={20} />
            </div>
            <span className="text-[10px] bg-white/30 text-white font-bold px-2 py-0.5 rounded-full font-nepali">
              {filterMode === 'default' ? '✓ देखाउँदै' : 'क्लिक गर्नुहोस्'}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-teal-100 text-xs font-bold font-nepali">चालु आ.व. ({currentFiscalYear})</p>
            <h3 className="text-2xl font-black mt-0.5 font-mono">{stats.thisFy}</h3>
          </div>
        </div>

        <div 
          onClick={() => setFilterMode(filterMode === 'today' ? 'default' : 'today')}
          className={`bg-gradient-to-br from-emerald-500 to-emerald-600 p-4 rounded-2xl shadow-sm text-white flex flex-col justify-between overflow-hidden relative group cursor-pointer transition-all ${
            filterMode === 'today' ? 'ring-4 ring-emerald-300 scale-102 shadow-lg' : 'hover:scale-102 hover:shadow-md'
          }`}
          title="आज खोप लगाएका बालबालिकाहरूको विवरण हेर्न थिच्नुहोस्"
        >
          <div className="absolute -right-4 -bottom-4 opacity-15 group-hover:scale-110 transition-transform duration-500">
            <Syringe size={100} />
          </div>
          <div className="flex justify-between items-start">
            <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm flex items-center gap-1.5">
              <Syringe size={20} />
            </div>
            <span className="text-[10px] bg-white/30 text-white font-bold px-2 py-0.5 rounded-full font-nepali">
              {filterMode === 'today' ? '✓ देखाउँदै' : 'क्लिक गर्नुहोस्'}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-emerald-100 text-xs font-bold font-nepali flex items-center gap-1">
              आज खोप लगाएका <span className="text-[10px] font-mono opacity-80">({todayBs})</span>
            </p>
            <h3 className="text-2xl font-black mt-0.5 font-mono flex items-center gap-2">
              {stats.todayVaccinatedCount}
              {stats.todayVaccinatedCount > 0 && <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-200 animate-ping" />}
            </h3>
          </div>
        </div>

        <div 
          onClick={() => setFilterMode(filterMode === 'fully_immunized' ? 'default' : 'fully_immunized')}
          className={`bg-gradient-to-br from-indigo-500 to-indigo-600 p-4 rounded-2xl shadow-sm text-white flex flex-col justify-between overflow-hidden relative group cursor-pointer transition-all ${
            filterMode === 'fully_immunized' ? 'ring-4 ring-indigo-300 scale-102 shadow-lg' : 'hover:scale-102 hover:shadow-md'
          }`}
          title="पूर्ण खोप पाएका बालबालिकाहरूको सूची हेर्न थिच्नुहोस्"
        >
          <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
            <ShieldCheck size={100} />
          </div>
          <div className="flex justify-between items-start">
            <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm">
              <ShieldCheck size={20} />
            </div>
            <span className="text-[10px] bg-white/30 text-white font-bold px-2 py-0.5 rounded-full font-nepali">
              {filterMode === 'fully_immunized' ? '✓ देखाउँदै' : 'क्लिक गर्नुहोस्'}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-indigo-100 text-xs font-bold font-nepali">पूर्ण खोप सुनिश्चित</p>
            <h3 className="text-2xl font-black mt-0.5 font-mono">{stats.fullyImmunized}</h3>
          </div>
        </div>

        <div 
          onClick={() => setFilterMode(filterMode === 'partially_immunized' ? 'default' : 'partially_immunized')}
          className={`bg-gradient-to-br from-amber-500 to-amber-600 p-4 rounded-2xl shadow-sm text-white flex flex-col justify-between overflow-hidden relative group cursor-pointer transition-all ${
            filterMode === 'partially_immunized' ? 'ring-4 ring-amber-300 scale-102 shadow-lg' : 'hover:scale-102 hover:shadow-md'
          }`}
          title="आंशिक / खोप बाँकी रहेका बालबालिकाहरूको सूची हेर्न थिच्नुहोस्"
        >
          <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
            <AlertTriangle size={100} />
          </div>
          <div className="flex justify-between items-start">
            <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm">
              <AlertTriangle size={20} />
            </div>
            <span className="text-[10px] bg-white/30 text-white font-bold px-2 py-0.5 rounded-full font-nepali">
              {filterMode === 'partially_immunized' ? '✓ देखाउँदै' : 'क्लिक गर्नुहोस्'}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-amber-100 text-xs font-bold font-nepali">आंशिक/बाँकी खोप</p>
            <h3 className="text-2xl font-black mt-0.5 font-mono">{stats.partiallyImmunized}</h3>
          </div>
        </div>
      </div>

      {validationError && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-r-xl shadow-sm flex items-start gap-3 animate-in slide-in-from-top-2 no-print">
          <AlertTriangle size={24} className="text-red-500 mt-0.5" />
          <div className="flex-1">
            <h3 className="text-red-800 font-bold text-sm font-nepali">त्रुटि (Error)</h3>
            <p className="text-red-700 text-sm mt-1 font-nepali">{validationError}</p>
          </div>
          <button onClick={() => setValidationError(null)} className="text-red-400 hover:text-red-600"><X size={20} /></button>
        </div>
      )}

      {successMessage && (
        <div className="bg-green-50 border-l-4 border-green-500 p-4 rounded-r-xl shadow-sm flex items-center gap-3 animate-in slide-in-from-top-2 no-print">
          <CheckCircle2 size={24} className="text-green-500" />
          <div className="flex-1">
            <h3 className="text-green-800 font-bold text-lg font-nepali">सफल भयो (Success)</h3>
            <p className="text-green-700 text-sm font-nepali">{successMessage}</p>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="text-green-400 hover:text-green-600"><X size={20} /></button>
        </div>
      )}

      <div className="flex justify-center no-print">
        {!isFormOpen && (
          <button
            onClick={() => setIsFormOpen(true)}
            className="flex items-center gap-3 bg-green-600 text-white px-8 py-4 rounded-2xl font-bold text-lg shadow-lg hover:bg-green-700 hover:scale-105 transition-all animate-in zoom-in duration-300 font-nepali"
          >
            <UserPlus size={24} /> बच्चा दर्ता गर्नुहोस् (नयाँ फारम)
          </button>
        )}
      </div>

      {isFormOpen && (
        <div className="bg-white p-6 rounded-2xl border-2 border-green-100 shadow-xl no-print animate-in slide-in-from-top-4 duration-300 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1.5 bg-green-600"></div>
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3 text-green-800">
              <div className="bg-green-100 p-2 rounded-xl">
                <Baby size={24} />
              </div>
              <div>
                <h3 className="font-bold text-xl font-nepali">{editingRecordId ? 'बच्चाको विवरण परिमार्जन गर्नुहोस्' : 'नयाँ बच्चाको विवरण र खोप दर्ता'}</h3>
                <p className="text-xs text-slate-500">तारा चिन्हित (*) विवरणहरू अनिवार्य छन्</p>
              </div>
            </div>
            <button 
              onClick={handleReset}
              className="p-2 hover:bg-red-50 rounded-xl text-slate-400 hover:text-red-500 transition-colors"
              title="बन्द गर्नुहोस्"
            >
              <X size={24} />
            </button>
          </div>
          
          <form onSubmit={handleSubmit} className="grid md:grid-cols-3 gap-6">
          <Input label="दर्ता नम्बर" value={formData.regNo} readOnly className="bg-slate-50 font-bold text-green-700" icon={<FileDigit size={16} />} />
          <NepaliDatePicker label="जन्म मिति *" value={formData.dobBs} onChange={handleDOBBsChange} required />
          <div className="space-y-1.5">
            <Input 
              ref={childNameRef} 
              label={formData.nameNotAssigned ? "बच्चाको नाम (अझै राखिएको छैन)" : "बच्चाको नाम *"} 
              value={formData.nameNotAssigned ? '' : formData.childName} 
              onChange={e => setFormData({...formData, childName: e.target.value})} 
              required={!formData.nameNotAssigned} 
              disabled={!!formData.nameNotAssigned}
              icon={<UserIcon size={16} />} 
              className={formData.nameNotAssigned ? "bg-slate-100 text-slate-400 cursor-not-allowed italic" : ""}
              placeholder={formData.nameNotAssigned ? "(नाम अझै राखिएको छैन)" : "बच्चाको नाम प्रविष्ट गर्नुहोस्"}
            />
            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="checkbox"
                id="nameNotAssigned"
                checked={!!formData.nameNotAssigned}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setFormData(prev => ({
                    ...prev,
                    nameNotAssigned: checked,
                    childName: checked ? '' : prev.childName
                  }));
                }}
                className="w-4 h-4 text-green-600 border-slate-300 rounded focus:ring-green-500 cursor-pointer"
              />
              <label htmlFor="nameNotAssigned" className="text-xs font-semibold text-slate-600 font-nepali cursor-pointer select-none">
                नाम अझै राखिएको छैन (Name not assigned yet)
              </label>
            </div>
          </div>
          
          <Select label="खोप केन्द्र *" options={centerOptions} value={formData.vaccinationCenter || ''} onChange={e => setFormData({...formData, vaccinationCenter: e.target.value})} placeholder="-- केन्द्र छान्नुहोस् --" icon={<MapPinned size={16} />} />
          <Select label="लिङ्ग *" options={genderOptions} value={formData.gender} onChange={e => setFormData({...formData, gender: e.target.value as any})} />
          <Select label="जातीय कोड *" options={jatCodeOptions} value={formData.jatCode || ''} onChange={e => setFormData({...formData, jatCode: e.target.value})} placeholder="-- छान्नुहोस् --" icon={<Code size={16} />} />
          
          <Input label="आमाको नाम *" value={formData.motherName} onChange={e => setFormData({...formData, motherName: e.target.value})} required icon={<UserIcon size={16} />} />
          <Input label="बुबाको नाम *" value={formData.fatherName} onChange={e => setFormData({...formData, fatherName: e.target.value})} required icon={<UserIcon size={16} />} />
          <Input label="ठेगाना *" value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})} required icon={<MapPin size={16} />} />
          <div className="flex items-center gap-2 bg-white/50 border border-slate-200 p-2.5 rounded-lg">
            <input
              type="checkbox"
              id="isOtherAddress"
              checked={!!formData.isOtherAddress}
              onChange={(e) => setFormData({...formData, isOtherAddress: e.target.checked})}
              className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
            />
            <label htmlFor="isOtherAddress" className="text-sm font-medium text-slate-600 font-nepali cursor-pointer select-none">
              अन्य ठेगाना (Other Address)
            </label>
          </div>
          <Input label="फोन नं" value={formData.phone || ''} onChange={e => setFormData({...formData, phone: e.target.value})} icon={<Phone size={16} />} placeholder="१० अंकको फोन नं (ऐच्छिक)" />
          
          {/* Vaccine Status Card inside Form */}
          <div className="md:col-span-3 mt-4 border-t pt-6">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-4">
                <CheckCircle2 size={18} className="text-green-700" />
                <h4 className="font-bold text-slate-700 text-sm font-nepali">खोपहरूको स्थिति र लगाइएको विवरण (Vaccines Status & Records)</h4>
              </div>
              <p className="text-xs text-slate-500 mb-4 font-nepali">
                नयाँ बच्चा दर्ता गर्दा वा सम्पादन गर्दा, तलका खोपहरूको स्थिति 'लगाएको' (Given) वा 'बाँकी' (Pending) सेट गर्न सक्नुहुन्छ। 'लगाएको' छान्दा खोप लगाएको वास्तविक मिति भर्नुहोस्।
              </p>
              
              <div className="space-y-6">
                {['जन्ममा', '६ हप्ता', '१० हप्ता', '१४ हप्ता', '९ महिना', '१२ महिना', '१५ महिना', '१४ वर्ष'].map((clusterName) => {
                  const vaccinesInCluster = (formData.vaccines || []).filter(v => v.cluster === clusterName);
                  if (vaccinesInCluster.length === 0) return null;
                  
                  return (
                    <div key={clusterName} className="space-y-3">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md">{clusterName}</span>
                      </div>
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {vaccinesInCluster.map((v) => {
                          const idx = (formData.vaccines || []).findIndex(origV => origV.name === v.name);
                          const isGiven = v.status === 'Given';
                          const originalRecord = editingRecordId ? records.find(r => r.id === editingRecordId) : null;
                          const wasSavedAsGiven = !!(originalRecord && (originalRecord.vaccines || []).some(origV => origV.name === v.name && origV.status === 'Given'));
                          const isAlreadySavedAsGiven = isSuperAdmin ? false : wasSavedAsGiven;
                          return (
                            <div 
                              key={v.name} 
                              className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between ${
                                isGiven 
                                  ? 'bg-green-50/70 border-green-200 shadow-sm' 
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div>
                                <div className="flex justify-between items-start gap-1 mb-2">
                                  <span className="font-bold text-xs text-slate-800 font-nepali">{v.name}</span>
                                  <span className="text-[10px] font-mono text-slate-400 font-bold bg-slate-100 px-1.5 py-0.5 rounded">सिफारिस: {v.scheduledDateBs}</span>
                                </div>
                                
                                <div className="mt-2.5 flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isAlreadySavedAsGiven}
                                    onClick={() => !isAlreadySavedAsGiven && handleFormVaccineChange(v.name, 'Pending', '')}
                                    className={`flex-1 py-1 px-2.5 rounded-lg text-[10px] font-bold border transition-all ${
                                      isAlreadySavedAsGiven
                                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                                        : !isGiven 
                                          ? 'bg-amber-100 text-amber-800 border-amber-300 shadow-xs' 
                                          : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    लगाउन बाँकी
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isAlreadySavedAsGiven}
                                    onClick={() => !isAlreadySavedAsGiven && handleFormVaccineChange(v.name, 'Given', v.givenDateBs || v.scheduledDateBs || getTodayBs())}
                                    className={`flex-1 py-1 px-2.5 rounded-lg text-[10px] font-bold border transition-all ${
                                      isAlreadySavedAsGiven
                                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                                        : isGiven 
                                          ? 'bg-green-600 text-white border-green-600 shadow-sm' 
                                          : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    लगाएको (Given)
                                  </button>
                                </div>
                              </div>

                              {isGiven && (
                                <div className="mt-3.5 pt-3 border-t border-dashed border-green-200 flex flex-col gap-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
                                  <label className="text-[10px] font-bold text-slate-500 font-nepali flex items-center justify-between">
                                    <span>लगाएको वास्तविक मिति:</span>
                                    {isAlreadySavedAsGiven ? (
                                      <span className="text-red-500 font-bold text-[8px] bg-red-50 border border-red-100 px-1 py-0.5 rounded">परिमार्जन गर्न नमिल्ने</span>
                                    ) : wasSavedAsGiven && isSuperAdmin ? (
                                      <span className="text-amber-700 font-bold text-[8px] bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">सुपर एड्मिन सम्पादन सक्षम</span>
                                    ) : null}
                                  </label>
                                  <div className="flex gap-1.5 items-center">
                                    <div className="flex-1">
                                      <NepaliDatePicker
                                        label=""
                                        value={v.givenDateBs || ''}
                                        onChange={(val) => handleFormVaccineChange(v.name, 'Given', val)}
                                        disabled={isAlreadySavedAsGiven}
                                        hideIcon={true}
                                        inputClassName="h-8 py-1 text-xs font-mono font-bold"
                                      />
                                    </div>
                                    {!isAlreadySavedAsGiven && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleFormVaccineChange(v.name, 'Given', getTodayBs())}
                                          className="px-2 py-1 bg-green-100 hover:bg-green-200 text-green-700 text-[10px] font-bold rounded border border-green-200 transition-colors shrink-0 h-8 flex items-center justify-center"
                                          title="आजको मिति सेट गर्नुहोस्"
                                        >
                                          आज
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleFormVaccineChange(v.name, 'Given', v.scheduledDateBs || '')}
                                          className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold rounded border border-blue-200 transition-colors shrink-0 h-8 flex items-center justify-center"
                                          title="निर्धारित मिति सेट गर्नुहोस्"
                                        >
                                          सिफारिस
                                        </button>
                                      </>
                                    )}
                                  </div>
                                  <div className="mt-2.5 flex items-center gap-2 bg-white/50 border border-green-100/50 p-1.5 rounded-lg">
                                    <input
                                      type="checkbox"
                                      id={`elsewhere-${v.name}`}
                                      checked={!!v.vaccinatedElsewhere}
                                      disabled={isAlreadySavedAsGiven}
                                      onChange={(e) => handleFormVaccineChange(v.name, 'Given', v.givenDateBs || '', e.target.checked)}
                                      className="w-3.5 h-3.5 text-green-600 border-slate-300 rounded focus:ring-green-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                    />
                                    <label 
                                      htmlFor={`elsewhere-${v.name}`} 
                                      className="text-[10px] font-bold text-slate-600 font-nepali cursor-pointer select-none disabled:opacity-50 flex-1"
                                    >
                                      अन्यत्र लगाएको (Vaccinated Elsewhere)
                                    </label>
                                  </div>

                                  {!v.vaccinatedElsewhere && (
                                    <div className="mt-2 flex flex-col gap-1">
                                      <label className="text-[9px] font-bold text-slate-500 font-nepali">खोप केन्द्र (Vaccination Center):</label>
                                      <select
                                        value={v.vaccinationCenter || formData.vaccinationCenter || (generalSettings.vaccinationCenters?.[0] || "मुख्य अस्पताल")}
                                        disabled={isAlreadySavedAsGiven}
                                        onChange={(e) => handleFormVaccineChange(v.name, "Given", v.givenDateBs || "", v.vaccinatedElsewhere, e.target.value)}
                                        className="w-full text-[11px] font-nepali p-1.5 bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-green-500 outline-none disabled:opacity-60"
                                      >
                                        {(generalSettings.vaccinationCenters || ["मुख्य अस्पताल"]).map(c => (
                                          <option key={c} value={c}>{c}</option>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          
          <div className="md:col-span-3 pt-4 border-t flex justify-end gap-3">
            <button type="button" onClick={handleReset} className="px-6 py-2 bg-slate-100 rounded-lg text-sm font-bold">रिसेट</button>
            <button type="submit" className="px-8 py-2 bg-primary-600 text-white rounded-lg text-sm font-bold shadow-md">सुरक्षित गर्नुहोस्</button>
          </div>
        </form>
      </div>
    )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
        <div className="sticky -top-4 md:-top-8 z-30 px-6 py-3.5 border-b border-slate-200 bg-white/95 backdrop-blur-md flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 rounded-t-xl shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-bold text-slate-700 font-nepali text-base">खोप तालिका विवरण</h3>
            
            <div className="flex items-center bg-slate-100 p-1 rounded-xl gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setFilterMode('default')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all font-nepali ${
                  filterMode === 'default'
                    ? 'bg-white text-slate-800 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                हालको खोप सूची
              </button>
              
              <button
                type="button"
                onClick={() => setFilterMode('today')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 font-nepali ${
                  filterMode === 'today'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                <Syringe size={14} /> आज खोप लगाएका ({stats.todayVaccinatedCount})
              </button>

              <button
                type="button"
                onClick={() => setFilterMode('fully_immunized')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 font-nepali ${
                  filterMode === 'fully_immunized'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-700 hover:bg-indigo-50'
                }`}
              >
                <ShieldCheck size={14} /> पूर्ण खोप ({stats.fullyImmunized})
              </button>

              <button
                type="button"
                onClick={() => setFilterMode('partially_immunized')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 font-nepali ${
                  filterMode === 'partially_immunized'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-amber-700 hover:bg-amber-50'
                }`}
              >
                <AlertTriangle size={14} /> आंशिक/बाँकी खोप ({stats.partiallyImmunized})
              </button>

              <button
                type="button"
                onClick={() => setFilterMode('all_fy')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 font-nepali ${
                  filterMode === 'all_fy'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-blue-700 hover:bg-blue-50'
                }`}
                title="सबै आर्थिक वर्षका सबै बालबालिका रेकर्डहरू सूचीमा देखाउनुहोस्"
              >
                <UsersRound size={14} /> सबै आ.व. का रेकर्ड ({records.length})
              </button>
            </div>

            <span className="bg-green-100 text-green-800 text-xs font-bold px-2.5 py-1 rounded-full font-nepali">
              देखाएको: {filteredRecords.length} जना
            </span>

            <button
              type="button"
              onClick={handleSyncAllExistingRecords}
              disabled={isSyncingAll}
              className={`text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-sm transition-all font-nepali active:scale-95 hover:shadow cursor-pointer ${
                outdatedCount > 0 
                  ? 'bg-amber-600 hover:bg-amber-700 text-white animate-pulse' 
                  : 'bg-teal-700 hover:bg-teal-800 text-white'
              }`}
              title="सबै पुराना बालबालिकाको खोप तालिका (JE १२ महिना, MR-2 १५ महिना, Typhoid १५ महिना, ९ महिना आदि) नयाँ नेपाली महिना प्रणाली अनुसार अद्यावधिक गर्नुहोस्"
            >
              <RefreshCw size={14} className={isSyncingAll ? 'animate-spin' : ''} />
              <span>{isSyncingAll ? 'अद्यावधिक हुँदैछ...' : `तालिका सिङ्क${outdatedCount > 0 ? ` (${outdatedCount})` : ''}`}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintAllChildren}
              className="bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-sm transition-all font-nepali active:scale-95 hover:shadow cursor-pointer"
              title="सबै बालबालिका खोप सूची प्रिन्ट गर्नुहोस्"
            >
              <Printer size={14} />
              <span>सूची प्रिन्ट (Print List)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                value={searchTerm} 
                onChange={(e) => setSearchTerm(e.target.value)} 
                placeholder="नाम, दर्ता नं, केन्द्र वा फोन खोज्नुहोस्..." 
                className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-300 focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 outline-none text-sm transition-all" 
              />
              {searchTerm && (
                <button 
                  type="button" 
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition-colors"
                  title="खोज हटाउनुहोस्"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            
            <div className="w-full sm:w-48 relative">
              <NepaliDatePicker
                label=""
                value={searchDob}
                onChange={setSearchDob}
                placeholder="जन्म मिति..."
                hideIcon={false}
                inputClassName="py-2 text-sm pr-7"
              />
              {searchDob && (
                <button 
                  type="button" 
                  onClick={() => setSearchDob('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition-colors z-10 cursor-pointer"
                  title="मिति खोज हटाउनुहोस्"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        {searchDob && (
          <div className="sticky top-[41px] md:top-[25px] z-20 backdrop-blur-md border-b px-6 py-2.5 flex items-center justify-between animate-in fade-in shadow-xs bg-purple-50/95 border-purple-100 text-purple-900 font-nepali">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Calendar size={16} className="text-purple-600 shrink-0" />
              <span>जन्म मिति ({searchDob}) अनुसार खोजी परिणाम: {filteredRecords.length} जना बालबालिका भेटिए</span>
            </div>
            <button
              type="button"
              onClick={() => setSearchDob('')}
              className="text-xs font-bold underline hover:opacity-80 transition-opacity cursor-pointer"
            >
              मिति फिल्टर हटाउनुहोस्
            </button>
          </div>
        )}

        {filterMode !== 'default' && !searchDob && (
          <div className={`sticky top-[41px] md:top-[25px] z-20 backdrop-blur-md border-b px-6 py-2.5 flex items-center justify-between animate-in fade-in shadow-xs ${
            filterMode === 'today' ? 'bg-emerald-50/95 border-emerald-100 text-emerald-800' :
            filterMode === 'fully_immunized' ? 'bg-indigo-50/95 border-indigo-100 text-indigo-800' :
            filterMode === 'partially_immunized' ? 'bg-amber-50/95 border-amber-100 text-amber-800' :
            'bg-blue-50/95 border-blue-100 text-blue-800'
          }`}>
            <div className="flex items-center gap-2 text-xs font-bold font-nepali">
              {filterMode === 'today' && <Syringe size={16} className="text-emerald-600 shrink-0" />}
              {filterMode === 'fully_immunized' && <ShieldCheck size={16} className="text-indigo-600 shrink-0" />}
              {filterMode === 'partially_immunized' && <AlertTriangle size={16} className="text-amber-600 shrink-0" />}
              {filterMode === 'all_fy' && <UsersRound size={16} className="text-blue-600 shrink-0" />}
              <span>
                {filterMode === 'today' && `आज (मिति: ${todayBs}) खोप लगाएका बालबालिकाहरूको विवरण (${filteredRecords.length} जना)`}
                {filterMode === 'fully_immunized' && `पूर्ण खोप सुनिश्चित भएका बालबालिकाहरूको विवरण (${filteredRecords.length} जना)`}
                {filterMode === 'partially_immunized' && `आंशिक / खोप बाँकी रहेका बालबालिकाहरूको विवरण (${filteredRecords.length} जना)`}
                {filterMode === 'all_fy' && `सबै आर्थिक वर्षका सम्पूर्ण बालबालिकाहरूको विवरण (${filteredRecords.length} जना)`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFilterMode('default')}
              className="text-xs font-bold underline hover:opacity-80 transition-opacity font-nepali"
            >
              फिल्टर हटाउनुहोस् (हालको सूची)
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b">
              <tr>
                <th className="px-6 py-3">दर्ता नं / केन्द्र</th>
                <th className="px-6 py-3">बच्चाको विवरण</th>
                <th className="px-6 py-3">खोपको स्थिति</th>
                <th className="px-6 py-3 text-right">कार्य</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(() => {
                const seenIds = new Set<string>();
                return filteredRecords.map((record, index) => {
                  const rowKey = record.id || `${record.regNo}-${index}`;
                  if (record.id) {
                    if (seenIds.has(record.id)) {
                      console.warn(`Duplicate record id detected: ${record.id}`);
                    } else {
                      seenIds.add(record.id);
                    }
                  }
                  const todayVaccines = getVaccinesGivenToday(record);
                  const isVaccinatedToday = todayVaccines.length > 0;
                  return (
                    <tr key={rowKey} id={`child-row-${record.id}`} className={`hover:bg-slate-50/50 transition-colors ${isVaccinatedToday ? 'bg-emerald-50/30' : ''}`}>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-green-700">{record.regNo}</span>
                        {isVaccinatedToday && (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded border border-emerald-300 font-nepali flex items-center gap-1">
                            <Syringe size={10} /> आज खोप: {todayVaccines.map(v => v.name).join(', ')}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPinned size={10}/> {record.vaccinationCenter}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                        दर्ता: {record.regDateBs || '-'}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div 
                        className="font-bold text-slate-800 flex items-center gap-2 cursor-pointer hover:text-primary-600 transition-colors w-fit"
                        onClick={() => setSelectedChildForCard(record)}
                        title="खोप कार्ड हेर्नुहोस् तथा प्रिन्ट गर्नुहोस्"
                      >
                        {getChildDisplayName(record)}
                        {record.nameNotAssigned && (
                          <span className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-nepali">
                            नाम नराखिएको
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-1 space-y-0.5">
                        <div><span className="font-medium text-slate-400">जन्म मिति:</span> <span className="font-mono font-bold text-slate-700">{record.dobBs}</span></div>
                        <div><span className="font-medium text-slate-400">अभिभावक:</span> {record.motherName} (आमा) {record.fatherName && `/ ${record.fatherName} (बुबा)`}</div>
                        <div><span className="font-medium text-slate-400">ठेगाना:</span> {record.address}{record.isOtherAddress ? ' (अन्य)' : ''} | <span className="font-medium text-slate-400">फोन:</span> <span className="font-mono">{record.phone}</span></div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-3">
                          {['जन्ममा', '६ हप्ता', '१० हप्ता', '१४ हप्ता', '९ महिना', '१२ महिना', '१५ महिना', '१४ वर्ष'].map((clusterName) => {
                            const vaccinesInCluster = (record.vaccines || []).filter(v => v.cluster === clusterName);
                            if (vaccinesInCluster.length === 0) return null;
                            return (
                              <div key={clusterName} className="flex flex-col gap-1">
                                <span className="text-[8px] font-black uppercase text-slate-400 bg-slate-50 w-fit px-1 rounded">{clusterName}</span>
                                <div className="flex flex-wrap gap-1.5">
                                  {vaccinesInCluster.map((v) => {
                                      const idx = (record.vaccines || []).findIndex(origV => origV.name === v.name);
                                      const isGiven = v.status === 'Given';
                                      const isGivenToday = isGiven && !v.vaccinatedElsewhere && isTodayDate(v.givenDateBs);
                                      return (
                                        <div 
                                            key={v.name} 
                                            onClick={() => {
                                                if (isGiven && !isSuperAdmin) return; 
                                                setSelectedVaccineForUpdate({ record, vaccineIndex: idx });
                                            }}
                                            className={`group relative px-2 py-1 rounded text-[9px] font-bold border flex flex-col items-center min-w-[70px] transition-all
                                                ${isGivenToday 
                                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-400 ring-2 ring-emerald-300 ring-offset-1 cursor-not-allowed' 
                                                  : isGiven 
                                                  ? 'bg-green-100 text-green-800 border-green-200 cursor-not-allowed opacity-80' 
                                                  : 'bg-blue-50 text-blue-700 border-blue-200 hover:border-blue-400 cursor-pointer'}`}
                                            title={isSuperAdmin 
                                              ? (isGiven ? `लगाईसकेको मिति: ${v.givenDateBs || ''} (सुपर एड्मिन: क्लिक गरी मिति सम्पादन/नलागेको/अन्यत्र बनाउनुहोस्)` : "खोपको विवरण अपडेट गर्नुहोस्")
                                              : (isGiven ? `लगाईसकेको मिति: ${v.givenDateBs || ''}` : "खोपको विवरण अपडेट गर्नुहोस्")}
                                        >
                                            <span className="mb-0.5 text-center leading-tight flex items-center gap-1">
                                              {isGivenToday && <Syringe size={8} className="text-emerald-700" />}
                                              {v.name}
                                            </span>
                                            <div className="flex flex-col text-[7px] font-normal leading-tight">
                                                <span className="flex items-center gap-0.5 opacity-70"><CalendarClock size={7}/> {getEffectiveVaccineScheduledBs(record, v)}</span>
                                                {v.givenDateBs && (
                                                  <span className={`flex flex-col gap-0.5 items-center font-bold ${isGivenToday ? 'text-emerald-900' : 'text-green-700'}`}>
                                                    <span className="flex items-center gap-0.5">
                                                      <CheckCircle2 size={7}/> {v.givenDateBs} {v.vaccinatedElsewhere && <span className="text-[6px] text-amber-800 bg-amber-50 px-0.5 rounded border border-amber-100 font-nepali">अन्यत्र</span>}
                                                    </span>
                                                    {v.vaccinationCenter && !v.vaccinatedElsewhere && (
                                                      <span className="text-[6px] text-blue-700 bg-blue-50 px-1 rounded border border-blue-100 font-nepali font-semibold truncate max-w-[85px]" title={`खोप केन्द्र: ${v.vaccinationCenter}`}>
                                                        {v.vaccinationCenter}
                                                      </span>
                                                    )}
                                                  </span>
                                                )}
                                            </div>
                                        </div>
                                      );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-2 items-center">
                          <button 
                            type="button"
                            onClick={() => setSelectedChildForCard(record)} 
                            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all font-nepali cursor-pointer"
                            title="खोप कार्ड तथा प्रमाणपत्र हेर्नुहोस् / प्रिन्ट गर्नुहोस्"
                          >
                            <Printer size={14} />
                            <span>कार्ड</span>
                          </button>
                          <button onClick={() => handleEditRecord(record)} className="text-primary-600 hover:bg-primary-50 p-2 rounded-full" title="सम्पादन"><Edit size={18} /></button>
                          <button onClick={() => handleDeleteRecord(record.id, getChildDisplayName(record))} className="text-red-600 hover:bg-red-50 p-2 rounded-full" title="हटाउनुहोस्"><Trash2 size={18} /></button>
                      </div>
                    </td>
                  </tr>
                );
              });
            })()}
              {filteredRecords.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-12 text-center text-slate-400 italic font-nepali">
                    {searchDob 
                      ? `छानिएको जन्म मिति (${searchDob}) मा कुनै पनि बालबालिकाको रेकर्ड भेटिएन (No record found for selected DOB).`
                      : filterMode === 'today' 
                      ? `आज (मिति: ${todayBs}) कुनै पनि बच्चालाई खोप लगाइएको छैन।`
                      : filterMode === 'fully_immunized'
                      ? 'पूर्ण खोप सुनिश्चित भएका कुनै पनि बच्चा भेटिएनन्।'
                      : filterMode === 'partially_immunized'
                      ? 'आंशिक / खोप बाँकी रहेका कुनै पनि बच्चा भेटिएनन्।'
                      : 'कुनै पनि बच्चाको खोप तालिका विवरण फेला परेन।'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedVaccineForUpdate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setSelectedVaccineForUpdate(null)}></div>
            <div className="relative bg-white rounded-xl shadow-xl w-full max-w-sm flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-200">
                <div className="px-6 py-4 border-b bg-blue-50 text-blue-800 flex justify-between items-center shrink-0">
                    <h3 className="font-bold font-nepali">
                      {selectedVaccineForUpdate.record.vaccines[selectedVaccineForUpdate.vaccineIndex]?.status === 'Given'
                        ? 'खोप विवरण सम्पादन (Edit Dose Details)'
                        : 'खोप स्थिति अपडेट'}
                    </h3>
                    <button onClick={() => setSelectedVaccineForUpdate(null)}><X size={20}/></button>
                </div>
                <div className="p-6 space-y-4 overflow-y-auto flex-1">
                    <div className="text-center bg-slate-50 p-3 rounded-lg border">
                        <h4 className="font-bold text-slate-800 text-sm">{getChildDisplayName(selectedVaccineForUpdate.record)}</h4>
                        <p className="text-xs font-bold text-blue-600 mt-1">{selectedVaccineForUpdate.record.vaccines[selectedVaccineForUpdate.vaccineIndex].name}</p>
                        <div className="mt-2">
                          {(() => {
                            const stock = generalSettings.vaccineInventory?.[selectedVaccineForUpdate.record.vaccines[selectedVaccineForUpdate.vaccineIndex].name] ?? 0;
                            return (
                              <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${stock > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                                उपलब्ध मौज्दात: {stock} Doses {stock === 0 ? '(0 स्टॉक - Warning)' : ''}
                              </span>
                            );
                          })()}
                        </div>
                    </div>
                    
                    <div className="space-y-2">
                        <div className="flex justify-between text-xs border-b pb-1">
                            <span className="text-slate-500">निर्धारित मिति (Scheduled):</span>
                            <span className="font-bold">{getEffectiveVaccineScheduledBs(selectedVaccineForUpdate.record, selectedVaccineForUpdate.record.vaccines[selectedVaccineForUpdate.vaccineIndex])}</span>
                        </div>
                        <NepaliDatePicker 
                            label="लगाएको वास्तविक मिति (Administered) *" 
                            value={modalGivenDateBs} 
                            onChange={setModalGivenDateBs} 
                            required
                        />
                        <div className="flex items-center gap-2 pt-1">
                            <input
                              type="checkbox"
                              id="modal-elsewhere"
                              checked={modalVaccinatedElsewhere}
                              onChange={(e) => setModalVaccinatedElsewhere(e.target.checked)}
                              className="w-4 h-4 text-green-600 border-slate-300 rounded focus:ring-green-500 cursor-pointer"
                            />
                            <label 
                              htmlFor="modal-elsewhere" 
                              className="text-xs font-bold text-slate-700 font-nepali cursor-pointer select-none"
                            >
                              अन्यत्र लगाएको (Vaccinated Elsewhere)
                            </label>
                        </div>

                        {!modalVaccinatedElsewhere ? (
                          <div className="space-y-1.5 pt-2 border-t border-slate-100">
                            <label className="text-xs font-bold text-slate-700 font-nepali flex items-center justify-between">
                              <span>खोप केन्द्र (Vaccination Center) <span className="text-red-500">*</span></span>
                              <span className="text-[10px] text-slate-400 font-normal">(डिफल्ट: दर्ता केन्द्र)</span>
                            </label>
                            <select
                              value={modalVaccinationCenter}
                              onChange={(e) => setModalVaccinationCenter(e.target.value)}
                              className="w-full text-xs font-nepali p-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none font-bold text-slate-800"
                              required
                            >
                              {(generalSettings.vaccinationCenters || ['मुख्य अस्पताल']).map((center) => (
                                <option key={center} value={center}>{center}</option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 font-nepali">
                            अन्यत्र (बाहिरको संस्था) मा लगाइएको खोप हाम्रो खोप केन्द्रको रिपोर्ट डोज गणनामा समावेश हुँदैन।
                          </div>
                        )}
                    </div>

                    {/* Option to Reset to Unvaccinated / Pending if already Given */}
                    {selectedVaccineForUpdate.record.vaccines[selectedVaccineForUpdate.vaccineIndex]?.status === 'Given' && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <button
                          type="button"
                          onClick={handleResetDoseToPending}
                          className="w-full py-2 px-3 bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 rounded-lg font-bold font-nepali transition-all text-xs flex items-center justify-center gap-1.5 shadow-xs"
                        >
                          <RotateCcw size={14} /> खोप नलागेको (Pending) बनाउनुहोस्
                        </button>
                        <p className="text-[10px] text-slate-500 text-center font-nepali">
                          (मिति वा अन्यत्र लगाएको परिवर्तन गर्न माथि सम्पादन गरी 'सुरक्षित गर्नुहोस्' थिच्नुहोस्)
                        </p>
                      </div>
                    )}
                </div>
                <div className="p-4 bg-slate-50 border-t flex gap-3 shrink-0">
                    <button onClick={() => setSelectedVaccineForUpdate(null)} className="flex-1 py-2 text-slate-600 font-bold border rounded-lg">रद्द</button>
                    <button onClick={handleUpdateDoseStatus} className="flex-1 py-2 bg-green-600 text-white font-bold rounded-lg shadow-sm hover:bg-green-700 transition-colors">सुरक्षित गर्नुहोस्</button>
                </div>
            </div>
        </div>
      )}

      {/* Duplicate-Name Soft Warning Confirmation Modal */}
      {pendingDuplicates && pendingDuplicates.length > 0 && pendingSaveData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => { setPendingDuplicates(null); setPendingSaveData(null); }}></div>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl flex flex-col max-h-[90vh] overflow-hidden border border-amber-200 animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-amber-500 text-white flex justify-between items-center shrink-0">
              <div className="flex items-center gap-2.5">
                <AlertTriangle size={22} className="text-amber-100" />
                <h3 className="font-bold text-lg font-nepali">सम्भावित पहिले नै दर्ता (Possibly Already Registered)</h3>
              </div>
              <button 
                onClick={() => { setPendingDuplicates(null); setPendingSaveData(null); }}
                className="text-white/80 hover:text-white hover:bg-amber-600 p-1 rounded-lg transition-colors"
                title="बन्द गर्नुहोस्"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 font-nepali">
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-sm">
                <p className="font-bold">
                  '{pendingSaveData.childName}' नाम गरेको बच्चा पहिले नै दर्ता भएको रेकर्डमा फेला पर्यो।
                </p>
                <p className="text-xs text-amber-800 mt-1">
                  कृपया तलका मिल्दाजुल्दा रेकर्डहरू जाँच गर्नुहोस्। यदि यो भिन्नै नयाँ बच्चा हो भने <strong>"हो, नयाँ दर्ता गर्नुहोस्"</strong> मा थिच्नुहोस्, वा विवरण सच्याउन <strong>"सच्याउनुहोस्"</strong> मा थिच्नुहोस्।
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">मिल्दाजुल्दा दर्ता विवरणहरू ({pendingDuplicates.length}):</h4>
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {pendingDuplicates.map((dup) => (
                    <div key={dup.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl hover:border-slate-300 transition-all text-xs text-slate-700">
                      <div className="flex justify-between items-start mb-1.5">
                        <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                          <Baby size={16} className="text-green-700" />
                          {getChildDisplayName(dup)}
                        </div>
                        <span className="font-mono font-bold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded">
                          दर्ता नं: {dup.regNo}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-200/60 text-[11px]">
                        <div><span className="text-slate-400">जन्म मिति:</span> <span className="font-mono font-bold text-slate-800">{dup.dobBs}</span></div>
                        <div><span className="text-slate-400">केन्द्र:</span> <span className="font-bold">{dup.vaccinationCenter || '-'}</span></div>
                        <div><span className="text-slate-400">अभिभावक:</span> {dup.motherName} (आमा) {dup.fatherName ? `/ ${dup.fatherName} (बुबा)` : ''}</div>
                        <div><span className="text-slate-400">ठेगाना/फोन:</span> {dup.address} {dup.phone ? `(${dup.phone})` : ''}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t flex flex-wrap gap-3 shrink-0 justify-end font-nepali">
              <button 
                type="button"
                onClick={() => { setPendingDuplicates(null); setPendingSaveData(null); }} 
                className="px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 font-bold border border-slate-300 rounded-xl transition-colors shadow-xs"
              >
                सच्याउनुहोस् (Correct)
              </button>
              <button 
                type="button"
                onClick={() => { 
                  if (pendingSaveData) finalizeSaveRecord(pendingSaveData); 
                }} 
                className="px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl shadow-md transition-all flex items-center gap-1.5"
              >
                <CheckCircle2 size={16} />
                हो, नयाँ दर्ता गर्नुहोस् (Yes, Register New)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Child Full Vaccination Status & Card Modal */}
      {selectedChildForCard && (() => {
            const vaccines = selectedChildForCard.vaccines || [];
            const totalCount = vaccines.length;
            const givenCount = getVaccinesGivenCount(vaccines);
            const pendingCount = totalCount - givenCount;
            const percent = getVaccinesStatusPercent(vaccines);
            const isFullFIC = totalCount > 0 && givenCount === totalCount;
            const completionDate = getCompletionDate(selectedChildForCard);

            return (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 no-print animate-in fade-in duration-200">
                    <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" onClick={() => setSelectedChildForCard(null)}></div>
                    <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-slate-100">
                        {/* Modal Header */}
                        <div className={`p-4 sm:p-5 border-b flex justify-between items-center text-white shrink-0 ${isFullFIC ? 'bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800' : 'bg-gradient-to-r from-indigo-700 via-blue-700 to-slate-800'}`}>
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-white/20 rounded-2xl backdrop-blur-md shadow-inner">
                                    {isFullFIC ? <ShieldCheck size={26} className="text-white" /> : <Syringe size={26} className="text-white" />}
                                </div>
                                <div>
                                    <h3 className="font-extrabold text-base sm:text-lg font-nepali leading-tight">
                                        {isFullFIC ? 'पूर्ण खोप सुनिश्चितता कार्ड (FIC Certificate)' : 'बालबालिकाको शुरु देखिको खोप स्थिति तथा कार्ड (Immunization History)'}
                                    </h3>
                                    <p className="text-xs text-white/80 font-nepali mt-0.5">
                                        {getChildDisplayName(selectedChildForCard)} ({selectedChildForCard.regNo}) • खोप प्रगति: {givenCount}/{totalCount} ({percent}%)
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button 
                                    onClick={() => handlePrintCard(selectedChildForCard)} 
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-white text-slate-800 hover:bg-slate-100 rounded-xl text-xs font-bold shadow-xs transition-all font-nepali cursor-pointer"
                                >
                                    <Printer size={15} /> प्रिन्ट गर्नुहोस्
                                </button>
                                <button 
                                    onClick={() => setSelectedChildForCard(null)} 
                                    className="p-1.5 hover:bg-white/20 rounded-xl text-white transition-colors cursor-pointer"
                                    title="बन्द गर्नुहोस्"
                                >
                                    <X size={20}/>
                                </button>
                            </div>
                        </div>
                        
                        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50">
                            {/* Certificate / Full History Card Content (Printable) */}
                            <div id="single-card-print-registration" className={`bg-white border-[3px] border-double ${isFullFIC ? 'border-teal-700' : 'border-indigo-700'} p-3.5 sm:p-4 rounded-xl shadow-sm text-slate-900 font-nepali overflow-hidden flex flex-col space-y-1.5`}>
                                {/* Header */}
                                <div className="print-card-header relative flex items-center justify-center pb-1 border-b border-slate-200 min-h-[48px]">
                                    {/* Top-Left Logo */}
                                    <div className="print-card-logo-container absolute left-0 top-0 flex items-center h-full">
                                        <img 
                                            src={generalSettings.logoUrl || "https://upload.wikimedia.org/wikipedia/commons/thumb/2/23/Emblem_of_Nepal.svg/1200px-Emblem_of_Nepal.svg.png"} 
                                            alt="Nepal Emblem" 
                                            className="print-card-logo h-10 w-10 sm:h-12 sm:w-12 object-contain" 
                                        />
                                    </div>
                                    {/* Header Titles 1, 2, 3, 4 from General Settings */}
                                    <div className="text-center w-full px-12 sm:px-14">
                                        <h1 className="text-sm sm:text-base font-black text-slate-900 uppercase leading-tight">{generalSettings.orgNameNepali}</h1>
                                        {generalSettings.subTitleNepali && (
                                            <h2 className="text-[11px] sm:text-xs font-bold text-slate-700 mt-0.5 leading-tight">{generalSettings.subTitleNepali}</h2>
                                        )}
                                        {generalSettings.subTitleNepali2 && (
                                            <h3 className="text-[10px] sm:text-[11px] font-semibold text-slate-600 leading-tight">{generalSettings.subTitleNepali2}</h3>
                                        )}
                                        {generalSettings.subTitleNepali3 && (
                                            <h4 className="text-[9.5px] sm:text-[10px] font-medium text-slate-600 leading-tight">{generalSettings.subTitleNepali3}</h4>
                                        )}
                                        {generalSettings.subTitleNepali4 && (
                                            <h5 className="text-[9px] sm:text-[9.5px] font-normal text-slate-500 leading-tight">{generalSettings.subTitleNepali4}</h5>
                                        )}
                                        <div className={`h-0.5 w-16 mx-auto my-0.5 rounded-full ${isFullFIC ? 'bg-teal-600' : 'bg-indigo-600'}`}></div>
                                        <h4 className={`text-[11px] sm:text-xs font-black ${isFullFIC ? 'text-teal-800' : 'text-indigo-800'}`}>
                                            {isFullFIC ? 'पूर्ण खोप सुनिश्चितता प्रमाणपत्र (FIC Certificate)' : 'बालबालिकाको सम्पूर्ण खोप विवरण तथा स्थिति कार्ड'}
                                        </h4>
                                    </div>
                                </div>

                                {/* Status Progress Overview */}
                                <div className={`py-1 px-2.5 rounded-lg border ${isFullFIC ? 'bg-teal-50/80 border-teal-200' : 'bg-indigo-50/70 border-indigo-100'}`}>
                                    {isFullFIC ? (
                                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                                            <div className="flex items-center gap-1">
                                                <CheckCircle2 size={14} className="text-teal-700 shrink-0" />
                                                <span className="font-bold text-teal-950">स्थिति: पूर्ण खोप प्राप्त बालबालिका (Fully Immunized Child)</span>
                                            </div>
                                            <div className="font-bold text-teal-900">
                                                <span>पूर्ण खोप सम्पन्न मिति: </span>
                                                <span className="font-mono font-black text-[11px] bg-teal-200/70 px-1.5 py-0.2 rounded border border-teal-300">{completionDate}</span>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-0.5">
                                            <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                                                <span className="font-bold text-indigo-950">खोप प्रगति स्थिति (Immunization Progress):</span>
                                                <div className="flex items-center gap-1.5 font-bold font-nepali text-[9.5px]">
                                                    <span className="text-emerald-700 bg-emerald-100/70 px-1.5 py-0.2 rounded">लगाएको: {givenCount}</span>
                                                    <span className="text-rose-700 bg-rose-100/70 px-1.5 py-0.2 rounded">बाँकी/छुटेको: {pendingCount}</span>
                                                    <span className="text-indigo-800 bg-indigo-100/70 px-1.5 py-0.2 rounded font-mono">जम्मा: {totalCount} ({percent}%)</span>
                                                </div>
                                            </div>
                                            <div className="w-full bg-slate-200 h-1 rounded-full overflow-hidden">
                                                <div 
                                                    className="bg-indigo-600 h-1 rounded-full transition-all duration-300"
                                                    style={{ width: `${percent}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Child & Guardian Info Grid */}
                                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 py-1 px-2.5 text-[10px] border border-slate-200 bg-slate-50/40 rounded-lg">
                                    <div className="space-y-0.5">
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">दर्ता नम्बर (Reg No):</span> 
                                            <span className="font-bold text-indigo-800 font-mono text-[10.5px]">{selectedChildForCard.regNo}</span>
                                        </p>
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">बच्चाको नाम:</span> 
                                            <span className="font-bold text-slate-900">{getChildDisplayName(selectedChildForCard)}</span>
                                        </p>
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">जन्म मिति (DOB):</span> 
                                            <span className="font-bold text-slate-800">
                                                {selectedChildForCard.dobBs} <span className="text-[9px] text-slate-500 font-normal">({calculateAge(selectedChildForCard.dobBs)})</span>
                                            </span>
                                        </p>
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">लिङ्ग (Gender):</span> 
                                            <span className="font-bold">{selectedChildForCard.gender === 'Male' ? 'बालक (Male)' : selectedChildForCard.gender === 'Female' ? 'बालिका (Female)' : 'अन्य (Other)'}</span>
                                        </p>
                                        <p className="flex justify-between">
                                            <span className="text-slate-500">दर्ता मिति:</span> 
                                            <span className="font-mono">{selectedChildForCard.regDateBs || '-'}</span>
                                        </p>
                                    </div>
                                    <div className="space-y-0.5">
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">आमाको नाम:</span> 
                                            <span className="font-bold text-slate-900">{selectedChildForCard.motherName || '-'}</span>
                                        </p>
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">बुबाको नाम:</span> 
                                            <span className="font-bold text-slate-900">{selectedChildForCard.fatherName || '-'}</span>
                                        </p>
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">ठेगाना:</span> 
                                            <span className="font-bold text-slate-800 text-right truncate max-w-[180px]">{selectedChildForCard.address}{selectedChildForCard.isOtherAddress ? ' (अन्य ठेगाना)' : ''}</span>
                                        </p>
                                        <p className="flex justify-between border-b border-slate-100 pb-0.5">
                                            <span className="text-slate-500">सम्पर्क फोन:</span> 
                                            <span className="font-bold font-mono text-slate-800">{selectedChildForCard.phone || '-'}</span>
                                        </p>
                                        <p className="flex justify-between">
                                            <span className="text-slate-500">खोप केन्द्र:</span> 
                                            <span className="font-bold text-blue-700 truncate max-w-[180px]">{selectedChildForCard.vaccinationCenter || '-'}</span>
                                        </p>
                                    </div>
                                </div>

                                {/* Full Vaccine Schedule & History Table */}
                                <div className="space-y-0.5">
                                    <h4 className="text-center font-extrabold text-slate-800 text-[10px] uppercase tracking-wide my-0.2">
                                        शुरु देखिको सम्पूर्ण खोप विवरण तथा तालिका (Complete Immunization Schedule & Status)
                                    </h4>
                                    <div className="border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
                                        <table className="w-full text-[10px] text-left border-collapse">
                                            <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                                                <tr>
                                                    <th className="px-2 py-0.5 text-center w-7">क्र.सं.</th>
                                                    <th className="px-2 py-0.5">उमेर / समूह (Cluster)</th>
                                                    <th className="px-2 py-0.5">खोपको नाम (Vaccine)</th>
                                                    <th className="px-2 py-0.5 text-center">तालिका मिति (BS)</th>
                                                    <th className="px-2 py-0.5 text-center">लगाएको मिति (BS)</th>
                                                    <th className="px-2 py-0.5 text-center">स्थान / कैफियत</th>
                                                    <th className="px-2 py-0.5 text-center">स्थिति (Status)</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {vaccines.map((v, i) => {
                                                    const effSchedBs = getEffectiveVaccineScheduledBs(selectedChildForCard, v);
                                                    const isGiven = v.status === 'Given';
                                                    const isOverdue = !isGiven && effSchedBs && effSchedBs < todayBs;

                                                    return (
                                                        <tr key={i} className={`hover:bg-slate-50/80 transition-colors ${isGiven ? 'bg-emerald-50/20' : isOverdue ? 'bg-rose-50/30' : ''}`}>
                                                            <td className="px-2 py-0.5 text-center font-mono text-slate-400 text-[9.5px]">{i + 1}</td>
                                                            <td className="px-2 py-0.5 font-medium text-slate-600 text-[9.5px]">{v.cluster || '-'}</td>
                                                            <td className="px-2 py-0.5 font-bold text-slate-900 text-[10px] flex items-center gap-1">
                                                                <Syringe size={10} className={isGiven ? 'text-emerald-600' : isOverdue ? 'text-rose-500' : 'text-blue-500'} />
                                                                <span>{v.name}</span>
                                                            </td>
                                                            <td className="px-2 py-0.5 text-center font-mono text-slate-600 text-[10px]">{effSchedBs || '-'}</td>
                                                            <td className="px-2 py-0.5 text-center font-mono font-bold text-[10px]">
                                                                {v.givenDateBs ? (
                                                                    <span className="text-emerald-800">{v.givenDateBs}</span>
                                                                ) : (
                                                                    <span className="text-slate-300 font-normal">-</span>
                                                                )}
                                                            </td>
                                                            <td className="px-2 py-0.5 text-center text-[9px]">
                                                                {v.vaccinatedElsewhere ? (
                                                                    <span className="bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded-full font-semibold border border-amber-200">
                                                                        अन्यत्र लगाएको
                                                                    </span>
                                                                ) : isGiven ? (
                                                                    <span className="text-slate-600 font-medium">यस संस्थामा</span>
                                                                ) : (
                                                                    <span className="text-slate-400">-</span>
                                                                )}
                                                            </td>
                                                            <td className="px-2 py-0.5 text-center">
                                                                {isGiven ? (
                                                                    <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-100/80 px-1.5 py-0.2 rounded-full text-[9px] font-bold border border-emerald-200">
                                                                        <CheckCircle2 size={9} className="text-emerald-600" /> लगाएको (Given)
                                                                    </span>
                                                                ) : isOverdue ? (
                                                                    <span className="inline-flex items-center gap-1 text-rose-800 bg-rose-100/80 px-1.5 py-0.2 rounded-full text-[9px] font-bold border border-rose-200">
                                                                        <Clock size={9} className="text-rose-600" /> छुटेको (Overdue)
                                                                    </span>
                                                                ) : (
                                                                    <span className="inline-flex items-center gap-1 text-blue-800 bg-blue-100/70 px-1.5 py-0.2 rounded-full text-[9px] font-bold border border-blue-200">
                                                                        <CalendarClock size={9} className="text-blue-600" /> बाँकी (Pending)
                                                                    </span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                {/* Bottom Certification Text */}
                                <div className="text-center pt-0.5">
                                    <p className="text-[9.5px] font-semibold text-slate-700 leading-tight italic px-2">
                                        {isFullFIC
                                            ? '"प्रमाणित गरिन्छ कि माथि उल्लेखित बच्चाले १५ महिना भित्र पाउनुपर्ने सबै खोपहरू पूर्ण रूपमा प्राप्त गरिसकेको छ।"'
                                            : '"माथि उल्लेखित बच्चाको खोप तालिका तथा स्थिति यस स्वास्थ्य संस्थाको अभिलेख अनुसार अद्यावधिक गरिएको छ।"'}
                                    </p>
                                </div>

                                {/* Official Signatures */}
                                <div className="mt-1 grid grid-cols-2 gap-x-12 text-[10px] font-bold px-6 pt-0.5">
                                    <div className="text-center">
                                        <div className="h-5 flex items-end justify-center mb-0.5">
                                            <div className="w-36 border-b border-slate-800"></div>
                                        </div>
                                        <p className="text-slate-800">स्वास्थ्यकर्मीको हस्ताक्षर / नाम</p>
                                    </div>
                                    <div className="text-center">
                                        <div className="h-5 flex items-end justify-center mb-0.5">
                                            <div className="w-36 border-b border-slate-800"></div>
                                        </div>
                                        <p className="text-slate-800">संस्था प्रमुखको हस्ताक्षर / छाप</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            );
        })()}
    </div>
  );
};