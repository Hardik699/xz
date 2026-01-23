import { RequestHandler } from 'express';
import { getDatabase, getConnectionError } from '../db';
import { UploadSalesResponse, SalesReportResponse, SalesReportRow } from '@shared/api';
import * as XLSX from 'xlsx';

// Global state to track upload progress
let uploadProgress = {
  isProcessing: false,
  currentRow: 0,
  totalRows: 0,
  startTime: 0,
};

export const handleUploadSales: RequestHandler = async (req, res) => {
  try {
    console.log('🚀 Sales upload started');
    
    const connectionError = getConnectionError();
    if (connectionError) {
      return res.status(503).json({
        success: false,
        processedRows: 0,
        skippedRows: 0,
        errors: [],
        error: 'Database not connected: ' + connectionError.message,
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        processedRows: 0,
        skippedRows: 0,
        errors: [],
        error: 'No file uploaded',
      });
    }

    const db = getDatabase();
    const fileBuffer = req.file.buffer;

    // Parse Excel/CSV file
    const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(worksheet) as Record<string, any>[];
    
    // Initialize progress tracking
    uploadProgress = {
      isProcessing: true,
      currentRow: 0,
      totalRows: rows.length,
      startTime: Date.now(),
    };

    console.log(`📊 Parsed ${rows.length} rows from file`);
    if (rows.length > 0) {
      console.log('📋 Column names:', Object.keys(rows[0]));
      console.log('📝 First row data:', JSON.stringify(rows[0]));
    }

    const variationsCollection = db.collection('variations');
    const itemsCollection = db.collection('items');
    const salesCollection = db.collection('sales_summary');
    const logsCollection = db.collection('sales_logs');

    // Helper function to find a column value by key (case-insensitive, flexible)
    const findColumnValue = (row: Record<string, any>, ...possibleKeys: string[]): string => {
      // 1. Try exact key matches
      for (const key of possibleKeys) {
        if (key in row && row[key] !== null && row[key] !== undefined) {
          const val = String(row[key]).trim();
          if (val !== '') return val;
        }
      }

      // 2. Try case-insensitive match
      const lowerKeys = possibleKeys.map(k => k.toLowerCase());
      for (const key in row) {
        if (lowerKeys.includes(key.toLowerCase()) && row[key] !== null && row[key] !== undefined) {
          const val = String(row[key]).trim();
          if (val !== '') return val;
        }
      }

      // 3. Try normalized match (remove spaces, underscores, dashes)
      const normalizedKeys = possibleKeys.map(k => k.toLowerCase().replace(/[\s_-]/g, ''));
      for (const key in row) {
        const normalized = key.toLowerCase().replace(/[\s_-]/g, '');
        if (normalizedKeys.includes(normalized) && row[key] !== null && row[key] !== undefined) {
          const val = String(row[key]).trim();
          if (val !== '') return val;
        }
      }

      return '';
    };

    const errors: Array<{ row: number; sapCode: string; reason: string }> = [];
    let processedRows = 0;

    // Load all variations into memory with item data for faster lookup
    const allVariations = await variationsCollection.find({}).toArray();
    const itemsMap = new Map();
    for (const item of await itemsCollection.find({}).toArray()) {
      itemsMap.set(item.itemId, item);
    }

    const variationMap = new Map();
    for (const v of allVariations) {
      const item = itemsMap.get(v.itemId);
      variationMap.set(v.sapCode, { ...v, item });
    }

    // Structure to hold sales data before update
    interface SalesUpdateRecord {
      itemId: string;
      itemName: string;
      itemType: 'Namkeen' | 'Sweet' | 'Food';
      sapCode: string;
      weight: number;
      unit: 'gms' | 'kg';
      area: 'Dining' | 'Parcel' | 'Swiggy' | 'Zomato';
      qty: number;
    }

    const salesUpdates: Map<string, SalesUpdateRecord[]> = new Map();
    const logsToInsert: any[] = [];
    const logInterval = Math.max(100, Math.floor(rows.length / 20)); // Log every 5% of progress

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
      const row = rows[rowIndex];

      // Update progress tracking
      uploadProgress.currentRow = rowIndex + 1;
      
      // Progress logging every N rows
      if (rowIndex % logInterval === 0 && rowIndex > 0) {
        const elapsedSec = Math.round((Date.now() - uploadProgress.startTime) / 1000);
        const rowsPerSec = rowIndex / elapsedSec;
        const remainingSec = Math.round((rows.length - rowIndex) / rowsPerSec);
        console.log(`⏳ Processing... ${rowIndex}/${rows.length} rows (${Math.round((rowIndex / rows.length) * 100)}%) - ETA: ${remainingSec}s`);
      }

      if (!row || Object.keys(row).length === 0) {
        continue;
      }

      // Debug: Log first row columns
      if (rowIndex === 0) {
        console.log('📋 CSV Columns found:', Object.keys(row));
        console.log(`📊 Total rows to process: ${rows.length}`);
      }

      const sapCode = findColumnValue(row, 'SAP Code', 'sapCode', 'SAPCode', 'sap_code', 'SAP_CODE', 'SAP');
      const qtyStr = findColumnValue(row, 'Quantity', 'qty', 'Qty', 'QTY', 'quantity', 'QTY_SOLD', 'qty_sold', 'item_quantity', 'itemQuantity', 'Item Quantity');
      const areaStr = findColumnValue(row, 'Area', 'area', 'AREA');

      if (rowIndex === 0) {
        console.log('🔍 Parsed values - SAP:', sapCode, '| QTY:', qtyStr, '| AREA:', areaStr);
      }

      const qtyValue = qtyStr ? parseFloat(qtyStr) : null;
      // Preserve fractional quantities (do not floor) so weight calculations remain accurate
      const qty = qtyValue !== null && !isNaN(qtyValue) ? qtyValue : null;

      if (!sapCode) {
        errors.push({
          row: rowIndex + 1,
          sapCode: '',
          reason: 'SAP Code is missing',
        });
        continue;
      }

      if (qty === null || isNaN(qty)) {
        errors.push({
          row: rowIndex + 1,
          sapCode,
          reason: 'Quantity must be a valid number',
        });
        continue;
      }

      if (qty < 0) {
        errors.push({
          row: rowIndex + 1,
          sapCode,
          reason: 'Quantity cannot be negative',
        });
        continue;
      }

      if (!areaStr) {
        errors.push({
          row: rowIndex + 1,
          sapCode,
          reason: 'Area field is missing',
        });
        continue;
      }

      const variationData = variationMap.get(sapCode);

      if (!variationData) {
        errors.push({
          row: rowIndex + 1,
          sapCode,
          reason: 'SAP Code not found in system',
        });
        continue;
      }

      // Normalize area (accept common synonyms like 'home delivery', 'delivery', 'takeaway')
      const normalizedArea = areaStr.toLowerCase().trim();
      let recordedArea: 'Dining' | 'Parcel' | 'Swiggy' | 'Zomato' = 'Dining';

      if (normalizedArea === 'zomato') {
        recordedArea = 'Zomato';
      } else if (normalizedArea === 'swiggy') {
        recordedArea = 'Swiggy';
      } else if (
        normalizedArea === 'parcel' ||
        normalizedArea.includes('parcel') ||
        normalizedArea.includes('home') ||
        normalizedArea.includes('delivery') ||
        normalizedArea.includes('home delivery') ||
        normalizedArea.includes('home_delivery') ||
        normalizedArea.includes('home-delivery') ||
        normalizedArea.includes('takeaway') ||
        normalizedArea.includes('take away') ||
        normalizedArea.includes('take-away')
      ) {
        // Map home delivery / delivery / takeaway to Parcel
        recordedArea = 'Parcel';
      } else if (
        normalizedArea === 'dining' ||
        normalizedArea === 'dine_in' ||
        normalizedArea === 'dine in' ||
        normalizedArea === 'dinig' ||
        normalizedArea.includes('dine')
      ) {
        recordedArea = 'Dining';
      } else {
        errors.push({
          row: rowIndex + 1,
          sapCode,
          reason: `Unknown area type: ${areaStr}. Expected: Dining, Parcel, Swiggy, or Zomato`,
        });
        continue;
      }

      // Create sales update record
      const salesRecord: SalesUpdateRecord = {
        itemId: variationData.itemId,
        itemName: variationData.item.name,
        itemType: variationData.item.itemType,
        sapCode,
        weight: variationData.weight,
        unit: variationData.unit,
        area: recordedArea,
        qty,
      };

      const key = `${sapCode}`;
      if (!salesUpdates.has(key)) {
        salesUpdates.set(key, []);
      }
      salesUpdates.get(key)!.push(salesRecord);

      logsToInsert.push({
        sapCode,
        itemId: variationData.itemId,
        itemName: variationData.item.name,
        itemType: variationData.item.itemType,
        weight: variationData.weight,
        unit: variationData.unit,
        qty,
        area: recordedArea,
        uploadedAt: new Date(),
      });

      processedRows++;
    }

    // Update sales collection with area-wise tracking (per variation/SAP code)
    if (salesUpdates.size > 0) {
      const bulkOps: any[] = [];

      for (const [sapCode, records] of salesUpdates) {
        // Group by area and calculate totals
        const areaQty = {
          'Dining': 0,
          'Parcel': 0,
          'Swiggy': 0,
          'Zomato': 0,
        };

        for (const record of records) {
          areaQty[record.area] += record.qty;
        }

        const firstRecord = records[0];

        bulkOps.push({
          updateOne: {
            filter: { sapCode },
            update: {
              $inc: {
                diningQty: areaQty.Dining,
                parcelQty: areaQty.Parcel,
                swiggyQty: areaQty.Swiggy,
                zomatoQty: areaQty.Zomato,
                totalQty: areaQty.Dining + areaQty.Parcel + areaQty.Swiggy + areaQty.Zomato,
              },
              $set: {
                itemId: firstRecord.itemId,
                itemName: firstRecord.itemName,
                itemType: firstRecord.itemType,
                sapCode: firstRecord.sapCode,
                weight: firstRecord.weight,
                unit: firstRecord.unit,
              },
            },
            upsert: true,
          },
        });
      }

      if (bulkOps.length > 0) {
        await salesCollection.bulkWrite(bulkOps);
      }
    }

    // Batch insert logs
    if (logsToInsert.length > 0) {
      await logsCollection.insertMany(logsToInsert);
    }

    console.log(`✅ Upload completed! Processed: ${processedRows} | Skipped: ${errors.length} | Success Rate: ${((processedRows / rows.length) * 100).toFixed(2)}%`);

    const response: UploadSalesResponse = {
      success: errors.length === 0 || processedRows > 0,
      processedRows,
      skippedRows: errors.length,
      errors,
    };

    res.json(response);
  } catch (error) {
    console.error('💥 Error uploading sales:', error);
    const errorMsg = error instanceof Error ? error.message : 'Failed to upload sales';
    return res.status(500).json({
      success: false,
      processedRows: 0,
      skippedRows: 0,
      errors: [],
      error: errorMsg,
    });
  }
};

export const handleGetSalesReport: RequestHandler = async (_req, res) => {
  try {
    const connectionError = getConnectionError();
    if (connectionError) {
      res.status(503).json({
        error: 'Database not connected: ' + connectionError.message,
      });
      return;
    }

    const db = getDatabase();
    const salesCollection = db.collection('sales_summary');
    const variationsCollection = db.collection('variations');
    const itemsCollection = db.collection('items');
    const categoriesCollection = db.collection('categories');

    const salesSummaries = await salesCollection.find({}).toArray();

    const report: SalesReportRow[] = [];

    for (const sales of salesSummaries) {
      const item = await itemsCollection.findOne({ itemId: sales.itemId });
      if (!item) continue;

      const category = await categoriesCollection.findOne({ _id: item.categoryId });

      // Get the specific variation by sapCode
      const variation = await variationsCollection.findOne({ sapCode: sales.sapCode });
      if (!variation) continue;

      // For this variation, create a report row
      let finalQtyOrKg = 0;

      // Case-wise calculation logic
      if (item.itemType === 'Sweet') {
        // Convert to KG: (weight_in_grams * qty) / 1000
        const weightInGrams = variation.unit === 'kg' ? variation.weight * 1000 : variation.weight;
        const totalQty = (sales.diningQty || 0) + (sales.parcelQty || 0) + (sales.swiggyQty || 0) + (sales.zomatoQty || 0);
        finalQtyOrKg = (weightInGrams * totalQty) / 1000;
      } else {
        // Namkeen & Food: No conversion, show qty
        finalQtyOrKg = (sales.diningQty || 0) + (sales.parcelQty || 0) + (sales.swiggyQty || 0) + (sales.zomatoQty || 0);
      }

      report.push({
        itemName: item.name,
        itemType: item.itemType,
        categoryName: category?.name || 'Unknown',
        weight: variation.weight,
        unit: variation.unit,
        diningQty: sales.diningQty || 0,
        parcelQty: sales.parcelQty || 0,
        onlineQty: (sales.swiggyQty || 0) + (sales.zomatoQty || 0),
        finalQtyOrKg: item.itemType === 'Sweet' ? Math.round(finalQtyOrKg * 100) / 100 : finalQtyOrKg,
      });
    }

    // Sort by item name
    report.sort((a, b) => a.itemName.localeCompare(b.itemName));

    const totalQty = report.reduce((sum, row) => sum + row.finalQtyOrKg, 0);

    const response: SalesReportResponse = {
      report,
      totalItems: report.length,
      totalQty,
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to fetch sales report',
    });
  }
};

export const handleGetUploadProgress: RequestHandler = async (_req, res) => {
  res.json({
    isProcessing: uploadProgress.isProcessing,
    currentRow: uploadProgress.currentRow,
    totalRows: uploadProgress.totalRows,
    percentage: uploadProgress.totalRows > 0 ? Math.round((uploadProgress.currentRow / uploadProgress.totalRows) * 100) : 0,
  });
};
export const handleResetSalesData: RequestHandler = async (_req, res) => {
  try {
    const connectionError = getConnectionError();
    if (connectionError) {
      res.status(503).json({ error: 'Database not connected: ' + connectionError.message });
      return;
    }

    const db = getDatabase();
    const salesCollection = db.collection('sales_summary');
    const logsCollection = db.collection('sales_logs');

    // Clear all sales data
    await salesCollection.deleteMany({});
    await logsCollection.deleteMany({});

    res.json({ success: true, message: 'Sales data has been reset' });
  } catch (error) {
    console.error('Error resetting sales data:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to reset sales data' });
  }
};
