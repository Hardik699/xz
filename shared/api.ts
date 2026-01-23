/**
 * Shared types between client and server
 * Database models and API response types
 */

// Database Collection Types
export interface Category {
  _id?: string;
  name: string;
}

export interface Item {
  _id?: string;
  itemId: string;
  name: string;
  categoryId: string;
  groupName: string;
  basePrice: number;
  itemType: 'Namkeen' | 'Sweet' | 'Food';
}

export interface Variation {
  _id?: string;
  itemId: string;
  weight: number;
  unit: 'gms' | 'kg';
  sapCode: string;
}

export interface SalesSummary {
  _id?: string;
  itemId: string;
  itemName: string;
  itemType: 'Namkeen' | 'Sweet' | 'Food';
  weight: number;
  unit: 'gms' | 'kg';
  sapCode: string;
  diningQty: number;
  parcelQty: number;
  onlineQty: number;
  totalQty: number;
  finalKg?: number;
}

export interface SalesLog {
  _id?: string;
  sapCode: string;
  itemId: string;
  itemName: string;
  itemType: 'Namkeen' | 'Sweet' | 'Food';
  weight: number;
  unit: 'gms' | 'kg';
  qty: number;
  area: 'Dining' | 'Parcel' | 'Swiggy' | 'Zomato';
  uploadedAt: Date;
}

// API Response Types
export interface DatabaseStatusResponse {
  connected: boolean;
  error?: string;
}

export interface CategoryResponse {
  _id: string;
  name: string;
}

export interface ItemWithVariationsResponse {
  _id: string;
  itemId: string;
  name: string;
  categoryId: string;
  groupName: string;
  basePrice: number;
  variations: Variation[];
  sapCodeCount: number;
}

export interface CreateItemRequest {
  name: string;
  categoryName: string;
  itemType: 'Namkeen' | 'Sweet' | 'Food';
  variations: {
    weight: number;
    unit: 'gms' | 'kg';
    sapCode: string;
  }[];
}

export interface CreateItemResponse {
  success: boolean;
  itemId?: string;
  error?: string;
}

export interface AllItemsResponse {
  items: ItemWithVariationsResponse[];
  total: number;
}

export interface SalesReportRow {
  itemName: string;
  itemType: 'Namkeen' | 'Sweet' | 'Food';
  categoryName: string;
  weight: number;
  unit: 'gms' | 'kg';
  diningQty: number;
  parcelQty: number;
  onlineQty: number;
  finalQtyOrKg: number;
}

export interface SalesReportResponse {
  report: SalesReportRow[];
  totalItems: number;
  totalQty: number;
}

export interface UploadSalesRequest {
  file: File;
}

export interface UploadSalesResponse {
  success: boolean;
  processedRows: number;
  skippedRows: number;
  errors: {
    row: number;
    sapCode: string;
    reason: string;
  }[];
}

export interface DemoResponse {
  message: string;
}
