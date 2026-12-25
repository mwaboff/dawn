import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AdversaryService } from './adversary.service';
import { FeatureEditService } from './feature-edit.service';
import { FeatureUpdateRequest } from '../models/feature-api.model';

describe('FeatureEditService', () => {
  let service: FeatureEditService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        FeatureEditService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ]
    });

    service = TestBed.inject(FeatureEditService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should PUT feature update to correct endpoint', () => {
    const body: FeatureUpdateRequest = {
      name: 'Updated Feature',
      description: 'New desc',
      featureType: 'CLASS',
      expansionId: 1,
    };

    service.updateFeature(42, body).subscribe();

    const req = httpMock.expectOne('http://localhost:8080/api/dh/features/42');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(body);
    req.flush({ id: 42, ...body, costTagIds: [], modifierIds: [] });
  });

  it('should DELETE feature at correct endpoint', () => {
    service.deleteFeature(42).subscribe();

    const req = httpMock.expectOne('http://localhost:8080/api/dh/features/42');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('should include costTags and modifiers in request', () => {
    const body: FeatureUpdateRequest = {
      name: 'Feature',
      description: 'Desc',
      featureType: 'HOPE',
      expansionId: 1,
      costTags: [{ label: '1 Hope', category: 'HOPE' }],
      modifiers: [{ target: 'EVASION', operation: 'ADD', value: 2 }],
    };

    service.updateFeature(10, body).subscribe();

    const req = httpMock.expectOne('http://localhost:8080/api/dh/features/10');
    expect(req.request.body.costTags).toEqual([{ label: '1 Hope', category: 'HOPE' }]);
    expect(req.request.body.modifiers).toEqual([{ target: 'EVASION', operation: 'ADD', value: 2 }]);
    req.flush({});
  });

  it('reads the actions of a feature', () => {
    const received = vi.fn();
    service.getActions(42).subscribe(received);

    const req = httpMock.expectOne('http://localhost:8080/api/dh/features/42/actions');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ actions: [{ id: 7, actionType: 'PASSIVE', steps: [] }] });
    expect(received).toHaveBeenCalledWith([{ id: 7, actionType: 'PASSIVE', steps: [] }]);
  });

  it('replaces the actions of a feature and returns them as saved', () => {
    const received = vi.fn();
    service.replaceActions(42, [{ actionType: 'PASSIVE', steps: [] }]).subscribe(received);

    const req = httpMock.expectOne('http://localhost:8080/api/dh/features/42/actions');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ actions: [{ actionType: 'PASSIVE', steps: [] }] });
    req.flush({ actions: [{ id: 8, actionType: 'PASSIVE', steps: [] }] });
    expect(received).toHaveBeenCalledWith([{ id: 8, actionType: 'PASSIVE', steps: [] }]);
  });

  it.each([
    ['updating', () => service.updateFeature(42, {} as FeatureUpdateRequest)],
    ['deleting', () => service.deleteFeature(42)],
  ])('drops the shared list of adversaries after %s a feature', (_, save: () => Observable<unknown>) => {
    const clearCache = vi.spyOn(TestBed.inject(AdversaryService), 'clearCache');
    save().subscribe();
    expect(clearCache).not.toHaveBeenCalled();

    httpMock.expectOne(() => true).flush({});
    expect(clearCache).toHaveBeenCalled();
  });
});
