<!-- 订单表单 -->
<!--
被依赖：
- `lib/components/forms/PurchaseOrderForm.svelte`
- `lib/components/forms/SalesOrderForm.svelte`
-->
<script lang="ts">
    /**
     * 通用订单表单组件 - TailwindCSS 版本
     * 支持采购订单和销售订单
     */
    import type { OrderFormData, OrderFormItem } from '$lib/composables/useOrderForm.svelte';
    import type { CustomerAddress } from '$lib';
    import { useOrderForm } from '$lib/composables/useOrderForm.svelte';
    import Svelecte from 'svelecte';
    import { getCurrencySymbol } from '$lib/utils/formatters';
    import { formatAddressInline } from '$lib/utils';
    import { getErrorMessage } from '$lib/utils/errors';
    import { itemAPI } from '$lib/api';
    import { DateInput, NumberStepper } from '../ui';
    import type { ItemVariant } from '$lib/types/variant';
    import { buildVariantAttributes } from '$lib/utils/variant';
    import { AddressInfo } from '$lib/components';
    import { OrderFormItemsSection } from '$lib/components/order';
    
    type OrderType = 'purchase' | 'sales';
    
    interface QuotationOption {
        value: number;
        label: string;
        quotation: unknown;
    }

    interface ShippingAddressOption {
        value: number;
        label: string;
        address: CustomerAddress;
        disabled?: boolean;
    }

    type ShippingAddressSelectValue = ShippingAddressOption | ShippingAddressOption[] | number | string | null | undefined;
    
    interface Props {
        type: OrderType;
        partnerId: number;
        partnerName?: string;
        /** 合作伙伴货币，由调用方传入；未传时从报价推导（采购单兼容模式） */
        currency?: string;
        initialData?: Partial<OrderFormData>;
        shippingAddresses?: CustomerAddress[];
        loadingShippingAddresses?: boolean;
        enableShippingAddressSelection?: boolean;
        initialShippingAddressId?: number | null;
        quotationOptions: QuotationOption[];
        loadingQuotations?: boolean;
        loading?: boolean;
        submitLabel?: string;
        onSubmit: (data: Record<string, unknown>) => void;
        onCancel: () => void;
    }
    
    let {
        type,
        partnerId,
        partnerName = '加载中...',
        currency = undefined,
        initialData = {},
        shippingAddresses = [],
        loadingShippingAddresses = false,
        enableShippingAddressSelection = false,
        initialShippingAddressId = null,
        quotationOptions,
        loadingQuotations = false,
        loading = false,
        submitLabel = '保存',
        onSubmit,
        onCancel
    }: Props = $props();

    // 直接使用 composable，不要用 $derived 包裹
    // svelte-ignore state_referenced_locally
    const orderForm = useOrderForm(partnerId, initialData);
    
    const {
        formData,
        errors,
        itemErrors,
        currentItem,
        priorityOptions,
        validate,
        validateItem,
        addItem,
        resetCurrentItem,
        removeItem,
        updateItemField,
        setCurrentItemQuotation,
        prepareSubmitData,
    } = orderForm;
    
    // 使用 $derived 包装计算属性，确保响应式更新
    const subtotal = $derived(orderForm.subtotal);
    const taxAmount = $derived(orderForm.taxAmount);
    const totalAmount = $derived(orderForm.totalAmount);

    // Svelecte 选中值
    let selectedQuotation = $state<QuotationOption | undefined>(undefined);

    // 订单货币：优先使用传入的合作伙伴货币（销售订单），否则从报价推导（采购订单兼容）
    const orderCurrency = $derived((() => {
        if (currency) return currency;
        // 采购订单：从第一个有报价的明细推导
        for (const item of formData.items) {
            if (item.quotation) {
                const opt = quotationOptions.find(o => o.value === item.quotation);
                const q = opt?.quotation as { currency?: string } | undefined;
                if (q?.currency) return q.currency;
            }
        }
        return 'CNY';
    })());

    let selectedShippingAddressId = $state<number | ''>('');
    let selectedShippingOption = $state<ShippingAddressOption | undefined>(undefined);
    let hasAppliedInitialShippingAddress = $state(false);
    let hasAppliedInitialItems = $state(false);
    let hasAppliedInitialShippingSnapshot = $state(false);
    let variantError = $state('');
    let loadingVariants = $state(false);

    function toDisplayText(value: unknown): string {
        if (value === null || value === undefined) return '';
        if (typeof value === 'string') return value;
        if (typeof value === 'number' || typeof value === 'boolean') return String(value);
        if (typeof value === 'object') {
            const obj = value as Record<string, unknown>;
            const preferred = obj.label ?? obj.name ?? obj.text ?? obj.value;
            return toDisplayText(preferred);
        }
        return '';
    }

    const shippingAddressOptions = $derived(
        shippingAddresses.map((address) => ({
            value: address.id,
            label: [
                toDisplayText(address.contact_name),
                toDisplayText(address.company),
                toDisplayText(address.city),
                address.status !== 'ACTIVE' ? '未启用' : ''
            ].filter(Boolean).join(' · ') || '地址',
            address,
            disabled: address.status !== 'ACTIVE'
        }))
    );

    const selectedShippingAddress = $derived(
        shippingAddresses.find((addr) => addr.id === selectedShippingAddressId) ?? null
    );
    const showManualShippingFields = $derived(
        !(type === 'sales' && enableShippingAddressSelection)
    );
    
    // 获取货币符号

    function applyShippingAddress(address: CustomerAddress) {
        formData.shipping_address = formatAddressInline(address);
        formData.contact_person = toDisplayText(address.contact_name);
        formData.contact_phone = toDisplayText(address.phone) || toDisplayText(address.mobile);
        formData.company_name = address.company || '';
    }

    function normalizeShippingAddressOption(value: ShippingAddressSelectValue): ShippingAddressOption | undefined {
        if (!value) return undefined;

        const selected = Array.isArray(value) ? value[0] : value;
        if (!selected) return undefined;

        if (typeof selected === 'number' || typeof selected === 'string') {
            const id = Number(selected);
            const address = shippingAddresses.find((addr) => addr.id === id);
            if (!address) return undefined;
            return {
                value: address.id,
                label: [
                    toDisplayText(address.contact_name),
                    toDisplayText(address.company),
                    toDisplayText(address.city),
                    address.status !== 'ACTIVE' ? '未启用' : ''
                ].filter(Boolean).join(' · ') || '地址',
                address,
                disabled: address.status !== 'ACTIVE'
            };
        }

        if (typeof selected === 'object') {
            const option = selected as Partial<ShippingAddressOption> & { value?: number | string };
            const optionValue = option.value;
            const normalizedValue = typeof optionValue === 'number' ? optionValue : Number(optionValue);
            const address = option.address || shippingAddresses.find((addr) => addr.id === normalizedValue);
            if (!address || Number.isNaN(normalizedValue)) return undefined;

            return {
                value: normalizedValue,
                label: option.label || [
                    toDisplayText(address.contact_name),
                    toDisplayText(address.company),
                    toDisplayText(address.city),
                    address.status !== 'ACTIVE' ? '未启用' : ''
                ].filter(Boolean).join(' · ') || '地址',
                address,
                disabled: address.status !== 'ACTIVE'
            };
        }

        return undefined;
    }

    function handleShippingAddressSelect(option: ShippingAddressSelectValue) {
        const normalizedOption = normalizeShippingAddressOption(option);
        selectedShippingOption = normalizedOption;

        if (!normalizedOption) {
            selectedShippingAddressId = '';
            return;
        }

        if (normalizedOption.address.status !== 'ACTIVE') {
            selectedShippingAddressId = '';
            return;
        }

        selectedShippingAddressId = normalizedOption.value;
        applyShippingAddress(normalizedOption.address);
    }

    function handleQuotationSelect(selected: QuotationOption | undefined) {
        variantError = '';
        if (selected && 'quotation' in selected) {
            const q = selected.quotation as { 
                id: number; 
                item?: number; 
                item_sku?: string; 
                item_name?: string; 
                item_name_en?: string;
                price: string;
                item_total_storage?: number;
                item_is_variant_template?: boolean;
                is_variant_template?: boolean;
            };
            setCurrentItemQuotation(q);
        } else {
            setCurrentItemQuotation(undefined);
        }
    }
    
    // --------------------------------------------------------
    // ensure that when initialData.items is populated (for example
    // after preload expansion) we copy those items into the underlying
    // formData.  useOrderForm only reads the initial data once, so
    // when the derived `initialData` value changes later we must
    // patch the state manually.  We only overwrite when the form
    // is still empty to avoid blowing away user edits.
    // --------------------------------------------------------
    // 修复：添加条件避免不必要的执行
    $effect(() => {
        if (hasAppliedInitialItems) return;
        const items = initialData?.items;
        if (!Array.isArray(items) || items.length === 0) return;
        if (formData.items.length === 0) {
            // copy the array so that we don't hold a reference to the
            // original object; the objects themselves may carry the
            // isVariantChild/parentId flags which are important for
            // styling.
            formData.items = items.map(i => ({ ...i }));
        }
        // 编辑模式下表单初始就不为空，也必须置位，否则用户删空后会被重新填充
        hasAppliedInitialItems = true;
    });

    $effect(() => {
        if (!initialData || hasAppliedInitialShippingSnapshot) return;
        const hasInitialSnapshot = Boolean(
            initialData.shipping_address || initialData.contact_person || initialData.contact_phone
        );
        if (!hasInitialSnapshot) return;

        if (!formData.shipping_address && initialData.shipping_address) {
            formData.shipping_address = initialData.shipping_address;
        }
        if (!formData.contact_person && initialData.contact_person) {
            formData.contact_person = initialData.contact_person;
        }
        if (!formData.contact_phone && initialData.contact_phone) {
            formData.contact_phone = initialData.contact_phone;
        }
        hasAppliedInitialShippingSnapshot = true;
    });

    $effect(() => {
        if (!enableShippingAddressSelection || type !== 'sales') return;
        if (hasAppliedInitialShippingAddress) return;
        if (!initialShippingAddressId) return;

        const address = shippingAddresses.find((addr) => addr.id === initialShippingAddressId);
        if (!address) return;

        selectedShippingAddressId = address.id;
        selectedShippingOption = {
            value: address.id,
            label: [
                address.contact_name,
                address.company,
                address.city,
                address.status !== 'ACTIVE' ? '未启用' : ''
            ].filter(Boolean).join(' · ') || '地址',
            address,
            disabled: address.status !== 'ACTIVE'
        };
        applyShippingAddress(address);
        hasAppliedInitialShippingAddress = true;
    });

    function handleItemSelect(selected: QuotationOption | undefined) {
        handleQuotationSelect(selected);
    }

    // 检查是否为变体母版
    function isVariantTemplate(quotation: unknown): boolean {
        const q = quotation as { item_is_variant_template?: boolean; is_variant_template?: boolean };
        return q.item_is_variant_template === true || q.is_variant_template === true;
    }

    async function handleAddItem() {
        if (!validateItem()) return;

        // 获取当前要添加的报价信息
const quotation = (selectedQuotation?.quotation || quotationOptions.find(opt => opt.value === currentItem.quotation)?.quotation) as {
            id: number;
            item?: number;
            sku?: string;
            item_sku?: string;
            item_name?: string;
            item_name_en?: string;
            price: string;
            item_total_storage?: number;
            item_is_variant_template?: boolean;
            is_variant_template?: boolean;
            is_variant?: boolean;
            parent_item_id?: number | null;
            parent_item_name?: string;
            parent_item_sku?: string;
        } | undefined;

        if (!quotation) return;

        const isTemplate = isVariantTemplate(quotation);

        // 单个变体子项报价（非母版展开）：插入到同一母版分组的位置，而不是列表底部
        if (!isTemplate && quotation.is_variant && quotation.parent_item_id) {
            if (loadingVariants) return;
            loadingVariants = true;
            try {
                await addVariantChildItem(quotation);
                variantError = '';
                // 重置当前项和选择
                selectedQuotation = undefined;
                resetCurrentItem();
            } catch (err) {
                variantError = getErrorMessage(err, '加载变体信息失败，请重试');
            } finally {
                loadingVariants = false;
            }
            return;
        }

        // 变体母版先加载变体列表，加载成功后才插入主项/展开子项
        let variants: ItemVariant[] = [];
        if (isTemplate && quotation.item) {
            if (loadingVariants) return;
            loadingVariants = true;
            try {
                variants = await itemAPI.getVariants(quotation.item);
                variantError = '';
            } catch (err) {
                variantError = getErrorMessage(err, '加载变体列表失败，请重试');
                return;
            } finally {
                loadingVariants = false;
            }
        }

        // 添加主项
        const parentId = `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const newItem: OrderFormItem = {
            id: parentId,
            item: currentItem.item || null,
            sku: currentItem.sku || '',
            item_name: currentItem.item_name || '',
            item_name_en: (currentItem.item_name_en || quotation.item_name_en) || '',
            // 如果是变体母版，数量设为 0（仅作为分组标识）
            quantity: isTemplate ? 0 : (currentItem.quantity || 1),
            unit_price: currentItem.unit_price || 0,
            quotation: currentItem.quotation || null,
            expected_delivery: currentItem.expected_delivery || null,
            notes: currentItem.notes || '',
            isVariantChild: false,
            item_detail: currentItem.item_detail,
        };

        // 将新项目添加到列表
        const currentItems = [...formData.items, newItem];

        // 如果是变体母版，自动展开变体子项
        if (isTemplate && quotation.item) {
            if (variants.length > 0) {
                // 尝试从 sessionStorage 获取预加载的报价价格信息
                let preloadPrices: Record<string, { price: number; currency: string }> = {};
                try {
                    const preloadData = sessionStorage.getItem('sales_order_preload_items');
                    if (preloadData) {
                        const parsed = JSON.parse(preloadData);
                        preloadPrices = parsed.all_quotation_prices || {};
                    }
                } catch {
                    // 忽略解析错误
                }

                const variantItems: OrderFormItem[] = variants.map((variant, idx) => {
                    const variantDetail = variant.variant_item_detail as {
                        id: number;
                        SKU: string;
                        name: string;
                        name_en?: string;
                        b_Price?: string;
                        total_storage?: number;
                    } | null;

                    const variantSku = variantDetail?.SKU || '';
                    // 优先使用预加载的报价价格，如果没有则使用基础价格
                    const unitPrice = preloadPrices[variantSku]?.price ?? parseFloat(variantDetail?.b_Price || '0') ?? 0;

                    // 构建变体属性数组
                    const attrValues = buildVariantAttributes(variant.attribute_values_detail);

                    return {
                        id: `item_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 9)}`,
                        item: variant.variant_item,
                        sku: variantSku,
                        item_name: variantDetail?.name || '',
                        item_name_en: variantDetail?.name_en || '',
                        quantity: 1,
                        unit_price: unitPrice,
                        quotation: null,
                        expected_delivery: null,
                        notes: '',
                        isVariantChild: true,
                        parentId: parentId,
                        variantAttributes: attrValues,
                        item_detail: {
                            total_storage: variantDetail?.total_storage,
                            is_variant: true,
                            parent_item_id: quotation.item,
                            parent_item_name: quotation.item_name,
                            parent_item_sku: quotation.item_sku || quotation.sku || currentItem.sku,
                        },
                    };
                });

                // 将变体子项添加到主项后面
                formData.items = [...currentItems, ...variantItems];
            } else {
                formData.items = currentItems;
            }
        } else {
            formData.items = currentItems;
        }

        // 重置当前项和选择
        selectedQuotation = undefined;
        resetCurrentItem();
    }

    // 添加单个变体子项报价：标记为变体子项并挂到同一母版分组下，
    // 而不是作为普通行追加到列表底部
    async function addVariantChildItem(quotation: {
        id: number;
        item?: number;
        item_name_en?: string;
        is_variant?: boolean;
        parent_item_id?: number | null;
        parent_item_name?: string;
        parent_item_sku?: string;
        item_total_storage?: number;
    }) {
        const parentItemId = quotation.parent_item_id!;

        // 从母版的变体列表中补充属性徽标信息（与母版展开逻辑一致）
        const variants = await itemAPI.getVariants(parentItemId);
        const variant = variants.find(v => v.variant_item === quotation.item);
        const variantAttributes = buildVariantAttributes(variant?.attribute_values_detail);
        
        const childItem: OrderFormItem = {
            id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            item: currentItem.item || null,
            sku: currentItem.sku || '',
            item_name: currentItem.item_name || '',
            item_name_en: currentItem.item_name_en || '',
            quantity: currentItem.quantity || 1,
            unit_price: currentItem.unit_price || 0,
            quotation: currentItem.quotation || null,
            expected_delivery: currentItem.expected_delivery || null,
            notes: currentItem.notes || '',
            isVariantChild: true,
            variantAttributes,
            item_detail: {
                is_variant: true,
                parent_item_id: parentItemId,
                parent_item_name: quotation.parent_item_name || '',
                parent_item_sku: quotation.parent_item_sku || '',
                total_storage: quotation.item_total_storage,
            },
        };
        
        // 本次会话中已添加过该母版（表单级分组）→ 挂到该分组下
        const parentRow = formData.items.find(i => !i.isVariantChild && i.item === parentItemId);
        if (parentRow?.id) {
            childItem.parentId = parentRow.id;
            let lastIndex = formData.items.indexOf(parentRow);
            formData.items.forEach((it, idx) => {
                if (it.parentId === parentRow.id) lastIndex = idx;
            });
            formData.items = [...formData.items.slice(0, lastIndex + 1), childItem, ...formData.items.slice(lastIndex + 1)];
            return;
        }
        
        // 已存在同一母版的子项 → 插到最后一个后面；否则追加到末尾
        let insertIndex = formData.items.length;
        for (let i = formData.items.length - 1; i >= 0; i--) {
            if (formData.items[i].item_detail?.parent_item_id === parentItemId) {
                insertIndex = i + 1;
                break;
            }
        }
        formData.items = [...formData.items.slice(0, insertIndex), childItem, ...formData.items.slice(insertIndex)];
    }
    
    function handleSubmit(e: Event) {
        e.preventDefault();
        if (validate()) {
            onSubmit(prepareSubmitData(type));
        }
    }
</script>

<form class="max-w-6xl mx-auto space-y-6" onsubmit={handleSubmit}>
    <!-- 订单基本信息 -->
    <div class="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div class="flex items-center gap-3 mb-6 pb-4 border-b border-gray-100">
            <div class="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
            </div>
            <div>
                <h3 class="text-lg font-semibold text-gray-900">{partnerName}</h3>
                <p class="text-sm text-gray-500">基本信息</p>
            </div>
        </div>
        
        <input type="hidden" value={partnerId} />
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="space-y-1.5">
                <label for="priority" class="text-sm font-medium text-gray-700">优先级</label>
                <Svelecte
                    inputId="priority"
                    options={priorityOptions}
                    bind:value={formData.priority}
                    valueField="value"
                    labelField="label"
                    searchable={false}
                    disabled={loading}
                />
            </div>
            
            <div class="space-y-1.5">
                <label for="order_date" class="text-sm font-medium text-gray-700">
                    下单日期 <span class="text-red-500">*</span>
                </label>
                <DateInput
                    id="order_date"
                    value={formData.order_date}
                    disabled={loading}
                    oninput={(value) => formData.order_date = value}
                />
                {#if errors.order_date}
                    <span class="text-xs text-red-500">{errors.order_date}</span>
                {/if}
            </div>
            
            <div class="space-y-1.5">
                <label for="expected_delivery" class="text-sm font-medium text-gray-700">预计交货日期</label>
                <DateInput
                    id="expected_delivery"
                    value={formData.expected_delivery}
                    disabled={loading}
                    oninput={(value) => formData.expected_delivery = value}
                />
                {#if errors.expected_delivery}
                    <span class="text-xs text-red-500">{errors.expected_delivery}</span>
                {/if}
            </div>
        </div>
    </div>
    
    <!-- 收货信息 -->
    <div class="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div class="flex items-center gap-3 mb-6 pb-4 border-b border-gray-100">
            <div class="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
            </div>
            <h3 class="text-lg font-semibold text-gray-900">收货信息</h3>
        </div>
        
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            {#if type === 'sales' && enableShippingAddressSelection}
                <div class="md:col-span-2 space-y-1.5">
                    <label for="shipping_address_selector" class="text-sm font-medium text-gray-700">选择地址</label>
                    {#key selectedShippingOption}
                        <Svelecte
                            inputId="shipping_address_selector"
                            options={shippingAddressOptions}
                            labelField="label"
                            valueField="value"
                            value={selectedShippingOption}
                            valueAsObject={true}
                            placeholder="请选择地址"
                            searchable={true}
                            clearable={false}
                            disabled={loading || loadingShippingAddresses}
                            onChange={handleShippingAddressSelect}
                        />
                    {/key}

                    {#if loadingShippingAddresses}
                        <p class="text-xs text-gray-500">正在加载客户地址...</p>
                    {:else if shippingAddresses.length === 0}
                        <p class="text-xs text-amber-600">该客户暂无可用地址。</p>
                    {:else}
                        <p class="text-xs text-gray-500">选择地址后会自动带入订单收货快照，下方只展示所选地址信息。</p>
                    {/if}
                </div>

                {#if selectedShippingAddress}
                    <div class="md:col-span-2 rounded-lg border border-green-200 bg-green-50/60 px-4 py-3 text-sm">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-gray-700">
                            <div>
                                <span class="text-gray-500">收件人：</span>
                                <span>{selectedShippingAddress.contact_name || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">公司名称：</span>
                                <span>{selectedShippingAddress.company || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">电话：</span>
                                <span>{selectedShippingAddress.phone || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">手机：</span>
                                <span>{selectedShippingAddress.mobile || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">邮箱：</span>
                                <span>{selectedShippingAddress.email || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">税号：</span>
                                <span>{selectedShippingAddress.tax_number || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">国家：</span>
                                <span>{selectedShippingAddress.country || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">州/省：</span>
                                <span>{selectedShippingAddress.province || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">城市：</span>
                                <span>{selectedShippingAddress.city || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">区/县：</span>
                                <span>{selectedShippingAddress.district || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">地址1：</span>
                                <span>{selectedShippingAddress.detail_address || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">地址2：</span>
                                <span>{selectedShippingAddress.detail_address2 || '-'}</span>
                            </div>
                            <div>
                                <span class="text-gray-500">邮编：</span>
                                <span>{selectedShippingAddress.postal_code || '-'}</span>
                            </div>
                            <div class="md:col-span-2">
                                <span class="text-gray-500">备注：</span>
                                <span>{selectedShippingAddress.remark || '-'}</span>
                            </div>
                        </div>
                    </div>
                {:else if formData.contact_person || formData.shipping_address}
                    <!-- 未匹配到地址记录时，显示订单已保存的地址快照（只读） -->
                    <div class="md:col-span-2">
                        <AddressInfo
                            title="当前订单地址快照（未匹配到地址记录，可重新选择地址覆盖)"
                            contactPerson={formData.contact_person}
                            contactPhone={formData.contact_phone}
                            companyName={formData.company_name}
                            shippingAddress={formData.shipping_address}
                        />
                    </div>
                {/if}
            {/if}

            {#if showManualShippingFields}
                <div class="md:col-span-2 space-y-1.5">
                    <label for="shipping_address" class="text-sm font-medium text-gray-700">收货地址</label>
                    <input
                        type="text"
                        id="shipping_address"
                        bind:value={formData.shipping_address}
                        placeholder="请输入收货地址"
                        disabled={loading}
                        class="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed transition-colors"
                    />
                </div>
                
                <div class="space-y-1.5">
                    <label for="contact_person" class="text-sm font-medium text-gray-700">收货联系人</label>
                    <input
                        type="text"
                        id="contact_person"
                        bind:value={formData.contact_person}
                        placeholder="请输入联系人"
                        disabled={loading}
                        class="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed transition-colors"
                    />
                </div>
                
                <div class="space-y-1.5">
                    <label for="contact_phone" class="text-sm font-medium text-gray-700">收货电话</label>
                    <input
                        type="tel"
                        id="contact_phone"
                        bind:value={formData.contact_phone}
                        placeholder="请输入联系电话"
                        disabled={loading}
                        class="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed transition-colors"
                    />
                </div>
            {:else}
                <input type="hidden" value={formData.shipping_address} />
                <input type="hidden" value={formData.contact_person} />
                <input type="hidden" value={formData.contact_phone} />
            {/if}
        </div>
    </div>
    
    <!-- 变体加载错误 -->
    {#if variantError}
        <div class="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 flex items-center justify-between gap-3 text-sm">
            <span>{variantError}</span>
            <button
                type="button"
                class="px-3 py-1 bg-white border border-red-300 rounded hover:bg-red-100 shrink-0 disabled:opacity-50"
                disabled={loading || loadingVariants}
                onclick={() => void handleAddItem()}
            >
                {loadingVariants ? '重试中...' : '重试'}
            </button>
        </div>
    {/if}

    <!-- 订单明细 -->
    <OrderFormItemsSection
        items={formData.items}
        {quotationOptions}
        {loadingQuotations}
        showCurrentStock={type === 'sales'}
        {loading}
        {orderCurrency}
        {subtotal}
        {itemErrors}
        {errors}
        bind:selectedQuotation
        currentItemQuantity={currentItem.quantity ?? 1}
        currentItemUnitPrice={currentItem.unit_price ?? 0}
        onItemSelect={handleItemSelect}
        onAddItem={handleAddItem}
        onCurrentItemQuantityChange={(v) => { currentItem.quantity = v ?? 1; }}
        onCurrentItemUnitPriceChange={(v) => { currentItem.unit_price = v ?? 0; }}
        onUpdateItem={(index, field, value) => updateItemField(index, field as 'quantity' | 'unit_price', value as number)}
        onRemoveItem={(index, item) => {
            const hasVariantChildren = Boolean(
                item.id && formData.items.some((i) => i.parentId === item.id)
            );
            if (!item.isVariantChild && item.id && hasVariantChildren) {
                formData.items = formData.items.filter(i => i.id !== item.id && i.parentId !== item.id);
            } else {
                removeItem(index);
            }
        }}
    />
    
    <!-- 费用信息 -->
    <div class="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div class="flex items-center gap-3 mb-6 pb-4 border-b border-gray-100">
            <div class="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
            </div>
            <h3 class="text-lg font-semibold text-gray-900">费用信息</h3>
        </div>
        
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div class="space-y-1.5">
                <label for="tax_rate" class="text-sm font-medium text-gray-700">税率 (%)</label>
                <NumberStepper
                    class="stepper-fluid"
                    bind:value={formData.tax_rate}
                    min={0}
                    max={100}
                    step={0.01}
                    size="md"
                    disabled={loading}
                />
            </div>
            
            <div class="space-y-1.5">
                <label for="shipping_cost" class="text-sm font-medium text-gray-700">运费</label>
                <NumberStepper
                    class="stepper-fluid"
                    bind:value={formData.shipping_cost}
                    min={0}
                    step={0.01}
                    size="md"
                    disabled={loading}
                />
            </div>

            {#if type === 'sales'}
                <div class="space-y-1.5">
                    <label for="payment_fee" class="text-sm font-medium text-gray-700">付款费用</label>
                    <NumberStepper
                        class="stepper-fluid"
                        bind:value={formData.payment_fee}
                        min={0}
                        step={0.01}
                        size="md"
                        disabled={loading}
                    />
                </div>
            {/if}
            
            <div class="space-y-1.5">
                <label for="discount" class="text-sm font-medium text-gray-700">折扣</label>
                <NumberStepper
                    class="stepper-fluid"
                    bind:value={formData.discount}
                    min={0}
                    step={0.01}
                    size="md"
                    disabled={loading}
                />
            </div>

            <div class="space-y-1.5">
                <label for="adjustment" class="text-sm font-medium text-gray-700">其他调整</label>
                <NumberStepper
                    class="stepper-fluid"
                    bind:value={formData.adjustment}
                    min={-999999}
                    step={1}
                    size="md"
                    disabled={loading}
                />
            </div>

            <div class="bg-gray-50 rounded-lg p-4 space-y-2 lg:col-span-1">
                <div class="flex justify-between text-sm">
                    <span class="text-gray-600">商品小计:</span>
                    <span class="font-medium text-gray-900">{getCurrencySymbol(orderCurrency)}{subtotal.toFixed(2)}</span>
                </div>
                <div class="flex justify-between text-sm">
                    <span class="text-gray-600">税额:</span>
                    <span class="font-medium text-gray-900">{getCurrencySymbol(orderCurrency)}{taxAmount.toFixed(2)}</span>
                </div>
                <div class="flex justify-between text-sm">
                    <span class="text-gray-600">运费:</span>
                    <span class="font-medium text-gray-900">{getCurrencySymbol(orderCurrency)}{Number(formData.shipping_cost).toFixed(2)}</span>
                </div>
                {#if type === 'sales'}
                    <div class="flex justify-between text-sm">
                        <span class="text-gray-600">付款费用:</span>
                        <span class="font-medium text-gray-900">{getCurrencySymbol(orderCurrency)}{Number(formData.payment_fee).toFixed(2)}</span>
                    </div>
                {/if}
                <div class="flex justify-between text-sm">
                    <span class="text-gray-600">折扣:</span>
                    <span class="font-medium text-gray-900">-{getCurrencySymbol(orderCurrency)}{Number(formData.discount).toFixed(2)}</span>
                </div>
                <div class="flex justify-between text-sm">
                    <span class="text-gray-600">其他调整:</span>
                    <span class="font-medium text-gray-900">{getCurrencySymbol(orderCurrency)}{Number(formData.adjustment).toFixed(2)}</span>
                </div>
                <div class="flex justify-between text-base font-semibold pt-2 border-t border-gray-200">
                    <span class="text-gray-900">订单总计:</span>
                    <span class="text-blue-600">{getCurrencySymbol(orderCurrency)}{totalAmount.toFixed(2)}</span>
                </div>
            </div>
        </div>
    </div>
    
    <!-- 备注 -->
    <div class="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div class="flex items-center gap-3 mb-6 pb-4 border-b border-gray-100">
            <div class="w-10 h-10 rounded-lg bg-pink-50 flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-pink-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
            </div>
            <h3 class="text-lg font-semibold text-gray-900">备注</h3>
        </div>
        
        <div class="space-y-4">
            <div class="space-y-1.5">
                <label for="notes" class="text-sm font-medium text-gray-700">订单备注</label>
                <textarea
                    id="notes"
                    bind:value={formData.notes}
                    placeholder="输入订单备注（{type === 'purchase' ? '供应商可见' : '客户可见'}）"
                    rows="2"
                    disabled={loading}
                    class="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed transition-colors resize-y"
                ></textarea>
            </div>
            
            <div class="space-y-1.5">
                <label for="internal_notes" class="text-sm font-medium text-gray-700">内部备注</label>
                <textarea
                    id="internal_notes"
                    bind:value={formData.internal_notes}
                    placeholder="输入内部备注（{type === 'purchase' ? '供应商不可见' : '客户不可见'}）"
                    rows="2"
                    disabled={loading}
                    class="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed transition-colors resize-y"
                ></textarea>
            </div>
        </div>
    </div>
    
    <!-- 操作按钮 -->
    <div class="flex justify-end gap-3 pt-4">
        <button
            type="button"
            class="px-6 py-2.5 bg-white border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            onclick={onCancel}
            disabled={loading}
        >
            取消
        </button>
        <button
            type="submit"
            class="px-6 py-2.5 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
            disabled={loading}
        >
            {loading ? '保存中...' : submitLabel}
        </button>
    </div>
</form>
