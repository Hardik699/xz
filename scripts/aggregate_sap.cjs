const fs = require('fs');
const path = require('path');
const file = process.argv[2];
const sap = process.argv[3];
if (!file || !sap) {
  console.error('Usage: node aggregate_sap.cjs <csv-file-path> <sapCode>');
  process.exit(2);
}
try {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);
  const areas = { Dining:0, Parcel:0, Swiggy:0, Zomato:0, Unknown:0 };
  let totalQty = 0;
  let rows = 0;
  for (const line of lines) {
    if (!line.includes(sap)) continue;
    const cols = line.split(',');
    if (cols.length < 4) continue;
    const sapField = cols[cols.length-4] ? cols[cols.length-4].trim() : '';
    if (sapField !== sap) continue;
    const qtyStr = cols[cols.length-2] ? cols[cols.length-2].trim() : '';
    const qty = parseFloat(qtyStr.replace(/[^0-9.\-]/g, ''));
    if (isNaN(qty)) continue;
    rows++;
    totalQty += qty;
    const lower = line.toLowerCase();
    if (lower.includes(',dine in,') || lower.includes(',dine in') || lower.includes(',dine in,') || lower.includes(',dine in ' ) || lower.includes(',dine in')) {
      areas.Dining += qty;
    } else if (lower.includes(',pick up,') || lower.includes(',pick up') || lower.includes(',parcel,') || lower.includes(',parcel')) {
      areas.Parcel += qty;
    } else if (lower.includes('swiggy')) {
      areas.Swiggy += qty;
    } else if (lower.includes('zomato')) {
      areas.Zomato += qty;
    } else {
      areas.Unknown += qty;
    }
  }
  console.log('SAP:', sap);
  console.log('Rows found:', rows);
  console.log('Total quantity (sum of item_quantity):', totalQty);
  console.log('Area breakdown:');
  Object.keys(areas).forEach(a => console.log(`  ${a}: ${areas[a]}`));
  console.log('Total (rounded 3 decimals):', Math.round(totalQty*1000)/1000);
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
