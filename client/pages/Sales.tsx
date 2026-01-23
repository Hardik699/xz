import { useEffect, useRef, useState } from 'react';
import { Upload, AlertCircle, CheckCircle2, Download, RotateCcw } from 'lucide-react';
import { useSales } from '@/hooks/useSales';
import { UploadSalesResponse } from '@shared/api';
import * as XLSX from 'xlsx';

export default function Sales() {
  const { report, loading, error, fetchReport, uploadSales } = useSales();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processingRows, setProcessingRows] = useState(0);
  const [totalRows, setTotalRows] = useState(0);
  const [uploadResult, setUploadResult] = useState<UploadSalesResponse | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedArea, setSelectedArea] = useState<'all' | 'dineIn' | 'online' | 'parcel'>('all');
  const [isResetting, setIsResetting] = useState(false);
  const progressIntervalRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    fetchReport();
  }, []);

  // Poll for processing progress
  const pollProgress = async () => {
    try {
      const res = await fetch('/api/sales/progress');
      const data = await res.json();
      setProcessingRows(data.currentRow);
      setTotalRows(data.totalRows);
      
      if (!data.isProcessing) {
        if (progressIntervalRef.current) {
          clearInterval(progressIntervalRef.current);
        }
      }
    } catch (err) {
      // Silent fail for polling
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check file size (max 50MB)
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
      setUploadError('File is too large. Maximum size is 50MB.');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    setProcessingRows(0);
    setTotalRows(0);
    setUploadError(null);
    setUploadResult(null);

    try {
      const result = await uploadSales(file, (progress) => {
        setUploadProgress(progress);
        
        // Start polling for row progress once file is uploaded (progress >= 100)
        if (progress >= 100 && !progressIntervalRef.current) {
          progressIntervalRef.current = setInterval(pollProgress, 500);
        }
      });

      setUploadResult(result);

      if (!result.success && result.errors.length === result.skippedRows) {
        // All rows had errors
        setUploadError(`Upload failed: All ${result.skippedRows} rows had errors`);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to upload file. Please check your internet connection and try again.';
      setUploadError(errorMessage);
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      setProcessingRows(0);
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDownloadSalesData = () => {
    // Create a proper Excel file with merged cells
    const headers = ['Item Name', 'Item Type', 'Variation (Weight)', 'Category', 'Dining', 'Parcel', 'Online', 'Final Qty/KG'];
    
    // Build grouped data rows and track merge ranges, inserting a subtotal row per item
    const dataRows: any[] = [];
    const mergedCells: any[] = [];
    // Group report rows by item
    const groups: Array<{ itemName: string; itemType: string; categoryName: string; variations: any[] }> = [];
    const itemMap = new Map<string, any[]>();
    for (const r of report) {
      if (!itemMap.has(r.itemName)) itemMap.set(r.itemName, []);
      itemMap.get(r.itemName)!.push(r);
    }
    for (const [itemName, variations] of itemMap) {
      groups.push({ itemName, itemType: variations[0].itemType, categoryName: variations[0].categoryName, variations });
    }

    // Compute per-item totals
    const itemTotalsLocal = new Map<string, { dining: number; parcel: number; online: number; final: number }>();
    for (const [itemName, variations] of itemMap) {
      const tot = { dining: 0, parcel: 0, online: 0, final: 0 };
      for (const v of variations) {
        tot.dining += v.diningQty;
        tot.parcel += v.parcelQty;
        tot.online += v.onlineQty || 0;
        tot.final += v.finalQtyOrKg;
      }
      itemTotalsLocal.set(itemName, tot);
    }

    let rowIndex = 1; // 1-indexed after header
    for (const g of groups) {
      const startRow = rowIndex;
      for (const v of g.variations) {
        dataRows.push([
          v.itemName,
          v.itemType,
          `${v.weight} ${v.unit}`,
          v.categoryName,
          v.diningQty,
          v.parcelQty,
          v.onlineQty || 0,
          v.itemType === 'Sweet' ? v.finalQtyOrKg.toFixed(2) : v.finalQtyOrKg,
        ]);
        rowIndex++;
      }

      const endRow = rowIndex - 1; // last variation row for this item
      if (startRow <= endRow) {
        mergedCells.push({ s: { r: startRow, c: 0 }, e: { r: endRow, c: 0 } });
        mergedCells.push({ s: { r: startRow, c: 1 }, e: { r: endRow, c: 1 } });
        mergedCells.push({ s: { r: startRow, c: 3 }, e: { r: endRow, c: 3 } });
      }

      // Add subtotal row for this item and merge first columns for the label
      const subt = itemTotalsLocal.get(g.itemName)!;
      const subtotalRow = rowIndex; // 1-indexed (after header)
      // Put the subtotal label in the first column (top-left of merged A-D) so it is visible
      dataRows.push([`Subtotal for ${g.itemName}`, '', '', '', subt.dining, subt.parcel, subt.online, subt.final]);
      // Merge columns A-D (0..3) for the subtotal label row
      mergedCells.push({ s: { r: subtotalRow, c: 0 }, e: { r: subtotalRow, c: 3 } });
      rowIndex++;
    }

    // Add an empty row and grand totals
    dataRows.push(['', '', '', '', '', '', '', '']);
    dataRows.push(['TOTAL', '', '', '', totalDining, totalParcel, totalOnline, totalQty.toFixed(2)]);

    // Create workbook
    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    
    // Apply merged cells
    ws['!merges'] = mergedCells;
    
    // Set column widths
    ws['!cols'] = [
      { wch: 15 }, // Item Name
      { wch: 12 }, // Item Type
      { wch: 18 }, // Variation
      { wch: 18 }, // Category
      { wch: 10 }, // Dining
      { wch: 10 }, // Parcel
      { wch: 10 }, // Online
      { wch: 12 }, // Final Qty/KG
    ];

    // Create workbook and export
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sales Report');
    XLSX.writeFile(wb, `sales-report-${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleResetSalesData = async () => {
    if (!window.confirm('Are you sure you want to reset all sales data? This action cannot be undone.')) {
      return;
    }

    setIsResetting(true);
    try {
      const response = await fetch('/api/sales/reset', {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Failed to reset sales data');
      }

      // Refresh the report
      await fetchReport();
      setUploadResult(null);
      setUploadError(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to reset sales data');
    } finally {
      setIsResetting(false);
    }
  };

  const totalQty = report.reduce((sum, row) => sum + row.finalQtyOrKg, 0);
  const totalDining = report.reduce((sum, row) => sum + row.diningQty, 0);
  const totalParcel = report.reduce((sum, row) => sum + row.parcelQty, 0);
  const totalOnline = report.reduce((sum, row) => sum + row.onlineQty, 0);

  // Compute per-item totals across all its variations
  const itemTotals = new Map<string, { dining: number; parcel: number; online: number; final: number }>();
  for (const r of report) {
    const key = r.itemName;
    const prev = itemTotals.get(key) || { dining: 0, parcel: 0, online: 0, final: 0 };
    prev.dining += r.diningQty;
    prev.parcel += r.parcelQty;
    prev.online += r.onlineQty || 0;
    prev.final += r.finalQtyOrKg;
    itemTotals.set(key, prev);
  }

  if (error && !report.length) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-7xl mx-auto">
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-red-800">
            <h3 className="text-lg font-semibold mb-2">Error</h3>
            <p>{error}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Sales Upload & Report</h1>
            <p className="text-gray-600 mt-1">Upload Excel or CSV files to track sales</p>
          </div>
          <div className="flex gap-2">
            {report.length > 0 && (
              <>
                <button
                  onClick={handleDownloadSalesData}
                  className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium"
                >
                  <Download size={20} />
                  Download
                </button>
                <button
                  onClick={handleResetSalesData}
                  disabled={isResetting}
                  className="flex items-center gap-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-medium"
                >
                  <RotateCcw size={20} />
                  {isResetting ? 'Resetting...' : 'Reset'}
                </button>
              </>
            )}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-medium"
            >
              <Upload size={20} />
              {isUploading ? `${uploadProgress < 100 ? `Uploading... ${uploadProgress}%` : 'Processing...'}` : 'Upload File'}
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>

        {/* Upload Progress Bar */}
        {isUploading && (
          <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <div className="flex justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="flex items-center justify-center">
                  {uploadProgress < 100 ? (
                    <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <div className="w-4 h-4 flex items-center justify-center">
                      <svg className="w-4 h-4 text-green-600 animate-pulse" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                      </svg>
                    </div>
                  )}
                </div>
                <span className="text-sm font-medium text-gray-900">
                  {uploadProgress < 100 ? (
                    <>Uploading file: <span className="font-bold text-blue-600">{uploadProgress}%</span></>
                  ) : totalRows > 0 ? (
                    <>Processing rows: <span className="font-bold text-green-600">{processingRows.toLocaleString()}/{totalRows.toLocaleString()}</span></>
                  ) : (
                    <>Processing rows<span className="animate-pulse">...</span></>
                  )}
                </span>
              </div>
              <span className="text-sm font-bold text-blue-600">{uploadProgress < 100 ? uploadProgress : totalRows > 0 ? Math.round((processingRows / totalRows) * 100) : 100}%</span>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-blue-200 rounded-full h-3 overflow-hidden">
              <div
                className={`h-3 rounded-full transition-all duration-300 ${
                  uploadProgress < 100 ? 'bg-blue-600' : 'bg-green-600'
                }`}
                style={{ width: `${uploadProgress < 100 ? uploadProgress : (totalRows > 0 ? Math.round((processingRows / totalRows) * 100) : 100)}%` }}
              ></div>
            </div>

            {/* Status Text */}
            <div className="mt-3 text-xs text-gray-600">
              {uploadProgress < 100 ? (
                'Uploading to server...'
              ) : totalRows > 0 ? (
                `Processing ${processingRows.toLocaleString()} of ${totalRows.toLocaleString()} rows...`
              ) : (
                'Processing rows in database (this may take a moment for large files)...'
              )}
            </div>
          </div>
        )}

        {/* Upload Status Messages */}
        {uploadResult && (
          <div
            className={`mb-6 p-4 rounded-lg border ${
              uploadResult.success
                ? 'bg-green-50 border-green-200'
                : 'bg-yellow-50 border-yellow-200'
            }`}
          >
            <div className="flex items-start gap-3">
              {uploadResult.success ? (
                <CheckCircle2 className="text-green-600 flex-shrink-0 mt-0.5" size={20} />
              ) : (
                <AlertCircle className="text-yellow-600 flex-shrink-0 mt-0.5" size={20} />
              )}
              <div className="flex-1">
                <p
                  className={`font-semibold ${
                    uploadResult.success ? 'text-green-800' : 'text-yellow-800'
                  }`}
                >
                  {uploadResult.success ? 'Upload Successful' : 'Upload Completed with Issues'}
                </p>

                {/* Processing Summary */}
                <div className="mt-3 space-y-2">
                  <div className="flex gap-4">
                    <div>
                      <p className={`text-sm font-medium ${uploadResult.success ? 'text-green-700' : 'text-yellow-700'}`}>
                        ✓ Processed Rows
                      </p>
                      <p className={`text-2xl font-bold ${uploadResult.success ? 'text-green-800' : 'text-yellow-800'}`}>
                        {uploadResult.processedRows}
                      </p>
                    </div>
                    {uploadResult.skippedRows > 0 && (
                      <div>
                        <p className="text-sm font-medium text-red-700">
                          ✗ Skipped Rows
                        </p>
                        <p className="text-2xl font-bold text-red-800">
                          {uploadResult.skippedRows}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className={`text-sm font-medium ${uploadResult.success ? 'text-green-700' : 'text-yellow-700'}`}>
                        Success Rate
                      </p>
                      <p className={`text-2xl font-bold ${uploadResult.success ? 'text-green-800' : 'text-yellow-800'}`}>
                        {Math.round((uploadResult.processedRows / (uploadResult.processedRows + uploadResult.skippedRows)) * 100)}%
                      </p>
                    </div>
                  </div>
                </div>
                {uploadResult.errors.length > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium underline">
                      View {uploadResult.errors.length} error
                      {uploadResult.errors.length !== 1 ? 's' : ''}
                    </summary>
                    <ul className="mt-2 space-y-1 ml-4 list-disc">
                      {uploadResult.errors.map((err, idx) => (
                        <li key={idx}>
                          Row {err.row}: {err.reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          </div>
        )}

        {uploadError && (
          <div className="mb-6 bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
            <AlertCircle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
            <div>
              <p className="font-semibold text-red-800">Upload Failed</p>
              <p className="text-red-700">{uploadError}</p>
            </div>
          </div>
        )}

        {/* Report Table */}
        <div className="bg-white rounded-lg shadow">
          {loading && !report.length ? (
            <div className="flex items-center justify-center p-12">
              <p className="text-gray-500">Loading sales report...</p>
            </div>
          ) : report.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12">
              <p className="text-gray-500">No sales data yet</p>
              <p className="text-sm text-gray-600 mt-2">
                Upload an Excel or CSV file to get started
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Item Name
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Item Type
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Variation (Weight)
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Category
                    </th>
                    <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                      Dining
                    </th>
                    <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                      Parcel
                    </th>
                    <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                      Online
                    </th>
                    <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                      Final Qty/KG
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {report.map((row, idx) => {
                    const isFirstOfItem = idx === 0 || report[idx - 1].itemName !== row.itemName;
                    const isLastOfItem = idx === report.length - 1 || report[idx + 1].itemName !== row.itemName;
                    const rowsForThisItem = report.filter((r) => r.itemName === row.itemName).length;
                    const subtot = itemTotals.get(row.itemName)!;

                    return (
                      <>
                        <tr key={idx} className="hover:bg-gray-50 transition-colors">
                          {isFirstOfItem ? (
                            <td className="px-6 py-4 text-sm font-medium text-gray-900" rowSpan={rowsForThisItem}>
                              {row.itemName}
                            </td>
                          ) : null}
                          {isFirstOfItem ? (
                            <td className="px-6 py-4 text-sm text-gray-600" rowSpan={rowsForThisItem}>
                              <span className="inline-block px-2 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold">
                                {row.itemType}
                              </span>
                            </td>
                          ) : null}
                          <td className="px-6 py-4 text-sm text-gray-600">
                            {row.weight} {row.unit}
                          </td>
                          {isFirstOfItem ? (
                            <td className="px-6 py-4 text-sm text-gray-600" rowSpan={rowsForThisItem}>
                              {row.categoryName}
                            </td>
                          ) : null}
                          <td className="px-6 py-4 text-sm text-center text-gray-900 font-medium">
                            {row.diningQty}
                          </td>
                          <td className="px-6 py-4 text-sm text-center text-gray-900 font-medium">
                            {row.parcelQty}
                          </td>
                          <td className="px-6 py-4 text-sm text-center text-gray-900 font-medium">
                            {row.onlineQty}
                          </td>
                          <td className="px-6 py-4 text-sm text-center text-gray-900 font-bold bg-gray-50">
                            {row.itemType === 'Sweet' ? row.finalQtyOrKg.toFixed(2) : row.finalQtyOrKg}
                          </td>
                        </tr>

                        {isLastOfItem && (
                          <tr key={`${idx}-subtotal`} className="bg-gray-50 font-semibold">
                            <td colSpan={4} className="px-6 py-2 text-right text-sm text-gray-700">
                              Subtotal for {row.itemName}
                            </td>
                            <td className="px-6 py-2 text-center text-sm text-gray-900">{subtot.dining}</td>
                            <td className="px-6 py-2 text-center text-sm text-gray-900">{subtot.parcel}</td>
                            <td className="px-6 py-2 text-center text-sm text-gray-900">{subtot.online}</td>
                            <td className="px-6 py-2 text-center text-sm text-gray-900">{row.itemType === 'Sweet' ? subtot.final.toFixed(2) : subtot.final}</td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
                {report.length > 0 && (
                  <tfoot className="bg-gray-100 font-semibold text-gray-900 border-t border-gray-200">
                    <tr>
                      <td colSpan={4} className="px-6 py-3 text-sm text-right">
                        TOTAL
                      </td>
                      <td className="px-6 py-3 text-sm text-center">{totalDining.toFixed(2)}</td>
                      <td className="px-6 py-3 text-sm text-center">{totalParcel.toFixed(2)}</td>
                      <td className="px-6 py-3 text-sm text-center">{totalOnline.toFixed(2)}</td>
                      <td className="px-6 py-3 text-sm text-center">{totalQty.toFixed(2)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
