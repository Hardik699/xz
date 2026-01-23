# QUICK TEST GUIDE - Item & Sales Management System

## TEST SCENARIO 1: Create Namkeen Item

### Item Creation Form
1. Click "➕ Add Item"
2. **Item Name**: Fulwadi
3. **Category**: Snacks
4. **Item Type**: **Namkeen** ← MANDATORY
5. **Variations**:
   - Variation 1: Weight=200, Unit=gms, SAP Code=SAP001
   - Variation 2: Weight=250, Unit=gms, SAP Code=SAP002
6. Click "Create Item"

### Expected Result
- Item created with itemType: "Namkeen"
- Two variations stored with weights

---

## TEST SCENARIO 2: Create Sweet Item

### Item Creation Form
1. Click "➕ Add Item"
2. **Item Name**: Kheer
3. **Category**: Sweets
4. **Item Type**: **Sweet** ← MANDATORY
5. **Variations**:
   - Variation 1: Weight=200, Unit=gms, SAP Code=SAP003
   - Variation 2: Weight=250, Unit=gms, SAP Code=SAP004
   - Variation 3: Weight=1, Unit=kg, SAP Code=SAP005
6. Click "Create Item"

### Expected Result
- Item created with itemType: "Sweet"
- Three variations with different units

---

## TEST SCENARIO 3: Upload Sales Data

### Sample CSV (save as sales.csv):
```csv
SAP_CODE,QTY_SOLD,AREA
SAP001,5,Dining
SAP001,3,Parcel
SAP001,2,Zomato
SAP002,4,Dining
SAP002,1,Swiggy
SAP003,10,Dining
SAP003,5,Parcel
SAP004,8,Zomato
SAP005,2,Swiggy
```

### Upload Steps
1. Go to Sales page
2. Click "📤 Upload Sales Data"
3. Select sales.csv
4. Wait for processing

### Expected Result
- Processed Rows: 9
- Skipped Rows: 0
- All rows should succeed

---

## TEST SCENARIO 4: Verify Report - NAMKEEN

### Expected Report Output

| Item Name | Item Type | Variation | Category | Dining | Parcel | Online | Final Qty/KG |
|-----------|-----------|-----------|----------|--------|--------|--------|--------------|
| Fulwadi | Namkeen | 200 gms | Snacks | 5 | 3 | 2 | **10** |
| Fulwadi | Namkeen | 250 gms | Snacks | 4 | 0 | 1 | **5** |

**Key Points:**
- ✅ Qty is NOT converted (shown as-is)
- ✅ Each variation is separate row
- ✅ Final Qty/KG = simple sum of (Dining + Parcel + Online)

---

## TEST SCENARIO 5: Verify Report - SWEET

### Expected Report Output

| Item Name | Item Type | Variation | Category | Dining | Parcel | Online | Final Qty/KG |
|-----------|-----------|-----------|----------|--------|--------|--------|--------------|
| Kheer | Sweet | 200 gms | Sweets | 10 | 5 | 0 | **3.00** |
| Kheer | Sweet | 250 gms | Sweets | 0 | 0 | 8 | **2.00** |
| Kheer | Sweet | 1 kg | Sweets | 0 | 0 | 2 | **2.00** |

**Calculations (verify these):**
- Kheer 200gms: (200 × 10) + (200 × 5) = 2000 + 1000 = 3000 gms = **3.00 KG** ✅
- Kheer 250gms: (250 × 8) = 2000 gms = **2.00 KG** ✅
- Kheer 1kg: (1000 × 2) = 2000 gms = **2.00 KG** ✅
- **TOTAL: 7.00 KG** (all variations summed)

**Key Points:**
- ✅ Weight converted to KG using formula: `(gms × qty) ÷ 1000`
- ✅ Each variation shows converted KG value
- ✅ Area breakdown still tracked separately
- ✅ Decimal places rounded to 2

---

## TEST SCENARIO 6: Test Error Handling

### Test 1: Missing SAP Code
CSV:
```csv
SAP_CODE,QTY_SOLD,AREA
,5,Dining
```
**Expected**: Skipped with error "SAP Code is missing"

### Test 2: Unknown SAP Code
CSV:
```csv
SAP_CODE,QTY_SOLD,AREA
SAP999,5,Dining
```
**Expected**: Skipped with error "SAP Code not found in system"

### Test 3: Invalid Quantity
CSV:
```csv
SAP_CODE,QTY_SOLD,AREA
SAP001,abc,Dining
```
**Expected**: Skipped with error "Quantity must be a valid number"

### Test 4: Negative Quantity
CSV:
```csv
SAP_CODE,QTY_SOLD,AREA
SAP001,-5,Dining
```
**Expected**: Skipped with error "Quantity cannot be negative"

### Test 5: Missing Area
CSV:
```csv
SAP_CODE,QTY_SOLD,AREA
SAP001,5,
```
**Expected**: Skipped with error "Area field is missing"

### Test 6: Unknown Area
CSV:
```csv
SAP_CODE,QTY_SOLD,AREA
SAP001,5,Restaurant
```
**Expected**: Skipped with error "Unknown area type: Restaurant"

---

## VERIFICATION CHECKLIST

### Item Master Page
- [ ] Item Type shown as badge (Namkeen/Sweet/Food)
- [ ] No "Base Price" column
- [ ] Variations show: Weight, Unit, SAP Code
- [ ] No "Area Type" in variations

### Sales Page
- [ ] Table shows: Item Name, Item Type, Variation (Weight), Category, Dining, Parcel, Online, Final Qty/KG
- [ ] Namkeen items show qty as-is
- [ ] Sweet items show KG conversion
- [ ] Food items show qty as-is
- [ ] Area-wise breakdown is accurate
- [ ] CSV download includes correct data

### Data Integrity
- [ ] No duplicate SAP codes allowed in form
- [ ] Quantities only add (never overwritten)
- [ ] Area-wise tracking is separate
- [ ] Sweet conversion formula is correct
- [ ] Decimal places correct for KG

---

## CSV FORMAT REQUIREMENTS

**Required Columns:**
1. SAP_CODE (or sap_code, SAP Code, etc.)
2. QTY_SOLD (or qty, Quantity, QTY, etc.)
3. AREA (or area, Area)

**Valid Area Values:**
- Dining (or dining, dine in, dine_in, dinig)
- Parcel (or parcel)
- Swiggy (or swiggy)
- Zomato (or zomato)

**Example Valid CSV:**
```csv
SAP Code,Quantity,Area
SAP001,5,dining
SAP002,3,Parcel
SAP003,2,swiggy
SAP004,1,Zomato
```

---

## PRODUCTION CHECKLIST

- [ ] All test scenarios pass
- [ ] No calculation errors
- [ ] MongoDB data is clean (optionally reset before deployment)
- [ ] Server running without errors
- [ ] Frontend displays correctly
- [ ] CSV export works
- [ ] Reset sales data works
- [ ] Item edit works with new form structure
- [ ] Concurrent uploads handled correctly
- [ ] Performance is acceptable
