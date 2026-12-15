import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { me, mockApi, wrap } from '../../test/helpers/api';
import { NavContext } from '../../shared/navigation';
import { InventoryPage, InventoryTransactionsPage } from '.';

describe('Lot traceability (UAT-2, C71)', () => {
  const lot = (id: number, over: object) => ({
    id, warehouseId: 1, warehouseCode: 'HCM', productId: 5, partNumber: 'SW-24P', productName: 'Switch', isSerialTracked: false,
    sourceSalesContractId: 11, sourceSalesContractNumber: 'SC-2026-000011', ownerUserId: 3, ownerName: 'Sales A',
    goodsReceiptId: 21, goodsReceiptNumber: 'GR-2026-000021', approvedAt: '2026-11-14T00:00:00Z',
    receivedQuantity: '6', onHandQuantity: '4', reservedQuantity: '1', availableQuantity: '3', serialsInStock: null, serialsReserved: null, serialsIssued: null, ...over,
  });
  const lots = [
    lot(1, {}),
    lot(2, { sourceSalesContractId: 12, sourceSalesContractNumber: 'SC-2026-000012', ownerUserId: 4, ownerName: 'Sales B', goodsReceiptId: 22, goodsReceiptNumber: 'GR-2026-000022',
      productId: 6, partNumber: 'RT-AX', productName: 'Router', isSerialTracked: true, receivedQuantity: '3', onHandQuantity: '2', reservedQuantity: '1', availableQuantity: '1',
      serialsInStock: 1, serialsReserved: 1, serialsIssued: 1 }),
  ];
  const page = (items: typeof lots, canViewPrice = false) => ({ items, total: items.length, canViewPrice });
  const options = lots.map(row => ({ id: row.sourceSalesContractId, name: row.sourceSalesContractNumber, code: '' }));
  const optionsPath = '/inventories/lots/filter-options?field=sourceSalesContractId';
  const lotUrl = '/inventory?view=lots';

  it('shows provenance, quantities, serial states and the receipt link, and filters by source contract', async () => {
    mockApi({
      '/auth/me': me(['INVENTORY.VIEW', 'GR.VIEW']), '/inventories/lots': page(lots),
      [optionsPath]: { items: options, total: 2 },
      '/inventories/lots?page=1&size=25&sourceSalesContractId=11': page([lots[0]]),
    });
    const openDoc = vi.fn();
    wrap(<NavContext.Provider value={openDoc}><InventoryPage /></NavContext.Provider>, lotUrl);
    expect(await screen.findByText('Sales B')).toBeTruthy();
    expect(screen.getByText('1 / 1 / 1')).toBeTruthy(); // serials in stock / reserved / issued
    const row1 = screen.getAllByRole('row').find((r) => r.textContent?.includes('GR-2026-000021'))!;
    expect([...row1.querySelectorAll('[role=gridcell]')].map((c) => c.textContent).slice(4, 8)).toEqual(['4', '1', '3', '6']);
    expect(screen.queryByRole('button', { name: 'SC-2026-000011' })).toBeNull();
    expect(screen.getByRole('link', { name: 'GR-2026-000022' }).getAttribute('href')).toBe('/goods-receipts/22');

    fireEvent.click(screen.getByRole('button', { name: 'Bộ lọc nguồn' }));
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'HĐ nguồn' }), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'SC-2026-000011' }));
    await waitFor(() => expect(screen.queryByText('Sales B')).toBeNull());
    expect(screen.getAllByText('Sales A').length).toBeGreaterThan(0);
  });

  it('lets an inventory reader without GR.VIEW open item information and history', async () => {
    mockApi({ '/auth/me': me(['INVENTORY.VIEW', 'SALES_CONTRACT.VIEW']), '/inventories/lots': page([lots[0]]),
      '/inventories/lots/1/information': { canUpdate: false, storageLocation: 'Kệ A02', warrantyStartDate: null, warrantyEndDate: null } });
    const openDoc = vi.fn();
    wrap(<NavContext.Provider value={openDoc}><InventoryPage /></NavContext.Provider>, lotUrl);
    fireEvent.click(await screen.findByRole('button', { name: 'SC-2026-000011' }));
    expect(openDoc).toHaveBeenCalledWith('salesContracts', 11);
    expect(screen.getByRole('link', { name: 'GR-2026-000021' }).getAttribute('href')).toBe('/goods-receipts/21');
    fireEvent.click(screen.getByRole('button', { name: /Thao tác SW-24P/ }));
    expect(await screen.findByRole('menuitem', { name: 'Lịch sử cập nhật' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Thông tin hàng hóa' }));
    expect(await screen.findByText('Kệ A02')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Cập nhật$/ })).toBeNull();
  });
  it('retains out-of-scope lot quantities without an HĐ link or a null filter value', async () => {
    const hidden = lot(3, { sourceSalesContractId: null, sourceSalesContractNumber: null, ownerUserId: null, ownerName: null });
    mockApi({ '/auth/me': me(['INVENTORY.VIEW', 'SALES_CONTRACT.VIEW']), '/inventories/lots': page([hidden, lots[1]]),
      [optionsPath]: { items: [options[1]], total: 1 } });
    const openDoc = vi.fn();
    wrap(<NavContext.Provider value={openDoc}><InventoryPage /></NavContext.Provider>, lotUrl);
    expect(await screen.findByText('SW-24P')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'SC-2026-000012' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'SC-2026-000011' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bộ lọc nguồn' }));
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'HĐ nguồn' }), { key: 'ArrowDown' });
    await screen.findByRole('option', { name: 'SC-2026-000012' });
    expect(screen.queryByRole('option', { name: 'null' })).toBeNull();
    expect(openDoc).not.toHaveBeenCalled();
  });

  it('I-IVF-03: exposes the lot price action and VND value to a priced inventory reader', async () => {
    const priced = { ...lots[0], stockValue: '750385', unitPrice: '10.0049', currencyCode: 'USD',
      exchangeRate: '25000.5', receiptUnitPriceVnd: '250128' };
    mockApi({ '/auth/me': me(['INVENTORY.VIEW', 'INVENTORY.VIEW_PRICE']), '/inventories/lots': page([priced], true) });
    wrap(<InventoryPage />, lotUrl);
    expect(await screen.findByRole('columnheader', { name: /Giá trị tồn tham khảo/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '750.385' }));
    expect(await screen.findByRole('dialog', { name: /Tài chính lô/ })).toBeTruthy();
    expect(screen.getByDisplayValue('10,0049 USD')).toBeTruthy();
  });

  it('I-IVF-04: hides every finance column and action for an unpriced reader', async () => {
    mockApi({ '/auth/me': me(['INVENTORY.VIEW']), '/inventories/lots': page([lots[0]]) });
    wrap(<InventoryPage />, lotUrl);
    expect(await screen.findByText('SW-24P')).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: /Giá trị tồn tham khảo/ })).toBeNull();
    expect(screen.queryByRole('dialog', { name: /Tài chính lô/ })).toBeNull();
  });

  it('drills from summary using the exact warehouse and product IDs', async () => {
    mockApi({
      '/auth/me': me(['INVENTORY.VIEW']),
      '/inventories?': { items: [{ id: 7, warehouse: { id: 1, code: 'HCM', name: 'HCM' },
        product: { id: 5, partNumber: 'SW-24P', name: 'Switch', uom: 'PCS' },
        onHandQuantity: '4', reservedQuantity: '1', availableQuantity: '3' }], total: 1, canViewPrice: false },
      '/inventories/lots?page=1&size=25&warehouseId=1&productId=5': page([lots[0]]),
    });
    wrap(<InventoryPage />, '/inventory?q=SW&sort=partNumber');
    const pn = await screen.findByRole('link', { name: 'SW-24P' });
    expect(screen.getByRole('link', { name: 'Lịch sử' }).getAttribute('href')).toBe('/inventory-transactions?warehouseId=1&productId=5');
    expect(pn.getAttribute('href')).toBe('/inventory?view=lots&warehouseId=1&productId=5');
    fireEvent.click(pn);
    expect(await screen.findByText('PN · SW-24P')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Theo lô' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('link', { name: 'Lịch sử' }).getAttribute('href')).toBe('/inventory-transactions?warehouseId=1&productId=5&lotId=1');
  });

  it('loads current serials for the selected lot and links each SN to its exact transaction context', async () => {
    mockApi({
      '/auth/me': me(['INVENTORY.VIEW']),
      '/inventories/lots': page([lots[1]]),
      '/inventories/lots/context?lotId=2': {
        label: { warehouseId: 1, productId: 6, goodsReceiptNumber: 'GR-2026-000022' },
      },
      '/inventories/serials?page=1&size=25&warehouseId=1&productId=6&lotId=2': {
        items: [{ ...lots[1], id: 10, lotId: 2, serialNumber: 'AX-001', serialStatus: 'RESERVED' }], total: 1,
      },
      '/inventories/serials?page=1&size=25&warehouseId=1&productId=6&lotId=2&serialStatus=IN_STOCK': {
        items: [], total: 0,
      },
    });
    wrap(<InventoryPage />, lotUrl);
    fireEvent.click(await screen.findByRole('link', { name: 'RT-AX' }));
    const serial = await screen.findByRole('link', { name: 'AX-001' });
    expect(serial.getAttribute('href')).toBe('/inventory-transactions?view=serials&warehouseId=1&productId=6&lotId=2&serialId=10');
    expect(screen.getByText('Đang giữ chỗ')).toBeTruthy();
    expect(await screen.findByText(/PNK gốc · GR-2026-000022/)).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Trạng thái SN' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Trong kho' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'AX-001' })).toBeNull());
    expect(screen.getByText(/PNK gốc · GR-2026-000022/)).toBeTruthy();
  });

});

describe('INV5.5 transaction value (INVENTORY.VIEW_PRICE)', () => {
  const row = { id: 1, createdAt: '2026-12-15T03:00:00Z', warehouseId: 1, warehouseCode: 'HCM', warehouseName: 'Kho HCM', productId: 5,
    partNumber: 'CB-1', productName: 'Cable', uom: 'PCS', movementType: 'OUT', quantity: '3', sourceDocumentType: 'GI',
    documentNumber: 'GI-2026-000007', documentId: 7 };
  it('shows the reference value of a movement to a priced reader', async () => {
    mockApi({ '/auth/me': me(['INVENTORY.VIEW', 'INVENTORY.VIEW_PRICE']),
      '/inventories/transactions': { items: [{ ...row, transactionValue: '475669' }], total: 1, canViewPrice: true } });
    wrap(<InventoryTransactionsPage />, '/inventory-transactions');
    expect(await screen.findByRole('columnheader', { name: /Giá trị \(VND\)/ })).toBeTruthy();
    expect(screen.getByText('475.669')).toBeTruthy();
  });
  it('has no value column for a reader the API marks unpriced', async () => {
    mockApi({ '/auth/me': me(['INVENTORY.VIEW', 'GI.VIEW_PRICE']), '/inventories/transactions': { items: [row], total: 1, canViewPrice: false } });
    wrap(<InventoryTransactionsPage />, '/inventory-transactions');
    expect(await screen.findByText('CB-1')).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: /Giá trị \(VND\)/ })).toBeNull();
  });
});
