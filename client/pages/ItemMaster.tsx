import { useEffect, useState, useRef } from 'react';
import { Plus, ChevronDown, Edit, Trash2, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useItems } from '@/hooks/useItems';
import { useCategories } from '@/hooks/useCategories';
import AddItemModal from '@/components/AddItemModal';
import EditItemModal from '@/components/EditItemModal';
import { CreateItemRequest, ItemWithVariationsResponse } from '@shared/api';

export default function ItemMaster() {
  const { items, loading, error, fetchItems, createItem, updateItem, deleteItem } = useItems();
  const { fetchCategories } = useCategories();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItemWithVariationsResponse | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  useEffect(() => {
    fetchCategories();
    fetchItems();
  }, []);

  const handleCreateItem = async (itemData: CreateItemRequest) => {
    setIsCreating(true);
    try {
      await createItem(itemData);
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditItem = (item: ItemWithVariationsResponse) => {
    setEditingItem(item);
    setIsEditModalOpen(true);
  };

  const handleUpdateItem = async (itemData: CreateItemRequest) => {
    setIsCreating(true);
    try {
      if (editingItem) {
        await updateItem(editingItem.itemId, itemData);
        setIsEditModalOpen(false);
        setEditingItem(null);
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteItem = async (itemId: string, itemName: string) => {
    if (!window.confirm(`Are you sure you want to delete "${itemName}"? This action cannot be undone.`)) {
      return;
    }
    try {
      await deleteItem(itemId);
    } catch (err) {
      console.error('Failed to delete item:', err);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Placeholder: actual server upload endpoint not implemented yet
    alert('Upload feature not implemented yet.');
    if (e.target) e.target.value = '';
  };

  if (error && !items.length) {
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
            <h1 className="text-3xl font-bold text-gray-900">Item Master</h1>
            <p className="text-gray-600 mt-1">Manage items and variations</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsModalOpen(true)}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium"
            >
              <Plus size={20} /> Add Item
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-800 px-4 py-2 rounded-lg font-medium"
            >
              <Upload size={18} /> Upload
            </button>
            <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => handleFileSelect(e)} />
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-lg shadow">
          {loading && !items.length ? (
            <div className="flex items-center justify-center p-12">
              <p className="text-gray-500">Loading items...</p>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12">
              <p className="text-gray-500 mb-4">No items yet</p>
              <button
                onClick={() => setIsModalOpen(true)}
                className="text-blue-600 hover:text-blue-700 font-medium"
              >
                Create your first item
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Item ID
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Item Name
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Item Type
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Category
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      SAP Code Count
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      Details
                    </th>
                  </tr>
                </thead>
                                <tbody className="divide-y divide-gray-200">
                                  {items.map((item) => (
                                    <ItemRow
                                      key={item._id}
                                      item={item}
                                      isExpanded={expandedItemId === item._id}
                                      onToggleExpand={() =>
                                        setExpandedItemId(
                                          expandedItemId === item._id ? null : item._id
                                        )
                                      }
                                      onEdit={handleEditItem}
                                      onDelete={handleDeleteItem}
                                    />
                                  ))}
                                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Stats */}
        {items.length > 0 && (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-lg shadow p-6">
              <p className="text-sm text-gray-600">Total Items</p>
              <p className="text-3xl font-bold text-gray-900 mt-2">{items.length}</p>
            </div>
            <div className="bg-white rounded-lg shadow p-6">
              <p className="text-sm text-gray-600">Total Variations</p>
              <p className="text-3xl font-bold text-gray-900 mt-2">
                {items.reduce((sum, item) => sum + (item.sapCodeCount || 0), 0)}
              </p>
            </div>
            <div className="bg-white rounded-lg shadow p-6">
              <p className="text-sm text-gray-600">Categories</p>
              <p className="text-3xl font-bold text-gray-900 mt-2">
                {new Set(items.map((item) => item.categoryId)).size}
              </p>
            </div>
          </div>
        )}
      </div>

      <AddItemModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateItem}
        isLoading={isCreating}
      />

      {editingItem && (
        <EditItemModal
          isOpen={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setEditingItem(null);
          }}
          onSubmit={handleUpdateItem}
          isLoading={isCreating}
          item={editingItem}
        />
      )}
    </div>
  );
}

interface ItemRowProps {
  item: ItemWithVariationsResponse;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: (item: ItemWithVariationsResponse) => void;
  onDelete: (itemId: string, itemName: string) => void;
}

function ItemRow({ item, isExpanded, onToggleExpand, onEdit, onDelete }: ItemRowProps) {
  return (
    <>
      <tr className="hover:bg-gray-50 transition-colors">
        <td className="px-6 py-4 text-sm font-semibold text-gray-900">
          {item.itemId}
        </td>
        <td className="px-6 py-4 text-sm text-gray-900">
          <Link to={`/items/${item.itemId}`} className="text-blue-600 hover:underline">{item.name}</Link>
        </td>
        <td className="px-6 py-4 text-sm text-gray-600">
          <span className="inline-block px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold">
            {(item as any).itemType || 'N/A'}
          </span>
        </td>
        <td className="px-6 py-4 text-sm text-gray-600">
          {item.groupName || '-'}
        </td>
        <td className="px-6 py-4 text-sm text-gray-900 font-semibold">
          {item.sapCodeCount}
        </td>
        <td className="px-6 py-4 text-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => onEdit(item)}
              className="inline-flex items-center gap-1 text-green-600 hover:text-green-700 font-medium"
            >
              <Edit size={16} /> Edit
            </button>
            <button
              onClick={() => onDelete(item.itemId, item.name)}
              className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-medium"
            >
              <Trash2 size={16} /> Delete
            </button>
            <button
              onClick={onToggleExpand}
              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium"
            >
              <ChevronDown
                size={16}
                className={`transform transition-transform ${
                  isExpanded ? 'rotate-180' : ''
                }`}
              />
              {isExpanded ? 'Hide' : 'Show'}
            </button>
          </div>
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-gray-50">
          <td colSpan={7} className="px-6 py-4">
            <div className="space-y-3">
              <p className="font-semibold text-sm text-gray-900">Item Type: <span className="text-blue-600">{(item as any).itemType || 'N/A'}</span></p>
              <p className="font-semibold text-sm text-gray-900">Variations:</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {item.variations.map((variation: any, idx: number) => (
                  <div
                    key={idx}
                    className="bg-white border border-gray-200 rounded-lg p-4"
                  >
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <p className="text-gray-600">Weight</p>
                        <p className="font-medium text-gray-900">
                          {variation.weight} {variation.unit}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-600">SAP Code</p>
                        <p className="font-mono font-medium text-gray-900">
                          {variation.sapCode}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
