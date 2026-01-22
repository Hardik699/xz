import { RequestHandler } from 'express';
import { getDatabase, getConnectionError } from '../db';
import { UploadSalesResponse, SalesReportResponse, SalesReportRow } from '@shared/api';
import * as XLSX from 'xlsx';

export const handleUploadSales: RequestHandler = async (req, res) => {
  try {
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

    const variationsCollection = db.collection('variations');
    const salesCollection = db.collection('sales_summary');
    const logsCollection = db.collection('sales_logs');

    // Helper function to find a column value by key (case-insensitive, handles various formats)
    const findColumnValue = (row: Record<string, any>, ...possibleKeys: string[]): string => {
      // First, try exact matches
      for (const key of possibleKeys) {
        if (key in row && row[key] !== null && row[key] !== undefined) {
          return String(row[key]).trim();
        }
      }

      // Then try case-insensitive match
      const lowerKeys = possibleKeys.map(k => k.toLowerCase());
      for (const key in row) {
        if (lowerKeys.includes(key.toLowerCase()) && row[key] !== null && row[key] !== undefined) {
          return String(row[key]).trim();
        }
      }

      // Try removing spaces and special characters
      const normalizedKeys = possibleKeys.map(k => k.toLowerCase().replace(/[\s_-]/g, ''));
      for (const key in row) {
        const normalized = key.toLowerCase().replace(/[\s_-]/g, '');
        if (normalizedKeys.includes(normalized) && row[key] !== null && row[key] !== undefined) {
          return String(row[key]).trim();
        }
      }

      return '';
    };

    const errors: Array<{ row: number; sapCode: string; reason: string }> = [];
    let processedRows = 0;

    // Load all variations into memory for faster lookup
    const allVariations = await variationsCollection.find({}).toArray();
    const variationMap = new Map(
      allVariations.map((v: any) => [v.sapCode, v])
    );

    // Batch operations for faster processing
    const updateOps: Array<{ itemId: string; updateField: string; qty: number }> = [];
    const logOps: Array<{ sapCode: string; qty: number; areaType: string }> = [];

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
      const row = rows[rowIndex];

      // Skip completely empty rows
      if (!row || Object.keys(row).length === 0) {
        continue;
      }

      const sapCode = findColumnValue(row, 'SAP Code', 'sapCode', 'SAPCode', 'sap_code', 'SAP_Code');
      const qtyStr = findColumnValue(row, 'Quantity', 'qty', 'Qty', 'quantity', 'item_quantity', 'itemQuantity', 'item quantity');
      const areaStr = findColumnValue(row, 'Area', 'area', 'Area Type', 'areaType', 'area_type');

      // Parse quantity - handle decimals and convert to int
      const qtyValue = qtyStr ? parseFloat(qtyStr) : null;
      const qty = qtyValue !== null && !isNaN(qtyValue) ? Math.floor(qtyValue) : null;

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

      // Get variation from memory cache
      const variation = variationMap.get(sapCode);

      if (!variation) {
        errors.push({
          row: rowIndex + 1,
          sapCode,
          reason: 'SAP Code not found in system',
        });
        continue;
      }

      // Determine which field to increment based on area from CSV row
      const normalizedArea = areaStr.toLowerCase().trim();
      let updateField = '';
      let recordedAreaType = '';

      if (normalizedArea === 'zomato' || normalizedArea === 'swiggy') {
        updateField = 'onlineQty';
        recordedAreaType = 'ONLINE';
      } else if (normalizedArea === 'parcel') {
        updateField = 'parcelQty';
        recordedAreaType = 'PARCEL';
      } else if (normalizedArea === 'dinig' || normalizedArea === 'dining' || normalizedArea === 'dine_in' || normalizedArea === 'dine in') {
        updateField = 'dineInQty';
        recordedAreaType = 'DINE_IN';
      } else {
        errors.push({
          row: rowIndex + 1,
          sapCode,
          reason: `Unknown area type: ${areaStr}. Expected: dining, zomato, swiggy, or parcel`,
        });
        continue;
      }

      // Batch the operations
      updateOps.push({
        itemId: variation.itemId,
        updateField,
        qty,
      });

      logOps.push({
        sapCode,
        qty,
        areaType: recordedAreaType,
      });

      processedRows++;
    }

    // Execute batch updates
    if (updateOps.length > 0) {
      const itemQtyMap = new Map<string, { [key: string]: number }>();

      for (const op of updateOps) {
        if (!itemQtyMap.has(op.itemId)) {
          itemQtyMap.set(op.itemId, { dineInQty: 0, onlineQty: 0, parcelQty: 0, totalQty: 0 });
        }
        const qty = itemQtyMap.get(op.itemId)!;
        qty[op.updateField as any] = (qty[op.updateField as any] || 0) + op.qty;
        qty.totalQty += op.qty;
      }

      // Update all items in one batch
      const bulkWriteOps = Array.from(itemQtyMap.entries()).map(([itemId, qtyUpdates]) => ({
        updateOne: {
          filter: { itemId },
          update: { $inc: qtyUpdates },
          upsert: true,
        },
      }));

      if (bulkWriteOps.length > 0) {
        await salesCollection.bulkWrite(bulkWriteOps as any);
      }
    }

    // Batch insert logs
    if (logOps.length > 0) {
      const logsWithTimestamp = logOps.map((op) => ({
        ...op,
        uploadedAt: new Date(),
      }));
      await logsCollection.insertMany(logsWithTimestamp);
    }

    const response: UploadSalesResponse = {
      success: errors.length === 0 || processedRows > 0,
      processedRows,
      skippedRows: errors.length,
      errors,
    };

    res.json(response);
  } catch (error) {
    console.error('Error uploading sales:', error);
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
    const itemsCollection = db.collection('items');
    const categoriesCollection = db.collection('categories');
    const salesCollection = db.collection('sales_summary');

    const salesSummaries = await salesCollection.find({}).toArray();

    const report: SalesReportRow[] = await Promise.all(
      salesSummaries.map(async (sales: any) => {
        const item = await itemsCollection.findOne({ itemId: sales.itemId });
        const category = await categoriesCollection.findOne({ _id: item?.categoryId });

        return {
          itemName: item?.name || 'Unknown',
          groupName: item?.groupName || 'Unknown',
          categoryName: category?.name || 'Unknown',
          dineInQty: sales.dineInQty || 0,
          onlineQty: sales.onlineQty || 0,
          parcelQty: sales.parcelQty || 0,
          totalQty: sales.totalQty || 0,
        };
      })
    );

    // Sort by item name
    report.sort((a, b) => a.itemName.localeCompare(b.itemName));

    const totalQty = report.reduce((sum, row) => sum + row.totalQty, 0);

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

export const handleResetSalesData: RequestHandler = async (_req, res) => {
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

    // Clear all sales data
    await salesCollection.deleteMany({});

    res.json({ success: true, message: 'Sales data has been reset' });
  } catch (error) {
    console.error('Error resetting sales data:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to reset sales data',
    });
  }
};
