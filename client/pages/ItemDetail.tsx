import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useItems } from '@/hooks/useItems';
import { ChartContainer } from '@/components/ui/chart';
import * as Recharts from 'recharts';

export default function ItemDetail() {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const { getItem } = useItems();
  const [item, setItem] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'sales'>('overview');
  const [salesReport, setSalesReport] = useState<any[] | null>(null);

  useEffect(() => {
    if (!itemId) return;
    setLoading(true);
    getItem(itemId)
      .then((data) => setItem(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load item'))
      .finally(() => setLoading(false));
  }, [itemId]);

  useEffect(() => {
    if (activeTab !== 'sales' || !item) return;
    // Fetch the aggregated sales report and filter for this item
    (async () => {
      try {
        const res = await fetch('/api/sales/report');
        if (!res.ok) throw new Error('Failed to load sales report');
        const data = await res.json();
        const rows = data.report as any[];
        const itemRows = rows.filter((r) => r.itemName === item.name);
        setSalesReport(itemRows);
      } catch (err) {
        console.error(err);
        setSalesReport([]);
      }
    })();
  }, [activeTab, item]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-600">Loading item...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600">{error}</p>
          <button onClick={() => navigate(-1)} className="mt-4 text-blue-600">Go back</button>
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-600">No item data</p>
      </div>
    );
  }

  // Prepare chart data when salesReport available
  const salesOverview = React.useMemo(() => {
    if (!salesReport) return null;
    const totals = { Dining: 0, Parcel: 0, Online: 0 };
    const perVariation: any[] = [];
    for (const r of salesReport) {
      totals.Dining += r.diningQty || 0;
      totals.Parcel += r.parcelQty || 0;
      totals.Online += r.onlineQty || 0;
      perVariation.push({ name: `${r.weight} ${r.unit}`, value: r.finalQtyOrKg });
    }
    const donut = [
      { name: 'Dining', value: totals.Dining },
      { name: 'Parcel', value: totals.Parcel },
      { name: 'Online', value: totals.Online },
    ];
    return { donut, perVariation };
  }, [salesReport]);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold">{item.name}</h1>
            <p className="text-sm text-gray-600">Item ID: {item.itemId}</p>
          </div>
          <div className="flex gap-2">
            <Link to="/items" className="text-blue-600">Back to Items</Link>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow p-4">
          <div className="flex gap-4 border-b border-gray-100 mb-4">
            <button
              className={`px-4 py-2 ${activeTab === 'overview' ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-600'}`}
              onClick={() => setActiveTab('overview')}
            >
              Overview
            </button>
            <button
              className={`px-4 py-2 ${activeTab === 'sales' ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-600'}`}
              onClick={() => setActiveTab('sales')}
            >
              Sales
            </button>
          </div>

          {activeTab === 'overview' && (
            <div className="p-4">
              <p className="font-semibold">Category: <span className="text-gray-700">{item.groupName}</span></p>
              <p className="font-semibold">Type: <span className="text-gray-700">{item.itemType}</span></p>
              <div className="mt-4">
                <h3 className="font-semibold mb-2">Variations</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {item.variations.map((v: any) => (
                    <div key={v._id} className="border rounded-lg p-4 bg-gray-50">
                      <p className="text-sm text-gray-600">Weight</p>
                      <p className="font-medium text-gray-900">{v.weight} {v.unit}</p>
                      <p className="text-sm text-gray-600 mt-2">SAP Code</p>
                      <p className="font-mono text-gray-900">{v.sapCode}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'sales' && (
            <div className="p-4">
              {!salesReport ? (
                <p className="text-sm text-gray-600">Loading sales...</p>
              ) : salesReport.length === 0 ? (
                <p className="text-sm text-gray-600">No sales data for this item.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white p-4 rounded-lg shadow">
                    <h4 className="font-semibold mb-2">Sales by Area</h4>
                    <ChartContainer config={{ Dining: { color: '#3b82f6' }, Parcel: { color: '#10b981' }, Online: { color: '#f59e0b' } }}>
                      <Recharts.PieChart>
                        <Recharts.Pie data={salesOverview?.donut} dataKey="value" nameKey="name" innerRadius={60} outerRadius={90} fill="#8884d8" label />
                        <Recharts.Tooltip />
                      </Recharts.PieChart>
                    </ChartContainer>
                  </div>

                  <div className="bg-white p-4 rounded-lg shadow">
                    <h4 className="font-semibold mb-2">Per-variation Quantity</h4>
                    <ChartContainer config={{ value: { color: '#3b82f6' } }}>
                      <Recharts.BarChart data={salesOverview?.perVariation} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
                        <Recharts.CartesianGrid strokeDasharray="3 3" />
                        <Recharts.XAxis dataKey="name" />
                        <Recharts.YAxis />
                        <Recharts.Tooltip />
                        <Recharts.Bar dataKey="value" fill="#3b82f6" />
                      </Recharts.BarChart>
                    </ChartContainer>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
