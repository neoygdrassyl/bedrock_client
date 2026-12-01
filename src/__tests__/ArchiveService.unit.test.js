import { beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ delete: vi.fn() }));
vi.mock('../shared/api/http-common', () => ({ default: http }));

import SERVICE_ARCHIVE from '../features/archive/api/archive.service';

describe('archive service', () => {
  beforeEach(() => http.delete.mockClear());

  it('removes an item with the path the backend route expects (/x/:idFun&:idBox&:folder)', () => {
    SERVICE_ARCHIVE.delete_x(1, 2, 'A/7&B');
    expect(http.delete).toHaveBeenCalledWith('/archive/x/1&2&A%2F7%26B');
  });
});
