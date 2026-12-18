<!-- 采购订单列表页 -->
<!--
被依赖：无
-->
<script lang="ts">
	import { logger } from '$lib/logger';
    import { onMount } from 'svelte';
    import { goto } from '$app/navigation';
    import { page as pageStore } from '$app/state';
    import { purchaseOrderAPI, supplierAPI } from '$lib/api';
    import { getCurrencySymbol } from '$lib/utils/formatters';
    import { safeParseFloat } from '$lib/utils';
    import { getPurchaseStatusClass as getStatusClass, getPurchaseStatusLabel as getStatusLabel, getPriorityLabel, getPurchasePaymentStatusLabel, getPurchasePaymentStatusClass } from '$lib/utils/orderBadges';
    import type { PurchaseOrderBrief, SupplierBrief } from '$lib';
    import { useOrderList, ORDER_STATUS_OPTIONS, PRIORITY_OPTIONS } from '$lib/composables/useOrderList.svelte';
    import { DataTable, DateInput, Pagination, FilterPanel, FormSelect, FormInput } from '$lib/components/ui';
	import { Alert } from '$lib/components';
    import { PageContainer, PageHeader } from '$lib/components/layout';
    import Plus from 'lucide-svelte/icons/plus';

    // 供应商列表
    let suppliers = $state<SupplierBrief[]>([]);
    let showDeliveredPaid = $state(false);

    // 使用 useOrderList composable
    const orderList = useOrderList<PurchaseOrderBrief>({
        api: purchaseOrderAPI,
        initialFilters: {
            supplier_id: '',
            status: '',
            priority: '',
            order_number: '',
            date_from: '',
            date_to: '',
            exclude_delivered_paid: '1',
        },
        filterMapping: {
            supplier_id: 'supplier_id',
        },
    });

    function handleShowDeliveredPaidToggle(value: boolean) {
        showDeliveredPaid = value;
        const nextFilters = { ...orderList.filters };

        if (showDeliveredPaid) {
            delete nextFilters.exclude_delivered_paid;
        } else {
            nextFilters.exclude_delivered_paid = '1';
        }

        orderList.filters = nextFilters;
        orderList.applyFilters();
    }

    function resetAllFilters() {
        orderList.resetFilters();
        showDeliveredPaid = false;
    }
    
    // 供应商选项
    const supplierOptions = $derived([
        { value: '', label: '全部供应商' },
        ...suppliers.map(s => ({ value: s.id.toString(), label: s.name }))
    ]);
    
    // 表格列定义
    const columns = [
        { key: 'order_number', title: '订单编号' },
        { key: 'supplier_name', title: '供应商' },
        { key: 'status', title: '状态' },
        { key: 'payment_status', title: '付款' },
        { key: 'priority', title: '优先级' },
        { key: 'order_date', title: '下单日期' },
        { key: 'expected_delivery', title: '预计交货' },
        { key: 'total_amount', title: '金额', align: 'right' as const },
        { key: 'item_count', title: '明细数', align: 'right' as const },
    ];

    // 状态/优先级徽章函数已从 $lib/utils/orderBadges 导入

    // 加载供应商列表
    async function loadSuppliers() {
        try {
            suppliers = await supplierAPI.listBrief();
        } catch (err) {
            logger.error('加载供应商失败:', err);
        }
    }

    // 查看详情
    function viewDetail(id: number) {
        goto(`/supplier/purchase-order/${id}`);
    }

    // 获取货币符号
    
    // 格式化金额
    function formatAmount(amount: string, currency: string = 'CNY'): string {
        return `${getCurrencySymbol(currency)}${safeParseFloat(amount).toFixed(2)}`;
    }

    onMount(() => {
        loadSuppliers();
        // 仅在初始化时应用一次 URL 供应商筛选，之后由用户自由修改，
        // 否则被 URL 锁死，无法切换供应商或重置。
        const supplierId = pageStore.url.searchParams.get('supplier_id');
        if (supplierId) {
            orderList.filters.supplier_id = supplierId;
            orderList.page = 1;
        }
        orderList.loadData();
    });
</script>

<svelte:head>
    <title>采购订单管理</title>
</svelte:head>

<PageContainer maxWidth="full">
    <PageHeader title="采购订单管理">
        {#snippet actions()}
            <button
                type="button"
                class="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white font-medium rounded-lg shadow-md hover:bg-blue-700 hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
                onclick={() => goto('/supplier')}
            >
                <Plus class="h-5 w-5" />
                从供应商创建
            </button>
        {/snippet}
    </PageHeader>

    {#if orderList.error}
        <Alert error={orderList.error} onDismiss={() => orderList.setError(null)} />
    {/if}

    <!-- 筛选区域 -->
    <FilterPanel onReset={resetAllFilters}>
        <FormSelect
            label="供应商"
            name="supplier"
            options={supplierOptions}
            value={orderList.filters.supplier_id || ''}
            onchange={(v) => { orderList.filters.supplier_id = v; orderList.applyFilters(); }}
        />
        
        <FormSelect
            label="状态"
            name="status"
            options={ORDER_STATUS_OPTIONS.purchase}
            value={orderList.filters.status || ''}
            onchange={(v) => { orderList.filters.status = v; orderList.applyFilters(); }}
        />
        
        <FormSelect
            label="优先级"
            name="priority"
            options={PRIORITY_OPTIONS}
            value={orderList.filters.priority || ''}
            onchange={(v) => { orderList.filters.priority = v; orderList.applyFilters(); }}
        />
        
        <FormInput
            label="订单号"
            name="order_number"
            value={orderList.filters.order_number || ''}
            placeholder="搜索订单号"
            onchange={(v) => { orderList.filters.order_number = v; orderList.applyFilters(); }}
        />
        
        <div class="flex items-center gap-3 text-base text-gray-700">
            <label class="inline-flex items-center gap-3 cursor-pointer px-2 py-2 rounded-lg hover:bg-gray-50 transition-colors">
                <input
                    type="checkbox"
                    checked={showDeliveredPaid}
                    onchange={(event) => handleShowDeliveredPaidToggle((event.target as HTMLInputElement).checked)}
                    class="h-5 w-5 text-blue-600 border-gray-300 rounded"
                />
                <span>已收货付款</span>
            </label>
        </div>

        <DateInput
            label="下单日期从"
            name="date_from"
            value={orderList.filters.date_from || ''}
            onchange={(v) => { orderList.filters.date_from = v; orderList.applyFilters(); }}
        />
        
        <DateInput
            label="到"
            name="date_to"
            value={orderList.filters.date_to || ''}
            onchange={(v) => { orderList.filters.date_to = v; orderList.applyFilters(); }}
        />
    </FilterPanel>

    <!-- 数据表格 -->
    {#if !orderList.loading && orderList.items.length === 0}
        <div class="text-center py-16 bg-white rounded-lg shadow">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-16 w-16 mx-auto mb-4 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            {#if showDeliveredPaid}
                <p class="text-gray-500 mb-4">暂无采购订单</p>
                <button
                    type="button"
                    class="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    onclick={() => goto('/supplier')}
                >
                    前往供应商页面创建
                </button>
                <p class="text-sm text-gray-400 mt-3">采购订单需从具体供应商页面创建</p>
            {:else}
                <p class="text-gray-500 mb-2">暂无进行中的采购订单</p>
                <p class="text-sm text-gray-400 mb-4">已收货且已付款的订单已隐藏</p>
                <div class="flex flex-wrap items-center justify-center gap-3">
                    <button
                        type="button"
                        class="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                        onclick={() => handleShowDeliveredPaidToggle(true)}
                    >
                        显示已收货付款订单
                    </button>
                    <button
                        type="button"
                        class="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                        onclick={() => goto('/supplier')}
                    >
                        前往供应商页面创建
                    </button>
                </div>
                <p class="text-sm text-gray-400 mt-3">采购订单需从具体供应商页面创建</p>
            {/if}
        </div>
    {:else}
        <DataTable
            data={orderList.items}
            {columns}
            loading={orderList.loading}
            clickable={true}
            onRowClick={(item: PurchaseOrderBrief) => viewDetail(item.id)}
            emptyText="暂无采购订单"
        >
            {#snippet cellRender({ item, column, value }: { item: PurchaseOrderBrief; column: { key: string }; value: unknown })}
                {#if column.key === 'order_number'}
                    <a href="/supplier/purchase-order/{item.id}" class="font-mono font-medium text-gray-900 hover:text-blue-600 hover:underline">{value}</a>
                {:else if column.key === 'status'}
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium {getStatusClass(value as string)}">
                        {getStatusLabel(value as string)}
                    </span>
                {:else if column.key === 'payment_status'}
                    <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium {getPurchasePaymentStatusClass(value as string)}">
                        {getPurchasePaymentStatusLabel(value as string)}
                    </span>
                {:else if column.key === 'priority'}
                    <span class="text-gray-700">{getPriorityLabel(value as string)}</span>
                {:else if column.key === 'expected_delivery'}
                    <span class="text-gray-500">{value || '-'}</span>
                {:else if column.key === 'total_amount'}
                    <span class="font-medium text-gray-900">{formatAmount(value as string, (item as PurchaseOrderBrief).currency)}</span>
                {:else}
                    <span class="text-gray-700">{value}</span>
                {/if}
            {/snippet}
        </DataTable>

        <!-- 分页 -->
        <Pagination
            page={orderList.page}
            totalCount={orderList.totalCount}
            totalPages={orderList.totalPages}
            onPageChange={orderList.goToPage}
        />
    {/if}
</PageContainer>
