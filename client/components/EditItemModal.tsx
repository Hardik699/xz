import { useState, useEffect } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { useCategories } from '@/hooks/useCategories';
import { CreateItemRequest, ItemWithVariationsResponse } from '@shared/api';

interface VariationInput {
  id: string;
  weight: string;
  unit: 'gms' | 'kg';
  sapCode: string;
}

interface EditItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateItemRequest) => Promise<void>;
  isLoading: boolean;
  item: ItemWithVariationsResponse;
}

export default function EditItemModal({
  isOpen,
  onClose,
  onSubmit,
  isLoading,
  item,
}: EditItemModalProps) {
  const { categories, fetchCategories } = useCategories();
  const [itemName, setItemName] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [itemType, setItemType] = useState<'Namkeen' | 'Sweet' | 'Food'>('Namkeen');
  const [variations, setVariations] = useState<VariationInput[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && item) {
      setItemName(item.name);
      setCategoryName(item.groupName);
      setItemType((item as any).itemType || 'Namkeen');
      setVariations(
        item.variations.map((v: any) => ({
          id: v._id || Math.random().toString(),
          weight: v.weight?.toString() || '',
          unit: v.unit || 'gms',
          sapCode: v.sapCode,
        }))
      );
    }
  }, [isOpen, item]);

  if (!isOpen) return null;

  const addVariation = () => {
    setVariations([
      ...variations,
      {
        id: Date.now().toString(),
        weight: '',
        unit: 'gms',
        sapCode: '',
      },
    ]);
  };

  const removeVariation = (id: string) => {
    if (variations.length > 1) {
      setVariations(variations.filter((v) => v.id !== id));
    }
  };

  const updateVariation = (id: string, field: keyof VariationInput, value: string) => {
    setVariations(
      variations.map((v) => (v.id === id ? { ...v, [field]: value } : v))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!itemName.trim()) {
      setError('Item name is required');
      return;
    }
    if (!categoryName.trim()) {
      setError('Category is required');
      return;
    }
    if (!itemType) {
      setError('Item Type is required');
      return;
    }

    // Validate variations
    const sapCodes = new Set<string>();
    for (const variation of variations) {
      if (!variation.weight || parseFloat(variation.weight) <= 0) {
        setError('All weights must be valid positive numbers');
        return;
      }
      if (!variation.sapCode.trim()) {
        setError('All SAP codes are required');
        return;
      }
      if (sapCodes.has(variation.sapCode.trim())) {
        setError('SAP codes must be unique');
        return;
      }
      sapCodes.add(variation.sapCode.trim());
    }

    try {
      const requestData: CreateItemRequest = {
        name: itemName.trim(),
        categoryName: categoryName.trim(),
        itemType,
        variations: variations.map((v) => ({
          weight: parseFloat(v.weight),
          unit: v.unit,
          sapCode: v.sapCode.trim(),
        })),
      };

      await onSubmit(requestData);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update item');
    }
  };

  const handleClose = () => {
    setError(null);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-40" onClick={handleClose}></div>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-screen overflow-y-auto">
          <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-gray-900">Edit Item</h2>
            <button
              onClick={handleClose}
              className="text-gray-400 hover:text-gray-600"
            >
              <X size={24} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-6">
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-800">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Item Name
              </label>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Fulwadi"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Category
              </label>
              <div className="flex gap-2">
                <select
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select or create category</option>
                  {categories.map((cat) => (
                    <option key={cat._id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="New category..."
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Item Type <span className="text-red-500">*</span>
              </label>
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value as any)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Namkeen">Namkeen</option>
                <option value="Sweet">Sweet</option>
                <option value="Food">Food</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-4">
                <label className="block text-sm font-medium text-gray-700">
                  Variations
                </label>
                <button
                  type="button"
                  onClick={addVariation}
                  className="flex items-center gap-2 text-blue-600 hover:text-blue-700 text-sm font-medium"
                >
                  <Plus size={16} /> Add Variation
                </button>
              </div>

              <div className="space-y-4">
                {variations.map((variation, index) => (
                  <div
                    key={variation.id}
                    className="border border-gray-200 rounded-lg p-4 space-y-4"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-gray-600">
                        Variation {index + 1}
                      </span>
                      {variations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeVariation(variation.id)}
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Weight
                        </label>
                        <input
                          type="number"
                          placeholder="e.g., 200"
                          value={variation.weight}
                          onChange={(e) =>
                            updateVariation(variation.id, 'weight', e.target.value)
                          }
                          step="0.01"
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Unit
                        </label>
                        <select
                          value={variation.unit}
                          onChange={(e) =>
                            updateVariation(
                              variation.id,
                              'unit',
                              e.target.value as any
                            )
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="gms">gms</option>
                          <option value="kg">kg</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          SAP Code
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., SAP001"
                          value={variation.sapCode}
                          onChange={(e) =>
                            updateVariation(variation.id, 'sapCode', e.target.value)
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-3 pt-4 border-t border-gray-200">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium disabled:opacity-50"
              >
                {isLoading ? 'Updating...' : 'Update Item'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
