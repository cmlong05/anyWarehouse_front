/**
 * API 模块
 * 
 * 此文件现在从新的模块化 API 导出所有功能。
 * 保持向后兼容，现有导入无需更改。
 */

// 导出 HTTP 客户端和基类
export {
    ApiClient,
    apiClient,
    ApiError
} from './api/client';

export { 
    BaseAPI, 
    BaseOrderAPI,
    type PaginatedResponse,
    type QueryParams
} from './api/base';

// 导出供应商相关 API
export {
    SupplierAPI,
    QuotationAPI,
    PurchaseOrderAPI,
    PurchaseOrderItemAPI,
    PurchasePaymentAPI,
    PurchasePaymentAllocationAPI,
    supplierAPI,
    quotationAPI,
    purchaseOrderAPI,
    purchaseOrderItemAPI,
    purchasePaymentAPI,
    purchasePaymentAllocationAPI,
} from './api/supplier';

// 导出客户相关 API
export {
    CustomerAPI,
    CustomerAddressAPI,
    CustomerQuotationAPI,
    SalesOrderAPI,
    SalesOrderItemAPI,
    SalesPaymentAPI,
    SalesPaymentAllocationAPI,
    customerAPI,
    customerAddressAPI,
    customerQuotationAPI,
    salesOrderAPI,
    salesOrderItemAPI,
    salesPaymentAPI,
    salesPaymentAllocationAPI,
} from './api/customer';

// 导出产品相关 API
export {
    ItemAPI,
    ComponentAPI,
    ItemBOMAPI,
    AttributeAPI,
    ReferenceLinkAPI,
    itemAPI,
    componentAPI,
    itemBOMAPI,
    attributeAPI,
    referenceLinkAPI,
    type ReferenceLinkCreatePayload,
    type ReferenceLinkUpdatePayload,
} from './api/product';

export type { ItemAssociationBrief } from './api/product';

// 导出电商平台相关 API
export {
    EcommerceAPI,
    ItemPlatformListingAPI,
    ecommerceAPI,
    itemPlatformListingAPI,
    type PlatformListingListParams,
    type EcommerceRefreshResult,
    type EcommerceRefreshStatus,
    type ItemPlatformListingCreatePayload,
    type ItemPlatformListingUpdatePayload,
} from './api/ecommerce';

// 导出发货相关 API
export {
    TrackingNumberAPI,
    ShipmentAPI,
    PackageAPI,
    ShipmentItemAPI,
    PackageItemAPI,
    PackageTrackingLegAPI,
    trackingNumberAPI,
    shipmentAPI,
    shipmentItemAPI,
    packageAPI,
    packageItemAPI,
    packageTrackingLegAPI,
} from './api/shipment';

// 导出系统设置 API
export {
    SystemSettingAPI,
    systemSettingAPI,
    type SystemSettingResponse,
    type PIDefaults,
    type SystemSettingUpdateRequest,
} from './api/settings';

// 导出出入库记录 API
export {
    InventoryMovementAPI,
    inventoryMovementAPI,
    type InventoryMovement,
    type InventoryMovementCreateRequest,
    type MovementType,
    type MovementSummary,
    type MovementFilters,
    type AvailableStorage,
    type AvailableStoragesResponse,
    getAvailableStoragesForItem,
} from './api/movement';

// 导出仓储 API
export {
    WarehouseSettingAPI,
    warehouseSettingAPI,
    getContainerBriefs,
    getPendingPutaway,
    type WarehouseSetting,
    type WarehouseSettingUpdateRequest,
    type PendingPutawayReceivingArea,
    type PendingPutawayRow,
    type PendingPutawayResponse,
} from './api/warehouse';
