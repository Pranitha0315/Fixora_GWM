import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, map } from 'rxjs';
import type { Observable } from 'rxjs';

import { ApiUrlService } from '../../../core/config/api-url.service';

import type {
  Part,
  PartUpsert,
  StockAdjust,
  PartsOrder,
  PartsOrderCreate,
} from '../models/part.model';

import {
  validatePartResponse,
  validatePartListResponse,
  validatePartsOrderResponse,
  validatePartsOrderListResponse,
} from '../utils/part-response.validator';

@Injectable({
  providedIn: 'root',
})
export class PartsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  private readonly partsUrl = 'api/v1/manager/inventory/parts';
  private readonly ordersUrl = 'api/v1/manager/inventory/orders';

  getParts(lowOnly = false): Observable<readonly Part[]> {
    return defer(() => {
      let params = new HttpParams();

      if (lowOnly) {
        params = params.set('lowOnly', 'true');
      }

      return this.http.get<unknown>(
        this.apiUrl.resolve(this.partsUrl),
        { params },
      );
    }).pipe(
      map(validatePartListResponse),
    );
  }

  createPart(request: PartUpsert): Observable<Part> {
    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(this.partsUrl),
        request,
      ),
    ).pipe(
      map(validatePartResponse),
    );
  }

  updatePart(id: string, request: PartUpsert): Observable<Part> {
    if (!id) {
      return defer(() => { throw new Error('Part ID is required.'); });
    }

    return defer(() =>
      this.http.put<unknown>(
        this.apiUrl.resolve(`${this.partsUrl}/${id}`),
        request,
      ),
    ).pipe(
      map(validatePartResponse),
    );
  }

  adjustStock(partId: string, request: StockAdjust): Observable<Part> {
    if (!partId) {
      return defer(() => { throw new Error('Part ID is required.'); });
    }

    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(`${this.partsUrl}/${partId}/adjust`),
        request,
      ),
    ).pipe(
      map(validatePartResponse),
    );
  }

  getOrders(): Observable<readonly PartsOrder[]> {
    return defer(() =>
      this.http.get<unknown>(
        this.apiUrl.resolve(this.ordersUrl),
      ),
    ).pipe(
      map(validatePartsOrderListResponse),
    );
  }

  placeOrder(request: PartsOrderCreate): Observable<PartsOrder> {
    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(this.ordersUrl),
        request,
      ),
    ).pipe(
      map(validatePartsOrderResponse),
    );
  }

  markDelivered(orderId: string): Observable<PartsOrder> {
    if (!orderId) {
      return defer(() => { throw new Error('Order ID is required.'); });
    }

    return defer(() =>
      this.http.post<unknown>(
        this.apiUrl.resolve(`${this.ordersUrl}/${orderId}/delivered`),
        null,
      ),
    ).pipe(
      map(validatePartsOrderResponse),
    );
  }
}
