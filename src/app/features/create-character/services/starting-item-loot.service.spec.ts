import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';

import { AuthService } from '../../../core/services/auth.service';
import { LootApiResponse } from '../../../shared/models/loot-api.model';
import { StartingItemLootService } from './starting-item-loot.service';

describe('StartingItemLootService', () => {
  let service: StartingItemLootService;
  let httpTesting: HttpTestingController;
  const user = signal<{ id: number } | null>(null);

  beforeEach(() => {
    user.set({ id: 5 });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { user } }],
    });
    service = TestBed.inject(StartingItemLootService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  const isCreate = (r: { method: string; url: string }) => r.method === 'POST' && r.url.endsWith('/dh/loot/custom');

  function flushSearch(filter: 'isOfficial' | 'createdByUserId', items: Partial<LootApiResponse>[]): void {
    const search = httpTesting.expectOne(r => r.method === 'GET' && r.url.endsWith('/dh/loot'));
    expect(search.request.params.get(filter)).toBe(filter === 'isOfficial' ? 'true' : '5');
    search.flush({ content: items, currentPage: 0, pageSize: 100, totalElements: items.length, totalPages: 1 });
  }

  it('reuses an official item with exactly the same name', () => {
    let id: number | undefined;
    service.resolveLootId({ name: 'Torch', isConsumable: false }).subscribe(v => (id = v));

    flushSearch('isOfficial', [{ id: 1, name: 'Everburning Torch' }, { id: 2, name: 'torch' }]);

    expect(id).toBe(2);
  });

  it('creates a private item when only similar or redacted names exist', () => {
    let id: number | undefined;
    service
      .resolveLootId({ name: 'Torch', isConsumable: true, description: 'Bright.' })
      .subscribe(v => (id = v));

    flushSearch('isOfficial', [{ id: 1, name: 'Everburning Torch' }, { id: 3 }]);
    flushSearch('createdByUserId', [{ id: 4, name: 'Torch of mine', createdByUserId: 5 }]);
    const create = httpTesting.expectOne(isCreate);
    expect(create.request.body).toEqual({ name: 'Torch', description: 'Bright.', tier: 1, isConsumable: true });
    create.flush({ id: 7, name: 'Torch' });

    expect(id).toBe(7);
  });

  it('reuses an item the player already created with exactly the same name', () => {
    let id: number | undefined;
    service.resolveLootId({ name: 'Torch', isConsumable: false }).subscribe(v => (id = v));

    flushSearch('isOfficial', []);
    flushSearch('createdByUserId', [{ id: 6, name: 'Torch', createdByUserId: 5 }]);

    httpTesting.expectNone(isCreate);
    expect(id).toBe(6);
  });

  it('never picks an item someone else created, even if a search returns one', () => {
    let id: number | undefined;
    const someoneElses = { id: 9, name: 'Torch', createdByUserId: 8, isOfficial: false, isPublic: true };
    service.resolveLootId({ name: 'Torch', isConsumable: false }).subscribe(v => (id = v));

    flushSearch('isOfficial', [someoneElses]);
    flushSearch('createdByUserId', [someoneElses]);
    httpTesting.expectOne(isCreate).flush({ id: 10, name: 'Torch' });

    expect(id).toBe(10);
  });

  it('creates an item without a second search when the player is unknown', () => {
    user.set(null);
    service.resolveLootId({ name: 'Torch', isConsumable: false }).subscribe();

    flushSearch('isOfficial', []);

    httpTesting.expectOne(isCreate).flush({ id: 11, name: 'Torch' });
  });

  it('finds an item again whose name had to be shortened', () => {
    let id: number | undefined;
    const name = 'x'.repeat(250);
    service.resolveLootId({ name, isConsumable: false }).subscribe(v => (id = v));

    flushSearch('isOfficial', []);
    flushSearch('createdByUserId', [{ id: 12, name: name.slice(0, 200), createdByUserId: 5 }]);

    expect(id).toBe(12);
  });

  it('shortens a name the API would reject, keeping the full text as the description', () => {
    const name = 'x'.repeat(250);
    service.resolveLootId({ name, isConsumable: false }).subscribe();

    flushSearch('isOfficial', []);
    flushSearch('createdByUserId', []);
    const create = httpTesting.expectOne(isCreate);

    expect(create.request.body.name.length).toBe(200);
    expect(create.request.body.description).toBe(name);
    create.flush({ id: 8 });
  });
});
