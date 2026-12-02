import assert from 'node:assert/strict';
import {
  normalizeFiscalYear,
  areFiscalYearsEqual,
  getPreviousFiscalYearKey,
  normalizeBsDate,
  getMonthFromBsDate,
  mapVaccineCodeToMonthlyKey,
  toDoses,
  calculateWastagePercent,
  calculateBalance,
} from './vaccineInventoryUtils';

// 1. FY normalization: २०८२/०८३, 2082/083, 2082-083 all equal
assert.equal(normalizeFiscalYear('२०८२/०८३'), '2082-083');
assert.equal(normalizeFiscalYear('2082/083'), '2082-083');
assert.equal(normalizeFiscalYear('2082-083'), '2082-083');
assert.equal(areFiscalYearsEqual('२०८२/०८३', '2082/083'), true);
assert.equal(areFiscalYearsEqual('२०८२/०८३', '2082-083'), true);
assert.equal(areFiscalYearsEqual('2082/083', '2081/082'), false);
assert.equal(getPreviousFiscalYearKey('2082/083'), '2081-082');
assert.equal(getPreviousFiscalYearKey('२०८२-०८३'), '2081-082');

// 2. BS date -> month name (4=साउन ... 3=असार)
assert.equal(getMonthFromBsDate('2082-04-01'), 'साउन');
assert.equal(getMonthFromBsDate('२०८२/०५/१५'), 'भदौ');
assert.equal(getMonthFromBsDate('2082-06-10'), 'असोज');
assert.equal(getMonthFromBsDate('2082-07-10'), 'कात्तिक');
assert.equal(getMonthFromBsDate('2082-08-10'), 'मंसिर');
assert.equal(getMonthFromBsDate('2082-09-10'), 'पुस');
assert.equal(getMonthFromBsDate('2082-10-10'), 'माघ');
assert.equal(getMonthFromBsDate('2082-11-10'), 'फागुन');
assert.equal(getMonthFromBsDate('2082-12-10'), 'चैत');
assert.equal(getMonthFromBsDate('2083-01-10'), 'वैशाख');
assert.equal(getMonthFromBsDate('2083-02-10'), 'जेठ');
assert.equal(getMonthFromBsDate('2083-03-32'), 'असार');
assert.equal(normalizeBsDate('२०८२/५/९'), '2082-05-09');

// 3. vaccineCode -> key mapping
assert.equal(mapVaccineCodeToMonthlyKey('BCG'), 'BCG');
assert.equal(mapVaccineCodeToMonthlyKey('DPT_HEPB_HIB_1'), 'DPT');
assert.equal(mapVaccineCodeToMonthlyKey('DPT_HEPB_HIB_3'), 'DPT');
assert.equal(mapVaccineCodeToMonthlyKey('OPV_2'), 'OPV');
assert.equal(mapVaccineCodeToMonthlyKey('ROTA_1'), 'Rota');
assert.equal(mapVaccineCodeToMonthlyKey('PCV_3'), 'PCV');
assert.equal(mapVaccineCodeToMonthlyKey('FIPV_1'), 'FIPV');
assert.equal(mapVaccineCodeToMonthlyKey('MR_2'), 'MR');
assert.equal(mapVaccineCodeToMonthlyKey('JE'), 'JE');
assert.equal(mapVaccineCodeToMonthlyKey('TYPHOID'), 'Typhoid');
assert.equal(mapVaccineCodeToMonthlyKey('HPV'), 'HPV');
assert.equal(mapVaccineCodeToMonthlyKey('TD1'), 'TD');
assert.equal(mapVaccineCodeToMonthlyKey('TD_BOOSTER'), 'TD');

// 4. VIAL -> dose conversion
assert.equal(toDoses(30, 'DOSE', 20), 30);
assert.equal(toDoses(2, 'VIAL', 20), 40);
assert.equal(toDoses(3, 'vial', 10), 30);
assert.equal(toDoses(5, 'VIAL', 0), 5);

// 5. Wastage % and balance math
// 30 BCG used and 5 wasted -> 14.2857% (~14.3%)
const wastagePct = calculateWastagePercent(30, 5);
assert.equal(wastagePct.toFixed(1), '14.3');
assert.equal(calculateWastagePercent(0, 0), 0);

// Balance math: opening + received - expended (allows 0 and negative)
assert.equal(calculateBalance(0, 200, 0), 200);
assert.equal(calculateBalance(50, 200, 35), 215);
assert.equal(calculateBalance(0, 100, 100), 0);
assert.equal(calculateBalance(10, 20, 45), -15);

console.log('All vaccineInventoryUtils tests passed!');
