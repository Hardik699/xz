import { RequestHandler } from 'express';
import { getDatabase, getConnectionError } from '../db';
import {
  CreateItemRequest,
  CreateItemResponse,
  ItemWithVariationsResponse,
  AllItemsResponse,
} from '@shared/api';

async function getNextItemId(db: any): Promise<string> {
  const itemsCollection = db.collection('items');
  const lastItem = await itemsCollection
    .find({})
    .sort({ itemId: -1 })
    .limit(1)
    .toArray();

  if (lastItem.length === 0) {
    return '0001';
  }

  const lastId = parseInt(lastItem[0].itemId, 10);
  const nextId = lastId + 1;
  return String(nextId).padStart(4, '0');
}

export const handleGetAllItems: RequestHandler = async (_req, res) => {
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
    const variationsCollection = db.collection('variations');
    const categoriesCollection = db.collection('categories');

    const items = await itemsCollection.find({}).toArray();

    const itemsWithVariations: ItemWithVariationsResponse[] = await Promise.all(
      items.map(async (item: any) => {
        const variations = await variationsCollection
          .find({ itemId: item.itemId })
          .toArray();

        const category = await categoriesCollection.findOne({
          _id: item.categoryId,
        });

        return {
          _id: item._id.toString(),
          itemId: item.itemId,
          name: item.name,
          categoryId: item.categoryId.toString(),
          groupName: item.groupName,
          basePrice: item.basePrice || 0,
          itemType: item.itemType,
          variations: variations.map((v: any) => ({
            _id: v._id?.toString(),
            itemId: v.itemId,
            weight: v.weight,
            unit: v.unit,
            sapCode: v.sapCode,
          })),
          sapCodeCount: variations.length,
        };
      })
    );

    const response: AllItemsResponse = {
      items: itemsWithVariations,
      total: itemsWithVariations.length,
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to fetch items',
    });
  }
};

export const handleGetItem: RequestHandler = async (req, res) => {
  try {
    const connectionError = getConnectionError();
    if (connectionError) {
      res.status(503).json({ error: 'Database not connected: ' + connectionError.message });
      return;
    }

    const { itemId } = req.params;
    if (!itemId) {
      res.status(400).json({ error: 'Item ID is required' });
      return;
    }

    const db = getDatabase();
    const itemsCollection = db.collection('items');
    const variationsCollection = db.collection('variations');
    const categoriesCollection = db.collection('categories');

    const item = await itemsCollection.findOne({ itemId });
    if (!item) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const variations = await variationsCollection.find({ itemId: item.itemId }).toArray();
    const category = await categoriesCollection.findOne({ _id: item.categoryId });

    const response: ItemWithVariationsResponse = {
      _id: item._id.toString(),
      itemId: item.itemId,
      name: item.name,
      categoryId: item.categoryId.toString(),
      groupName: item.groupName,
      basePrice: item.basePrice || 0,
      itemType: item.itemType,
      variations: variations.map((v: any) => ({
        _id: v._id?.toString(),
        itemId: v.itemId,
        weight: v.weight,
        unit: v.unit,
        sapCode: v.sapCode,
      })),
      sapCodeCount: variations.length,
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch item' });
  }
};

export const handleUpdateItem: RequestHandler = async (req, res) => {
  try {
    const connectionError = getConnectionError();
    if (connectionError) {
      res.status(503).json({
        error: 'Database not connected: ' + connectionError.message,
      });
      return;
    }

    const { itemId } = req.params;
    const { name, categoryName, itemType, variations } = req.body as CreateItemRequest;

    // Validation
    if (!name || !categoryName || !itemType || !Array.isArray(variations)) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }

    if (variations.length === 0) {
      res.status(400).json({ error: 'At least one variation is required' });
      return;
    }

    const db = getDatabase();
    const categoriesCollection = db.collection('categories');
    const itemsCollection = db.collection('items');
    const variationsCollection = db.collection('variations');

    // Create or get category
    let category = await categoriesCollection.findOne({ name: categoryName.trim() });
    if (!category) {
      const insertResult = await categoriesCollection.insertOne({
        name: categoryName.trim(),
      });
      category = { _id: insertResult.insertedId, name: categoryName.trim() };
    }

    // Check for duplicate SAP codes
    const sapCodes = new Set(variations.map(v => v.sapCode.trim()));
    if (sapCodes.size !== variations.length) {
      res.status(400).json({ error: 'SAP codes must be unique' });
      return;
    }

    // Update item
    await itemsCollection.updateOne(
      { itemId },
      {
        $set: {
          name: name.trim(),
          categoryId: category._id,
          groupName: categoryName.trim(),
          itemType,
        },
      }
    );

    // Delete existing variations
    await variationsCollection.deleteMany({ itemId });

    // Create new variations
    const variationDocs = variations.map((v) => ({
      itemId,
      weight: parseFloat(String(v.weight)),
      unit: v.unit,
      sapCode: v.sapCode.trim(),
    }));

    await variationsCollection.insertMany(variationDocs);

    const response: CreateItemResponse = {
      success: true,
      itemId,
    };

    res.json(response);
  } catch (error) {
    console.error('Error updating item:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to update item',
    });
  }
};

export const handleCreateItem: RequestHandler = async (req, res) => {
  try {
    const connectionError = getConnectionError();
    if (connectionError) {
      res.status(503).json({
        error: 'Database not connected: ' + connectionError.message,
      });
      return;
    }

    const { name, categoryName, itemType, variations } = req.body as CreateItemRequest;

    // Validation
    if (!name || !categoryName || !itemType || !Array.isArray(variations)) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }

    if (variations.length === 0) {
      res.status(400).json({ error: 'At least one variation is required' });
      return;
    }

    // Check for duplicate SAP codes
    const sapCodes = new Set(variations.map(v => v.sapCode.trim()));
    if (sapCodes.size !== variations.length) {
      res.status(400).json({ error: 'SAP codes must be unique' });
      return;
    }

    const db = getDatabase();
    const categoriesCollection = db.collection('categories');
    const itemsCollection = db.collection('items');
    const variationsCollection = db.collection('variations');

    // Create or get category
    let category = await categoriesCollection.findOne({ name: categoryName.trim() });
    if (!category) {
      const insertResult = await categoriesCollection.insertOne({
        name: categoryName.trim(),
      });
      category = { _id: insertResult.insertedId, name: categoryName.trim() };
    }

    // Generate next item ID
    const nextItemId = await getNextItemId(db);

    // Create item
    const itemResult = await itemsCollection.insertOne({
      itemId: nextItemId,
      name: name.trim(),
      categoryId: category._id,
      groupName: categoryName.trim(),
      itemType,
    });

    // Create variations
    const variationDocs = variations.map((v) => ({
      itemId: nextItemId,
      weight: parseFloat(String(v.weight)),
      unit: v.unit,
      sapCode: v.sapCode.trim(),
    }));

    await variationsCollection.insertMany(variationDocs);

    const response: CreateItemResponse = {
      success: true,
      itemId: nextItemId,
    };

    res.json(response);
  } catch (error) {
    console.error('Error creating item:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create item',
    });
  }
}
export const handleDeleteItem: RequestHandler = async (req, res) => {
  try {
    const connectionError = getConnectionError();
    if (connectionError) {
      res.status(503).json({
        error: 'Database not connected: ' + connectionError.message,
      });
      return;
    }

    const { itemId } = req.params;

    if (!itemId) {
      res.status(400).json({ error: 'Item ID is required' });
      return;
    }

    const db = getDatabase();
    const itemsCollection = db.collection('items');
    const variationsCollection = db.collection('variations');

    // Delete item
    const deleteItemResult = await itemsCollection.deleteOne({ itemId });

    if (deleteItemResult.deletedCount === 0) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    // Delete variations
    await variationsCollection.deleteMany({ itemId });

    const response: CreateItemResponse = {
      success: true,
      itemId,
    };

    res.json(response);
  } catch (error) {
    console.error('Error deleting item:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to delete item',
    });
  }
};