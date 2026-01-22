import { useEffect, useRef, useState } from 'react';
import { Upload, AlertCircle, CheckCircle2, Download, RotateCcw } from 'lucide-react';
import { useSales } from '@/hooks/useSales';
import { UploadSalesResponse } from '@shared/api';

export default function Sales() {
  const { report, loading, error, fetchReport, uploadSales } = useSales();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadResult, setUploadResult] = useState<UploadSalesResponse | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedArea, setSelectedArea] = useState<'all' | 'dineIn' | 'online' | 'parcel'>('all');
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    fetchReport();
  }, []);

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
    setUploadError(null);
    setUploadResult(null);

    try {
      const result = await uploadSales(file, (progress) => {
        setUploadProgress(progress);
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
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDownloadSalesData = () => {
    // Convert report data to CSV
    const headers = ['Item Name', 'Group', 'Category', 'Dining', 'Online', 'Parcel', 'Total'];
    const csvContent = [
      headers.join(','),
      ...report.map(row => [
        `"${row.itemName}"`,
        `"${row.groupName}"`,
        `"${row.categoryName}"`,
        row.dineInQty,
        row.onlineQty || 0,
        row.parcelQty,
        row.totalQty,
      ].join(',')),
      '',
      'TOTAL,' + [
        '',
        '',
        totalDineIn,
        totalOnline,
        totalParcel,
        totalQty,
      ].join(','),
    ].join('\n');

    // Create blob and download
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-report-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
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

  const getFilteredData = () => {
    return report.map((row) => {
      if (selectedArea === 'dineIn') {
        return { ...row, totalQty: row.dineInQty };
      } else if (selectedArea === 'online') {
        return { ...row, totalQty: row.onlineQty || 0 };
      } else if (selectedArea === 'parcel') {
        return { ...row, totalQty: row.parcelQty };
      }
      return row;
    });
  };

  const filteredReport = getFilteredData();
  const totalQty = filteredReport.reduce((sum, row) => sum + row.totalQty, 0);
  const totalDineIn = report.reduce((sum, row) => sum + row.dineInQty, 0);
  const totalOnline = report.reduce((sum, row) => sum + (row.onlineQty || 0), 0);
  const totalParcel = report.reduce((sum, row) => sum + row.parcelQty, 0);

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
                  ) : (
                    <>Processing rows<span className="animate-pulse">...</span></>
                  )}
                </span>
              </div>
              <span className="text-sm font-bold text-blue-600">{uploadProgress}%</span>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-blue-200 rounded-full h-3 overflow-hidden">
              <div
                className={`h-3 rounded-full transition-all duration-300 ${
                  uploadProgress < 100 ? 'bg-blue-600' : 'bg-green-600'
                }`}
                style={{ width: `${uploadProgress}%` }}
              ></div>
            </div>

            {/* Status Text */}
            <div className="mt-3 text-xs text-gray-600">
              {uploadProgress < 100 ? (
                'Uploading to server...'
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

        {/* Area Tabs */}
        {report.length > 0 && (
          <div className="mb-8">
            <div className="flex gap-2 mb-6 border-b border-gray-200">
              <button
                onClick={() => setSelectedArea('all')}
                className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
                  selectedArea === 'all'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                All Areas
              </button>
              <button
                onClick={() => setSelectedArea('dineIn')}
                className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
                  selectedArea === 'dineIn'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                Dining
              </button>
              <button
                onClick={() => setSelectedArea('online')}
                className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
                  selectedArea === 'online'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                Online
              </button>
              <button
                onClick={() => setSelectedArea('parcel')}
                className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
                  selectedArea === 'parcel'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                Parcel
              </button>
            </div>

            {/* Statistics */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-white rounded-lg shadow p-6">
                <p className="text-sm text-gray-600">
                  {selectedArea === 'all' ? 'Total Quantity' : `${selectedArea === 'dineIn' ? 'Dining' : selectedArea === 'online' ? 'Online' : 'Parcel'} Quantity`}
                </p>
                <p className="text-3xl font-bold text-gray-900 mt-2">{totalQty}</p>
              </div>
              <div className="bg-white rounded-lg shadow p-6">
                <p className="text-sm text-gray-600">Dining</p>
                <p className="text-3xl font-bold text-blue-600 mt-2">{totalDineIn}</p>
              </div>
              <div className="bg-white rounded-lg shadow p-6">
                <p className="text-sm text-gray-600">Online</p>
                <p className="text-3xl font-bold text-green-600 mt-2">{totalOnline}</p>
              </div>
              <div className="bg-white rounded-lg shadow p-6">
                <p className="text-sm text-gray-600">Parcel</p>
                <p className="text-3xl font-bold text-purple-600 mt-2">{totalParcel}</p>
              </div>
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
                      Group
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Category
                    </th>
                    {selectedArea === 'all' && (
                      <>
                        <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                          Dining
                        </th>
                        <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                          Online
                        </th>
                        <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                          Parcel
                        </th>
                      </>
                    )}
                    <th className="px-6 py-3 text-center text-sm font-semibold text-gray-900">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredReport.map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 text-sm font-medium text-gray-900">
                        {row.itemName}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{row.groupName}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">
                        {row.categoryName}
                      </td>
                      {selectedArea === 'all' && (
                        <>
                          <td className="px-6 py-4 text-sm text-center text-gray-900 font-medium">
                            {row.dineInQty}
                          </td>
                          <td className="px-6 py-4 text-sm text-center text-gray-900 font-medium">
                            {row.onlineQty || 0}
                          </td>
                          <td className="px-6 py-4 text-sm text-center text-gray-900 font-medium">
                            {row.parcelQty}
                          </td>
                        </>
                      )}
                      <td className="px-6 py-4 text-sm text-center text-gray-900 font-bold bg-gray-50">
                        {row.totalQty}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {filteredReport.length > 0 && (
                  <tfoot className="bg-gray-100 font-semibold text-gray-900 border-t border-gray-200">
                    <tr>
                      <td colSpan={3} className="px-6 py-3 text-sm">
                        TOTAL
                      </td>
                      {selectedArea === 'all' && (
                        <>
                          <td className="px-6 py-3 text-sm text-center">{totalDineIn}</td>
                          <td className="px-6 py-3 text-sm text-center">{totalOnline}</td>
                          <td className="px-6 py-3 text-sm text-center">{totalParcel}</td>
                        </>
                      )}
                      <td className="px-6 py-3 text-sm text-center">{totalQty}</td>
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
