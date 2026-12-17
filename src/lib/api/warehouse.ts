/**
 * 仓储设置与待上架 API
 */
import { apiClient } from './client';
import type { ContainerBriefID } from '$lib';

export interface WarehouseSetting {
    id: number;
    default_receiving_container: number | null;
    default_receiving_container_code?: string | null;
    default_receiving_container_mark?: string | null;
}

export interface WarehouseSettingUpdateRequest {
    default_receiving_container: number | null;
}

export class WarehouseSettingAPI {
    async get(): Promise<WarehouseSetting> {
        return apiClient.get<WarehouseSetting>('/warehouse/warehouse-settings/');
    }

    async update(data: WarehouseSettingUpdateRequest): Promise<WarehouseSetting> {
        return apiClient.put<WarehouseSetting>('/warehouse/warehouse-settings/1/', data);
    }
}

export const warehouseSettingAPI = new WarehouseSettingAPI();

export async function getContainerBriefs(): Promise<ContainerBriefID[]> {
    return apiClient.get<ContainerBriefID[]>('/warehouse/container-brief/');
}

export interface PendingPutawayReceivingArea {
    id: number;
    fastCode: string;
    mark: string;
}

export interface PendingPutawayRow {
    container_id: number;
    container_code: string;
    container_mark: string;
    container_path: string;
    item_id: number;
    item_sku: string;
    item_name: string;
    quantity: number;
    date_added: string;
}

export interface PendingPutawayResponse {
    receiving_area: PendingPutawayReceivingArea | null;
    rows: PendingPutawayRow[];
}

export async function getPendingPutaway(): Promise<PendingPutawayResponse> {
    return apiClient.get<PendingPutawayResponse>('/warehouse/movements/pending-putaway/');
}
