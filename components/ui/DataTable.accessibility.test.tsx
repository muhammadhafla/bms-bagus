import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DataTable, type Column } from './DataTable/DataTable';

interface TestData {
  id: string;
  name: string;
  count: number;
}

describe('DataTable Accessibility', () => {
  const columns: Column<TestData>[] = [
    { key: 'id', header: 'ID', sortable: false },
    { key: 'name', header: 'Nama', sortable: true },
    { key: 'count', header: 'Jumlah', sortable: true },
  ];

  const data: TestData[] = [
    { id: '1', name: 'Barang A', count: 10 },
    { id: '2', name: 'Barang B', count: 20 },
  ];

  it('renders table headers with correct aria-sort when not sorted', () => {
    const handleSort = vi.fn();
    render(<DataTable columns={columns} data={data} keyField="id" onSort={handleSort} />);

    // ID column is not sortable, so should not have aria-sort
    const idHeader = screen.getByRole('columnheader', { name: 'ID' });
    expect(idHeader).not.toHaveAttribute('aria-sort');

    // Name column is sortable, should have aria-sort="none" because sortKey is undefined
    const nameHeader = screen.getByRole('columnheader', { name: 'Nama' });
    expect(nameHeader).toHaveAttribute('aria-sort', 'none');

    // Count column is sortable, should have aria-sort="none"
    const countHeader = screen.getByRole('columnheader', { name: 'Jumlah' });
    expect(countHeader).toHaveAttribute('aria-sort', 'none');
  }, 10000);

  it('renders table headers with correct aria-sort when sorted asc', () => {
    const handleSort = vi.fn();
    render(
      <DataTable
        columns={columns}
        data={data}
        keyField="id"
        sortKey="name"
        sortDirection="asc"
        onSort={handleSort}
      />,
    );

    expect(screen.getByRole('columnheader', { name: 'Nama' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(screen.getByRole('columnheader', { name: 'Jumlah' })).toHaveAttribute(
      'aria-sort',
      'none',
    );
  }, 10000);

  it('renders table headers with correct aria-sort when sorted desc', () => {
    const handleSort = vi.fn();
    render(
      <DataTable
        columns={columns}
        data={data}
        keyField="id"
        sortKey="count"
        sortDirection="desc"
        onSort={handleSort}
      />,
    );

    expect(screen.getByRole('columnheader', { name: 'Nama' })).toHaveAttribute('aria-sort', 'none');
    expect(screen.getByRole('columnheader', { name: 'Jumlah' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  }, 10000);

  it('uses list and listitem roles in mobile view when onRowClick is not provided', () => {
    render(
      <DataTable
        columns={columns}
        data={data}
        keyField="id"
        mobileRender={(item) => <div>{item.name}</div>}
      />,
    );

    const list = screen.getByRole('list');
    expect(list).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Barang A');
    expect(items[1]).toHaveTextContent('Barang B');
  });

  it('uses role="button" with keyboard activation in mobile view when onRowClick is provided', () => {
    const handleRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        data={data}
        keyField="id"
        onRowClick={handleRowClick}
        mobileRender={(item) => <div>{item.name}</div>}
      />,
    );

    const list = screen.getByRole('list');
    const items = Array.from(list.children);
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute('role', 'button');
    expect(items[0]).toHaveAttribute('tabIndex', '0');

    fireEvent.keyDown(items[0], { key: 'Enter' });
    fireEvent.keyDown(items[1], { key: ' ' });
    expect(handleRowClick).toHaveBeenCalledTimes(2);
    expect(handleRowClick).toHaveBeenNthCalledWith(1, data[0]);
    expect(handleRowClick).toHaveBeenNthCalledWith(2, data[1]);
  });

  it('renders keyboard-scrollable region, scope="col" on headers, and sr-only caption when provided', () => {
    render(
      <DataTable
        columns={columns}
        data={data}
        keyField="id"
        caption="Daftar stok barang"
      />,
    );

    const region = screen.getByRole('region', { name: 'Daftar stok barang' });
    expect(region).toHaveAttribute('tabindex', '0');

    const caption = document.querySelector('caption');
    expect(caption).toBeInTheDocument();
    expect(caption).toHaveClass('sr-only');
    expect(caption).toHaveTextContent('Daftar stok barang');

    const headers = screen.getAllByRole('columnheader');
    headers.forEach((th) => {
      expect(th).toHaveAttribute('scope', 'col');
    });
  });

  it('uses ariaLabel over caption for the scrollable region when both are provided', () => {
    render(
      <DataTable
        columns={columns}
        data={data}
        keyField="id"
        caption="Ringkasan"
        ariaLabel="Tabel ringkasan inventaris"
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Tabel ringkasan inventaris' }),
    ).toBeInTheDocument();
  });

  it('ignores click and keydown events originating from nested interactive controls', () => {
    const handleRowClick = vi.fn();
    const handleButtonClick = vi.fn();
    const handleCheck = vi.fn();
    const cols: Column<TestData>[] = [
      {
        key: 'check',
        header: 'Pilih',
        render: (item) => (
          <input
            type="checkbox"
            aria-label={`Pilih ${item.name}`}
            onChange={handleCheck}
          />
        ),
      },
      { key: 'name', header: 'Nama' },
      {
        key: 'aksi',
        header: 'Aksi',
        render: (item) => (
          <button type="button" onClick={handleButtonClick}>
            Hapus {item.name}
          </button>
        ),
      },
    ];

    render(
      <DataTable
        columns={cols}
        data={data}
        keyField="id"
        onRowClick={handleRowClick}
      />,
    );

    const checkbox = screen.getByRole('checkbox', { name: 'Pilih Barang A' });
    fireEvent.click(checkbox);
    expect(handleCheck).toHaveBeenCalledTimes(1);
    expect(handleRowClick).not.toHaveBeenCalled();

    const button = screen.getByRole('button', { name: 'Hapus Barang A' });
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(handleButtonClick).toHaveBeenCalledTimes(1);
    expect(handleRowClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Barang A'));
    expect(handleRowClick).toHaveBeenCalledTimes(1);
    expect(handleRowClick).toHaveBeenCalledWith(data[0]);
  });
});
