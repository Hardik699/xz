import { useState, useCallback } from 'react';
import { SalesReportResponse, UploadSalesResponse, SalesReportRow } from '@shared/api';

export function useSales() {
  const [report, setReport] = useState<SalesReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/sales/report');
      if (!response.ok) {
        throw new Error('Failed to fetch sales report');
      }
      const data: SalesReportResponse = await response.json();
      setReport(data.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  const uploadSales = useCallback(
    async (file: File, onProgress?: (progress: number) => void): Promise<UploadSalesResponse> => {
      setLoading(true);
      setError(null);
      try {
        const formData = new FormData();
        formData.append('file', file);

        return new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();

          // Track upload progress
          xhr.upload.addEventListener('progress', (e) => {
            if (e.lengthComputable) {
              const percentComplete = (e.loaded / e.total) * 100;
              onProgress?.(Math.round(percentComplete));
            }
          });

          xhr.addEventListener('load', async () => {
            if (xhr.status === 200) {
              try {
                const result: UploadSalesResponse = JSON.parse(xhr.responseText);
                // Refresh report after upload
                await fetchReport();
                resolve(result);
              } catch (err) {
                reject(new Error('Failed to parse upload response'));
              }
            } else {
              try {
                const errorData = JSON.parse(xhr.responseText);
                reject(new Error(errorData.error || 'Upload failed'));
              } catch {
                reject(new Error(`Upload failed: ${xhr.statusText || 'Unknown error'}`));
              }
            }
          });

          xhr.addEventListener('error', () => {
            reject(new Error('Network error during upload'));
          });

          xhr.addEventListener('abort', () => {
            reject(new Error('Upload was cancelled'));
          });

          xhr.open('POST', '/api/sales/upload');
          xhr.send(formData);
        });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error occurred during upload';
        setError(errorMsg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [fetchReport]
  );

  return {
    report,
    loading,
    error,
    fetchReport,
    uploadSales,
  };
}
