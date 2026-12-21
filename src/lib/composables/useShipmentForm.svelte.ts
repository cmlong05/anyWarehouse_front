/**
 * 发货单表单共享逻辑
 */
import { shipmentAPI, salesOrderAPI, customerAPI } from '$lib/api';
import type { CustomerAddress, SalesOrder, SalesOrderBrief, SalesOrderItem } from '$lib/index';
import type { Shipment, ShipmentStatus, ShipmentCreateRequest } from '$lib/shipmentTypes';
import { safeParseFloat, normalizeAddressValue, addressMatches } from '$lib/utils';
import { getErrorMessage } from '$lib/utils/errors';
import {
    getBatchAddableOrderItems,
    getMaxEditableShipmentQuantity,
} from '$lib/utils/shipment';

export interface ShipmentPlanItem {
    id: string;
    orderItemId: number;
    sku: string;
    itemName: string;
    /** 关联的 Item 主键 ID，提交时用于建立 item FK（不依赖 SKU 快照） */
    itemId?: number;
    quantityOrdered: number;
    quantityProcessed: number;
    quantityPrepared: number;
    quantityPendingReal: number;
    quantityPlan: number;
    currentStock?: number | null;
}

export interface UseShipmentFormOptions {
    mode: 'create' | 'edit';
    shipmentId?: number;
    initialOrderId?: number;
    onSuccess?: (shipment: Shipment) => void;
}

export function useShipmentForm(options: UseShipmentFormOptions) {
    // 表单数据
    let shipmentNo = $state('');
    let status = $state<ShipmentStatus>('draft');
    let shippingAddress = $state('');
    let contactPerson = $state('');
    let contactPhone = $state('');
    let notes = $state('');
    let companyName = $state('');
    let paymentTerms = $state('');
    let email = $state('');
    let mobile = $state('');
    let taxNumber = $state('');
    let country = $state('');
    let province = $state('');
    let city = $state('');
    let district = $state('');
    let postalCode = $state('');
    let detailAddress2 = $state('');
    let remark = $state('');
    let customerAddresses = $state<CustomerAddress[]>([]);
    let selectedOrderId = $state<number | null>(null);
    let orderLocked = $state(false);
    // 订单加载请求序号，用于丢弃过期响应（快速切换订单时）
    let orderLoadToken = 0;

    // 计划明细
    let planItems = $state<ShipmentPlanItem[]>([]);

    // 可选数据
    let availableOrderItems = $state<SalesOrderItem[]>([]);
    let availableOrders = $state<SalesOrderBrief[]>([]);

    // 状态
    let loading = $state(true);
    let saving = $state(false);
    let error = $state('');
    let success = $state('');
    let initialLoadSucceeded = $state(options.mode === 'create');
    let itemsLoaded = $state(options.mode === 'create');
    let initialLoadFailed = $state(false);
    let ordersLoading = $state(false);
    let ordersLoadFailed = $state(false);

    // 计算属性
    const canSubmit = $derived(
        options.mode === 'create' || (initialLoadSucceeded && itemsLoaded)
    );
    const totalPlanned = $derived(planItems.reduce((sum, item) => sum + item.quantityPlan, 0));
    const totalPending = $derived(availableOrderItems.reduce((sum, item) => sum + (item.quantity_pending_real || 0), 0));
    const totalPrepared = $derived(availableOrderItems.reduce((sum, item) => sum + (item.quantity_prepared || 0), 0));
    const displayableOrderItems = $derived(availableOrderItems.filter(item => !planItems.some(p => p.orderItemId === item.id)));

    async function init() {
        initialLoadFailed = false;
        if (options.mode === 'edit') {
            initialLoadSucceeded = false;
            itemsLoaded = false;
        }
        try {
            await loadOrders();

            orderLocked = options.mode === 'create' && options.initialOrderId != null;
            if (options.mode === 'edit' && options.shipmentId) {
                await loadShipment(options.shipmentId);
            } else {
                shipmentNo = generateShipmentNo();
                status = 'draft';
                if (options.initialOrderId) {
                    selectedOrderId = options.initialOrderId;
                    await onOrderSelect(options.initialOrderId);
                }
            }
        } catch (err) {
            initialLoadFailed = true;
            error = getErrorMessage(err, '加载数据失败');
        } finally {
            loading = false;
        }
    }

    async function retryInit() {
        if (loading) return;
        error = '';
        success = '';
        loading = true;
        await init();
    }

    function getNextPageNumber(nextUrl: string, currentPage: number): number {
        try {
            const parsed = new URL(nextUrl, 'http://localhost');
            const nextPage = Number(parsed.searchParams.get('page'));
            return Number.isInteger(nextPage) && nextPage > currentPage ? nextPage : currentPage + 1;
        } catch {
            return currentPage + 1;
        }
    }

    async function fetchAllOrderBriefs(params: { status: string; ordering?: string }): Promise<SalesOrderBrief[]> {
        const results: SalesOrderBrief[] = [];
        let page = 1;
        while (true) {
            const response = await salesOrderAPI.listBrief({
                ...params,
                page,
                page_size: 100,
            });
            results.push(...response.results);
            if (!response.next || response.results.length === 0) break;
            page = getNextPageNumber(response.next, page);
        }
        return results;
    }

    async function loadOrders() {
        if (ordersLoading) return;
        ordersLoading = true;
        ordersLoadFailed = false;
        try {
            const [confirmed, partial] = await Promise.all([
                fetchAllOrderBriefs({ status: 'confirmed', ordering: 'priority' }),
                fetchAllOrderBriefs({ status: 'partial', ordering: 'priority' }),
            ]);
            const merged = new Map<number, SalesOrderBrief>();
            for (const order of [...confirmed, ...partial]) {
                if (!merged.has(order.id)) merged.set(order.id, order);
            }
            availableOrders = [...merged.values()];
        } catch (err) {
            ordersLoadFailed = true;
            error = getErrorMessage(err, '加载订单失败');
        } finally {
            ordersLoading = false;
        }
    }

    async function retryLoadOrders() {
        if (ordersLoading || loading) return;
        error = '';
        await loadOrders();
        const initialOrderId = options.initialOrderId;
        if (
            options.mode === 'create' &&
            initialOrderId != null &&
            !ordersLoadFailed &&
            availableOrders.some(order => order.id === initialOrderId) &&
            (selectedOrderId !== initialOrderId || availableOrderItems.length === 0)
        ) {
            selectedOrderId = initialOrderId;
            await onOrderSelect(initialOrderId);
        }
    }

    function resetFormState() {
        shipmentNo = '';
        status = 'draft';
        shippingAddress = '';
        contactPerson = '';
        contactPhone = '';
        notes = '';
        companyName = '';
        paymentTerms = '';
        email = '';
        mobile = '';
        taxNumber = '';
        country = '';
        province = '';
        city = '';
        district = '';
        postalCode = '';
        detailAddress2 = '';
        remark = '';
        selectedOrderId = null;
        customerAddresses = [];
        availableOrderItems = [];
        planItems = [];
    }

    function buildPlanItems(shipment: Shipment): ShipmentPlanItem[] {
        if (!shipment.items?.length) return [];
        return shipment.items.map(item => {
            const orderItem = availableOrderItems.find(oi => oi.sku === item.sku);
            const shipmentQuantity = Math.round(safeParseFloat(item.quantity));
            const qtyProcessed = Math.round(safeParseFloat(item.quantity_processed));
            const orderQuantity = Math.round(
                safeParseFloat(orderItem?.quantity, shipmentQuantity),
            );
            const maxEditableQuantity = orderItem
                ? getMaxEditableShipmentQuantity({
                    orderQuantity,
                    quantityInShipments: Math.round(
                        safeParseFloat(
                            orderItem.quantity_in_shipments,
                            shipmentQuantity,
                        ),
                    ),
                    currentShipmentQuantity: shipmentQuantity,
                })
                : Math.max(0, shipmentQuantity - qtyProcessed);
            const plannedQuantity = Math.max(0, shipmentQuantity - qtyProcessed);

            return {
                id: `plan_${item.id}_${Date.now()}`,
                orderItemId: orderItem?.id || 0,
                sku: item.sku,
                itemName: item.product_name,
                itemId: orderItem?.item ?? item.item_detail?.id,
                quantityOrdered: orderQuantity,
                quantityProcessed: qtyProcessed,
                quantityPrepared: Math.round(safeParseFloat(orderItem?.quantity_prepared)),
                quantityPendingReal: maxEditableQuantity,
                quantityPlan: plannedQuantity,
                currentStock: orderItem?.item_detail?.total_storage ?? null,
            };
        });
    }

    async function fetchOrderDetailAndAddresses(orderId: number) {
        const orderDetail = await salesOrderAPI.get(orderId);
        const addresses = orderDetail.customer
            ? await customerAPI.getAddresses(orderDetail.customer)
            : [];
        return { orderDetail, addresses };
    }

    async function loadShipment(id: number) {
        try {
            const shipment = await shipmentAPI.get(id);
            const orderId = shipment.order ?? null;
            let orderDetail: SalesOrder | null = null;
            let addresses: CustomerAddress[] = [];
            if (orderId) {
                const fetched = await fetchOrderDetailAndAddresses(orderId);
                orderDetail = fetched.orderDetail;
                addresses = fetched.addresses;
            }

            shipmentNo = shipment.shipment_no;
            status = shipment.status;
            shippingAddress = shipment.shipping_address || '';
            contactPerson = shipment.contact_person || '';
            contactPhone = shipment.contact_phone || '';
            notes = shipment.notes || '';
            selectedOrderId = orderId;
            customerAddresses = addresses;
            availableOrderItems = [];
            if (orderDetail) {
                applyOrderDetail(orderDetail, addresses, false);
            }
            planItems = buildPlanItems(shipment);
            itemsLoaded = true;
            initialLoadSucceeded = true;
        } catch (err) {
            resetFormState();
            initialLoadSucceeded = false;
            itemsLoaded = false;
            initialLoadFailed = true;
            throw err;
        }
    }

    function getDefaultPlanQuantity(pendingReal: number, currentStock: number | null | undefined): number {
        if (currentStock == null) {
            return pendingReal;
        }
        return Math.min(pendingReal, Math.max(0, Math.round(currentStock)));
    }

    function findMatchingShippingAddress(order: { shipping_address?: string; contact_person?: string; contact_phone?: string } | null, addresses: CustomerAddress[]): CustomerAddress | null {
        if (!order || addresses.length === 0) return null;

        const normalizedOrderAddress = normalizeAddressValue(order.shipping_address);
        const normalizedContactPerson = normalizeAddressValue(order.contact_person);
        const normalizedContactPhone = normalizeAddressValue(order.contact_phone);

        return (
            addresses.find((address) =>
                addressMatches(address, normalizedOrderAddress) &&
                normalizeAddressValue(address.contact_name) === normalizedContactPerson &&
                normalizeAddressValue(address.phone) === normalizedContactPhone
            ) ||
            addresses.find((address) =>
                addressMatches(address, normalizedOrderAddress) &&
                normalizeAddressValue(address.contact_name) === normalizedContactPerson
            ) ||
            addresses.find((address) => addressMatches(address, normalizedOrderAddress)) ||
            null
        );
    }

    function applyOrderDetail(orderDetail: SalesOrder, addresses: CustomerAddress[], overwriteAddresses = false) {
        if (overwriteAddresses) {
            shippingAddress = orderDetail.shipping_address || '';
            contactPerson = orderDetail.contact_person || '';
            contactPhone = orderDetail.contact_phone || '';
            companyName = orderDetail.company_name || '';
            paymentTerms = orderDetail.payment_terms || '';
        } else {
            if (!shippingAddress) shippingAddress = orderDetail.shipping_address || '';
            if (!contactPerson) contactPerson = orderDetail.contact_person || '';
            if (!contactPhone) contactPhone = orderDetail.contact_phone || '';
            companyName = orderDetail.company_name || companyName;
            paymentTerms = orderDetail.payment_terms || paymentTerms;
        }

        customerAddresses = addresses;

        const matchedAddress = findMatchingShippingAddress(orderDetail, customerAddresses);
        if (matchedAddress) {
            email = matchedAddress.email || '';
            mobile = matchedAddress.mobile || '';
            taxNumber = matchedAddress.tax_number || '';
            country = matchedAddress.country || '';
            province = matchedAddress.province || '';
            city = matchedAddress.city || '';
            district = matchedAddress.district || '';
            postalCode = matchedAddress.postal_code || '';
            detailAddress2 = matchedAddress.detail_address2 || '';
            remark = matchedAddress.remark || '';
            companyName = matchedAddress.company || companyName;
        } else {
            email = '';
            mobile = '';
            taxNumber = '';
            country = '';
            province = '';
            city = '';
            district = '';
            postalCode = '';
            detailAddress2 = '';
            remark = '';
        }

        availableOrderItems = orderDetail.items.map(item => ({
            ...item,
            quantity_pending_real: safeParseFloat(item.quantity_pending_real),
            quantity_prepared: safeParseFloat(item.quantity_prepared),
        }));
    }

    async function loadOrderItems(orderId: number, overwriteAddresses = false) {
        const token = orderLoadToken;
        const { orderDetail, addresses } = await fetchOrderDetailAndAddresses(orderId);
        if (token !== orderLoadToken) return;
        applyOrderDetail(orderDetail, addresses, overwriteAddresses);
    }

    async function onOrderSelect(orderId: number) {
        const order = availableOrders.find(o => o.id === orderId);
        if (!order) {
            error = '未找到所选订单，请刷新后重试';
            return;
        }

        // 切换订单时立即清空上一订单的收货信息，避免沿用旧地址
        orderLoadToken += 1;
        planItems = [];
        availableOrderItems = [];
        shippingAddress = '';
        contactPerson = '';
        contactPhone = '';
        companyName = '';
        paymentTerms = '';
        email = '';
        mobile = '';
        taxNumber = '';
        country = '';
        province = '';
        city = '';
        district = '';
        postalCode = '';
        detailAddress2 = '';
        remark = '';
        error = '';

        try {
            await loadOrderItems(orderId, true);
        } catch (err) {
            error = getErrorMessage(err, '加载订单明细失败');
        }
    }

    function generateShipmentNo(): string {
        const now = new Date();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const dateStr = `${now.getFullYear()}${month}${day}`;
        const randomStr = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
        return `SH${dateStr}${randomStr}`;
    }

    function addItemToPlan(orderItem: SalesOrderItem) {
        const alreadyAdded = planItems.some(p => p.orderItemId === orderItem.id);
        if (alreadyAdded) return;

        const pendingReal = orderItem.quantity_pending_real || 0;
        const currentStock = orderItem.item_detail?.total_storage ?? null;
        const defaultPlanQty = getDefaultPlanQuantity(Math.round(pendingReal), currentStock);
        
        const planItem: ShipmentPlanItem = {
            id: `plan_${orderItem.id}_${Date.now()}`,
            orderItemId: orderItem.id,
            sku: orderItem.sku,
            itemName: orderItem.item_name,
            itemId: orderItem.item ?? orderItem.item_detail?.id,
            quantityOrdered: Math.round(safeParseFloat(orderItem.quantity)),
            quantityProcessed: Math.round(safeParseFloat(orderItem.quantity_processed)),
            quantityPrepared: Math.round(orderItem.quantity_prepared || 0),
            quantityPendingReal: Math.round(pendingReal),
            quantityPlan: defaultPlanQty,
            currentStock,
        };

        planItems = [...planItems, planItem];
    }

    function addAllToPlan() {
        const newItems = getBatchAddableOrderItems(displayableOrderItems)
            .filter(orderItem => !planItems.some(p => p.orderItemId === orderItem.id))
            .map(orderItem => {
                const pendingReal = orderItem.quantity_pending_real || 0;
                const currentStock = orderItem.item_detail?.total_storage ?? null;
                const defaultPlanQty = getDefaultPlanQuantity(Math.round(pendingReal), currentStock);

                return {
                    id: `plan_${orderItem.id}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                    orderItemId: orderItem.id,
                    sku: orderItem.sku,
                    itemName: orderItem.item_name,
                    itemId: orderItem.item ?? orderItem.item_detail?.id,
                    quantityOrdered: Math.round(safeParseFloat(orderItem.quantity)),
                    quantityProcessed: Math.round(safeParseFloat(orderItem.quantity_processed)),
                    quantityPrepared: Math.round(orderItem.quantity_prepared || 0),
                    quantityPendingReal: Math.round(pendingReal),
                    quantityPlan: defaultPlanQty,
                    currentStock,
                };
            });
        
        planItems = [...planItems, ...newItems];
    }

    function removePlanItem(id: string) {
        planItems = planItems.filter(item => item.id !== id);
    }

    function clearAllPlan() {
        planItems = [];
    }

    function fillAllPending() {
        planItems = planItems.map(item => ({
            ...item,
            quantityPlan: getDefaultPlanQuantity(item.quantityPendingReal, item.currentStock ?? null)
        }));
    }

    async function handleSubmit() {
        if (saving) return;
        if (!canSubmit) {
            error = options.mode === 'edit'
                ? '发货单明细尚未加载成功，请重试后再保存'
                : '数据尚未加载完成，请稍后重试';
            return;
        }
        if (!shipmentNo.trim()) {
            error = '请输入发货批次号';
            return;
        }
        if (!selectedOrderId) {
            error = options.mode === 'create' ? '请选择一个订单' : '缺少关联订单';
            return;
        }

        saving = true;
        error = '';

        try {
            const items = planItems
                .filter(item => item.quantityPlan > 0)
                .map(item => ({
                    order: selectedOrderId!,
                    sku: item.sku,
                    quantity: item.quantityPlan,
                    product_name: item.itemName,
                    item: item.itemId ?? undefined,
                }));

            if (options.mode === 'create') {
                const shipment = await shipmentAPI.create({
                    shipment_no: shipmentNo,
                    order_id: selectedOrderId,
                    shipping_address: shippingAddress,
                    contact_person: contactPerson,
                    contact_phone: contactPhone,
                    notes: notes,
                    items: items,
                    packages: []
                } as ShipmentCreateRequest);
                success = '发货单创建成功';
                options.onSuccess?.(shipment);
            } else {
                const data: Partial<ShipmentCreateRequest> = {
                    shipping_address: shippingAddress,
                    contact_person: contactPerson,
                    contact_phone: contactPhone,
                    notes: notes,
                    // 始终提交明细，否则用户清空计划后删除不会生效
                    items,
                };

                const shipment = await shipmentAPI.patch(options.shipmentId!, data);
                success = '发货单更新成功';
                options.onSuccess?.(shipment);
            }
        } catch (err) {
            error = getErrorMessage(err, options.mode === 'create' ? '创建失败' : '更新失败');
        } finally {
            saving = false;
        }
    }

    return {
        // 状态
        get shipmentNo() { return shipmentNo; },
        set shipmentNo(value) { shipmentNo = value; },
        get status() { return status; },
        set status(value) { status = value; },
        get shippingAddress() { return shippingAddress; },
        set shippingAddress(value) { shippingAddress = value; },
        get contactPerson() { return contactPerson; },
        set contactPerson(value) { contactPerson = value; },
        get contactPhone() { return contactPhone; },
        set contactPhone(value) { contactPhone = value; },
        get companyName() { return companyName; },
        set companyName(value) { companyName = value; },
        get paymentTerms() { return paymentTerms; },
        set paymentTerms(value) { paymentTerms = value; },
        get email() { return email; },
        set email(value) { email = value; },
        get mobile() { return mobile; },
        set mobile(value) { mobile = value; },
        get taxNumber() { return taxNumber; },
        set taxNumber(value) { taxNumber = value; },
        get country() { return country; },
        set country(value) { country = value; },
        get province() { return province; },
        set province(value) { province = value; },
        get city() { return city; },
        set city(value) { city = value; },
        get district() { return district; },
        set district(value) { district = value; },
        get postalCode() { return postalCode; },
        set postalCode(value) { postalCode = value; },
        get detailAddress2() { return detailAddress2; },
        set detailAddress2(value) { detailAddress2 = value; },
        get remark() { return remark; },
        set remark(value) { remark = value; },
        get customerAddresses() { return customerAddresses; },
        get notes() { return notes; },
        set notes(value) { notes = value; },
        get selectedOrderId() { return selectedOrderId; },
        set selectedOrderId(value) { selectedOrderId = value; },
        get orderLocked() { return orderLocked; },
        get planItems() { return planItems; },
        get availableOrderItems() { return availableOrderItems; },
        get availableOrders() { return availableOrders; },
        get loading() { return loading; },
        get saving() { return saving; },
        get canSubmit() { return canSubmit; },
        get initialLoadFailed() { return initialLoadFailed; },
        get ordersLoading() { return ordersLoading; },
        get ordersLoadFailed() { return ordersLoadFailed; },
        get error() { return error; },
        set error(value) { error = value; },
        get success() { return success; },
        set success(value) { success = value; },
        get totalPlanned() { return totalPlanned; },
        get totalPending() { return totalPending; },
        get totalPrepared() { return totalPrepared; },
        get displayableOrderItems() { return displayableOrderItems; },
        get mode() { return options.mode; },
        
        // 方法
        init,
        retryInit,
        retryLoadOrders,
        onOrderSelect,
        addItemToPlan,
        addAllToPlan,
        removePlanItem,
        clearAllPlan,
        fillAllPending,
        handleSubmit,
    };
}
