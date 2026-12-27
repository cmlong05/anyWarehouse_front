/**
 * 电商平台相关 API
 */
import { apiClient } from './base';
import type {
    PaginatedResponse,
    PlatformListing,
    EcommerceSummary,
    ItemPlatformListing,
} from '$lib/index';

export interface PlatformListingListParams {
    platform?: string;
    link_status?: string;
    search?: string;
    ordering?: string;
    page?: number;
    page_size?: number;
}

export interface EcommerceRefreshStatus {
    running: boolean;
    skipped?: boolean;
    platform?: string;
    total: number;
    checked: number;
    updated: number;
    error: string;
    started_at: string | null;
    finished_at: string | null;
}

export interface EcommerceRefreshResult extends EcommerceRefreshStatus {
    started?: boolean;
}

export interface ItemPlatformListingCreatePayload {
    item: number;
    platform: string;
    external_id: string;
    url?: string;
    link_type: string;
    label?: string;
    sort_order?: number;
}

export interface ItemPlatformListingUpdatePayload {
    link_type?: string;
    label?: string;
    sort_order?: number;
    url?: string;
}

export class EcommerceAPI {
    private client = apiClient;
    private readonly basePath = '/ecommerce/listings/';

    listListings(params: PlatformListingListParams = {}): Promise<PaginatedResponse<PlatformListing>> {
        const query: Record<string, string> = {};
        if (params.platform) query.platform = params.platform;
        if (params.link_status) query.link_status = params.link_status;
        if (params.search) query.search = params.search;
        if (params.ordering) query.ordering = params.ordering;
        if (params.page !== undefined) query.page = String(params.page);
        if (params.page_size !== undefined) query.page_size = String(params.page_size);
        return this.client.get(this.basePath, Object.keys(query).length > 0 ? query : undefined);
    }

    summary(platform: string): Promise<EcommerceSummary> {
        return this.client.get(`${this.basePath}summary/`, { platform });
    }

    refresh(platform: string): Promise<EcommerceRefreshResult> {
        return this.client.post(`${this.basePath}refresh/`, { platform });
    }

    refreshStatus(platform: string): Promise<EcommerceRefreshStatus> {
        return this.client.get(`${this.basePath}refresh/status/`, { platform });
    }
}

export class ItemPlatformListingAPI {
    private client = apiClient;
    private readonly basePath = '/ecommerce/item-listings/';

    listByItem(itemId: number): Promise<ItemPlatformListing[]> {
        return this.client.get(this.basePath, { item_id: String(itemId) });
    }

    create(data: ItemPlatformListingCreatePayload): Promise<ItemPlatformListing> {
        return this.client.post(this.basePath, data);
    }

    update(id: number, data: ItemPlatformListingUpdatePayload): Promise<ItemPlatformListing> {
        return this.client.patch(`${this.basePath}${id}/`, data);
    }

    delete(id: number): Promise<void> {
        return this.client.deleteNoContent(`${this.basePath}${id}/`);
    }
}

export const ecommerceAPI = new EcommerceAPI();
export const itemPlatformListingAPI = new ItemPlatformListingAPI();
