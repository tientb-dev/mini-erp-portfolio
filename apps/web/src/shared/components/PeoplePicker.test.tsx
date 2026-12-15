import { useState } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { mockApi, wrap } from '../../test/helpers/api';
import { PeoplePicker, PersonPickerField } from './PeoplePicker';

it('keeps explicit selections across server pages, a search and refresh', async () => {
  const employee = (id: number, name: string) => ({ id, code: String(id), name });
  const first = employee(1, 'Nhân sự một');
  const later = employee(26, 'Nhân sự hai');
  mockApi({
    '/picker?q=&page=1': { total: 26, items: Array.from({ length: 25 }, (_, i) => i ? employee(i + 1, 'Nhân sự ' + (i + 1)) : first) },
    '/picker?q=&page=2': { total: 26, items: [later] },
    '/picker?q=absent': { total: 0, items: [] },
  });
  const confirm = vi.fn();
  wrap(<PeoplePicker title="Chọn người dùng" path="/picker" map={row => row} multiple onClose={vi.fn()} onConfirm={confirm} />);
  fireEvent.click(await screen.findByRole('checkbox', { name: first.name }));
  fireEvent.click(screen.getByRole('button', { name: /trang sau|trang tiếp|next page/i }));
  fireEvent.click(await screen.findByRole('checkbox', { name: later.name }));
  const search = screen.getByRole('textbox', { name: 'Tìm kiếm' });
  fireEvent.change(search, { target: { value: 'absent' } });
  expect(await screen.findByText('Không có kết quả tìm kiếm')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
  // Làm mới remounts the toolbar controls (COMMON-LIST-002), so read the search box again.
  await waitFor(() => expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Tìm kiếm' }).value).toBe(''));
  expect(await screen.findByText('Đã chọn 2')).toBeTruthy();
  const submit = screen.getByRole<HTMLButtonElement>('button', { name: 'Xác nhận' });
  await waitFor(() => expect(submit.disabled).toBe(false));
  fireEvent.click(submit);
  await waitFor(() => expect(confirm).toHaveBeenCalledWith([expect.objectContaining(first), expect.objectContaining(later)]));
}, 15_000);


it('ignores a late response from a previous document context', async () => {
  let finishOld!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finishOld = resolve; });
  const page = (id: number, fullName: string) => new Response(JSON.stringify({
    total: 1, items: [{ id, employeeCode: String(id), fullName }],
  }));
  const fetchPeople = vi.spyOn(globalThis, 'fetch').mockImplementation(async input =>
    String(input).includes('version=1') ? pending : page(2, 'Ứng viên mới'));
  function Editor() {
    const [version, setVersion] = useState(1);
    return <>
      <button onClick={() => setVersion(2)}>Đổi ngữ cảnh</button>
      <PersonPickerField label="Người xử lý" path={`/picker?version=${version}`} id="" onChange={vi.fn()} />
    </>;
  }
  wrap(<Editor />);
  const next = screen.getByRole('button', { name: 'Đổi ngữ cảnh' });
  fireEvent.click(screen.getByRole('button', { name: 'Chọn Người xử lý' }));
  await waitFor(() => expect(fetchPeople.mock.calls.some(([url]) => String(url).includes('version=1'))).toBe(true));
  fireEvent.click(next);
  expect(await screen.findByRole('option', { name: /^Ứng viên mới/ })).toBeTruthy();
  await act(async () => { finishOld(page(1, 'Ứng viên cũ')); });
  expect(screen.queryByRole('option', { name: /^Ứng viên cũ/ })).toBeNull();
});

it('selects only unlocked rows with the page checkbox', async () => {
  mockApi({ '/picker': { total: 2, items: [
    { id: 1, code: 'U1', name: 'Thành viên cũ', active: true },
    { id: 2, code: 'U2', name: 'Thành viên mới', active: true },
  ] } });
  const confirm = vi.fn();
  wrap(<PeoplePicker title="Thêm người dùng" kind="USER" multiple selectedIds={[1]} path="/picker"
    map={row => row} onClose={vi.fn()} onConfirm={confirm} />);
  expect((await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Thành viên cũ' })).disabled).toBe(true);
  expect(screen.getByText('Đã thêm')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn tất cả dòng đang hiển thị' }));
  expect(screen.getByText('Đã chọn 1')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
  expect(confirm).toHaveBeenCalledWith([expect.objectContaining({ id: 2 })]);
});

it('clears a saved person only through the explicit clear action', () => {
  const change = vi.fn();
  wrap(<PersonPickerField label="PM phụ trách" id="2" name="Quản lý dự án" path="/picker" onChange={change} />);
  expect(screen.getByDisplayValue('Quản lý dự án')).toBeTruthy();
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('Xóa lựa chọn PM phụ trách'));
  expect(change).toHaveBeenCalledWith('', '');
});
