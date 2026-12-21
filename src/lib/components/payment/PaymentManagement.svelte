<script lang="ts">
    import { onMount } from 'svelte';
    import { page as appPage } from '$app/state';
    import Svelecte from 'svelecte';
    import { Alert } from '$lib/components/feedback';
    import { PageContainer, PageHeader } from '$lib/components/layout';
    import { ConfirmModal } from '$lib/components/modal';
    import { DataTable, DateInput, FilterPanel, FormField, FormInput, Pagination } from '$lib/components/ui';
    import {
        customerAPI,
        purchasePaymentAPI,
        salesPaymentAPI,
        supplierAPI
    } from '$lib/api';
    import type { PurchasePayment, SalesPayment } from '$lib';
    import {
        buildPaymentRecordQuery,
        type PaymentManagementMode
    } from '$lib/payment/management';
    import { safeParseFloat } from '$lib/utils';
    import PaymentRecordFormModal from './PaymentRecordFormModal.svelte';
    import PaymentRecordDetailModal from './PaymentRecordDetailModal.svelte';

    type Payment = SalesPayment | PurchasePayment;
    type PartnerOption = {
        id: number;
        name: string;
        code?: string;
    };

    interface Props {
        mode: PaymentManagementMode;
    }

    let { mode }: Props = $props();

    const pageSize = 20;
    const copy = $derived(
        mode === 'receivable'
            ? {
                  title: '收款管理',
                  subtitle: '按收款单管理客户回款，一张收款单可分摊到多张销售订单',
                  noun: '收款',
                  partnerLabel: '客户',
                  partnerTitle: '客户',
                  allPartners: '全部客户',
                  orderLabel: '销售订单',
                  orderHref: (id: number) => `/customer/sales-order/${id}`
              }
            : {
                  title: '付款管理',
                  subtitle: '按付款单管理供应商付款，一张付款单可分摊到多张采购订单',
                  noun: '付款',
                  partnerLabel: '供应商',
                  partnerTitle: '供应商',
                  allPartners: '全部供应商',
                  orderLabel: '采购订单',
                  orderHref: (id: number) => `/supplier/purchase-order/${id}`
              }
    );

    let records = $state<Payment[]>([]);
    let partners = $state<PartnerOption[]>([]);
    let loading = $state(true);
    let error = $state('');
    let success = $state('');
    let page = $state(1);
    let totalCount = $state(0);
    let totalPages = $state(1);

    let partnerFilter = $state<string[]>([]);
    let searchFilter = $state('');
    let paymentMethodFilter = $state('');
    let dateFromFilter = $state('');
    let dateToFilter = $state('');
    let onlyUnallocatedFilter = $state(false);

    let formOpen = $state(false);
    let editingRecord = $state<Payment | null>(null);
    let detailRecord = $state<Payment | null>(null);
    let deleteTarget = $state<Payment | null>(null);
    let deleting = $state(false);

    const partnerOptions = $derived(
        partners.map((partner) => ({
            value: String(partner.id),
            label: partner.code ? `${partner.code} · ${partner.name}` : partner.name
        }))
    );

    const columns = $derived([
        { key: 'received_date', title: '日期', width: '110px' },
        { key: 'partner_name', title: copy.partnerTitle, width: '160px' },
        { key: 'orders', title: copy.orderLabel, width: '240px' },
        { key: 'amount', title: `${copy.noun}金额`, width: '130px', align: 'right' as const },
        { key: 'allocated_amount', title: '已分摊', width: '120px', align: 'right' as const },
        { key: 'unallocated_amount', title: '未分配', width: '120px', align: 'right' as const },
        { key: 'payment_method', title: `${copy.noun}方式`, width: '110px' },
        { key: 'reference_number', title: '凭证号', width: '140px' },
        { key: 'attachment_name', title: '附件', width: '90px' },
        { key: 'actions', title: '操作', width: '210px', noClick: true, align: 'right' as const }
    ]);

    function getPartnerName(record: Payment): string {
        return 'customer_name' in record ? record.customer_name : record.supplier_name;
    }

    function getOrderId(allocation: Payment['allocations'][number]): number {
        return 'sales_order' in allocation ? allocation.sales_order : allocation.purchase_order;
    }

    function formatAmount(value: string | number): string {
        return safeParseFloat(value).toFixed(2);
    }

    async function loadPartners() {
        try {
            const rows =
                mode === 'receivable'
                    ? await customerAPI.listBrief()
                    : await supplierAPI.listBrief();
            partners = rows.map((partner) => ({
                id: partner.id,
                name: partner.name,
                code: partner.code
            }));
        } catch (loadError) {
            error =
                loadError instanceof Error
                    ? loadError.message
                    : `${copy.partnerLabel}列表加载失败`;
        }
    }

    let recordsLoadSeq = 0;

    async function loadRecords() {
        const seq = ++recordsLoadSeq;
        loading = true;
        error = '';
        const pageSnapshot = page;
        const filtersSnapshot = {
            partnerIds: [...partnerFilter],
            search: searchFilter.trim(),
            paymentMethod: paymentMethodFilter.trim(),
            dateFrom: dateFromFilter,
            dateTo: dateToFilter,
            onlyUnallocated: onlyUnallocatedFilter
        };
        try {
            const query = buildPaymentRecordQuery(
                mode,
                filtersSnapshot,
                { page: pageSnapshot, pageSize }
            );
            const result =
                mode === 'receivable'
                    ? await salesPaymentAPI.listForManagement(query)
                    : await purchasePaymentAPI.listForManagement(query);
            if (seq !== recordsLoadSeq) return;
            records = result.results;
            totalCount = result.count;
            totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
            if (pageSnapshot > totalPages) {
                page = totalPages;
                await loadRecords();
            }
        } catch (loadError) {
            if (seq !== recordsLoadSeq) return;
            records = [];
            totalCount = 0;
            totalPages = 1;
            page = 1;
            error =
                loadError instanceof Error
                    ? loadError.message
                    : `${copy.noun}记录加载失败`;
        } finally {
            if (seq === recordsLoadSeq) loading = false;
        }
    }

    function applyFilters() {
        page = 1;
        void loadRecords();
    }

    function resetFilters() {
        partnerFilter = [];
        searchFilter = '';
        paymentMethodFilter = '';
        dateFromFilter = '';
        dateToFilter = '';
        onlyUnallocatedFilter = false;
        page = 1;
        void loadRecords();
    }

    function openCreate() {
        editingRecord = null;
        success = '';
        formOpen = true;
    }

    function openEdit(record: Payment) {
        editingRecord = record;
        success = '';
        formOpen = true;
    }

    async function openDetailById(paymentId: number) {
        try {
            const record =
                mode === 'receivable'
                    ? await salesPaymentAPI.get(paymentId)
                    : await purchasePaymentAPI.get(paymentId);
            detailRecord = record;
        } catch (loadError) {
            error =
                loadError instanceof Error
                    ? loadError.message
                    : `${copy.noun}单加载失败`;
        }
    }

    async function handleSaved() {
        success = `${copy.noun}单已保存。`;
        await Promise.all([loadRecords(), loadPartners()]);
    }

    async function confirmDelete() {
        if (!deleteTarget) return;
        deleting = true;
        error = '';
        success = '';
        try {
            if (mode === 'receivable') {
                await salesPaymentAPI.delete(deleteTarget.id);
            } else {
                await purchasePaymentAPI.delete(deleteTarget.id);
            }
            success = `${copy.noun}单已删除，相关订单状态已重算。`;
            deleteTarget = null;
            await loadRecords();
        } catch (deleteError) {
            error =
                deleteError instanceof Error
                    ? deleteError.message
                    : `删除${copy.noun}单失败`;
        } finally {
            deleting = false;
        }
    }

    onMount(() => {
        void loadPartners();
        void loadRecords();
        const paymentParam = appPage.url.searchParams.get('payment');
        if (paymentParam) {
            const paymentId = Number(paymentParam);
            if (Number.isFinite(paymentId) && paymentId > 0) {
                void openDetailById(paymentId);
            }
        }
    });
</script>

<PageContainer maxWidth="2xl" padding="md" py="md">
    <PageHeader title={copy.title} subtitle={copy.subtitle}>
        {#snippet actions()}
            <button
                type="button"
                class="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white shadow-md transition-all hover:bg-blue-700 hover:shadow-lg"
                onclick={openCreate}
            >
                <span class="text-lg leading-none">+</span>
                新增{copy.noun}单
            </button>
        {/snippet}
    </PageHeader>

    {#if error}
        <Alert {error} onDismiss={() => (error = '')} />
    {/if}
    {#if success}
        <div class="mb-4 flex items-start justify-between gap-4 rounded-md border border-green-200 bg-green-50 p-4 text-green-700">
            <span>{success}</span>
            <button
                type="button"
                class="text-lg leading-none opacity-60 transition-opacity hover:opacity-100"
                onclick={() => (success = '')}
                aria-label="关闭"
            >
                ✕
            </button>
        </div>
    {/if}

    <FilterPanel onApply={applyFilters} onReset={resetFilters}>
        <FormField label={copy.partnerLabel} for="payment-partner-filter">
            <div class="min-w-[190px]">
                <Svelecte
                    inputId="payment-partner-filter"
                    name="payment-partner-filter"
                    options={partnerOptions}
                    bind:value={partnerFilter}
                    multiple={true}
                    emitValues={true}
                    valueField="value"
                    labelField="label"
                    placeholder={copy.allPartners}
                    searchable={true}
                    clearable={true}
                    closeAfterSelect={false}
                    class="svelecte-control"
                    onChange={applyFilters}
                />
            </div>
        </FormField>
        <FormInput
            label="搜索"
            name="payment-search"
            value={searchFilter}
            placeholder="订单号、客户/供应商、凭证号"
            oninput={(value) => (searchFilter = value)}
        />
        <FormInput
            label={`${copy.noun}方式`}
            name="payment-method-filter"
            value={paymentMethodFilter}
            placeholder="银行 / 现金 / PayPal"
            oninput={(value) => (paymentMethodFilter = value)}
        />
        <DateInput
            label="开始日期"
            name="payment-date-from"
            value={dateFromFilter}
            onchange={(value) => (dateFromFilter = value)}
        />
        <DateInput
            label="结束日期"
            name="payment-date-to"
            value={dateToFilter}
            onchange={(value) => (dateToFilter = value)}
        />
        <label class="flex items-center gap-2 self-end pb-2 text-sm text-gray-700">
            <input
                type="checkbox"
                class="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                checked={onlyUnallocatedFilter}
                onchange={(event) =>
                    (onlyUnallocatedFilter = (event.currentTarget as HTMLInputElement).checked)}
            />
            仅未分配
        </label>
    </FilterPanel>

    <DataTable
        data={records}
        {columns}
        {loading}
        clickable={true}
        onRowClick={(item) => (detailRecord = item)}
        emptyText={`暂无${copy.noun}记录`}
        bordered={true}
    >
        {#snippet cellRender({ item, column, value })}
            {#if column.key === 'partner_name'}
                <span class="font-medium text-gray-900">{getPartnerName(item)}</span>
            {:else if column.key === 'orders'}
                {#if item.allocations.length > 0}
                    <div class="space-y-1">
                        {#each item.allocations as allocation}
                            <a
                                href={copy.orderHref(getOrderId(allocation))}
                                class="flex items-center justify-between gap-2 font-mono text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline"
                            >
                                <span>{allocation.order_number}</span>
                                <span class="font-sans text-gray-600">
                                    {allocation.currency} {formatAmount(allocation.amount)}
                                </span>
                            </a>
                        {/each}
                    </div>
                {:else}
                    <span class="text-xs text-gray-400">未分配</span>
                {/if}
            {:else if column.key === 'amount'}
                <span
                    class:font-semibold={true}
                    class:text-red-600={safeParseFloat(item.amount) < 0}
                    class:text-gray-900={safeParseFloat(item.amount) >= 0}
                >
                    {item.currency} {formatAmount(item.amount)}
                </span>
            {:else if column.key === 'allocated_amount'}
                <span class="text-gray-700">{formatAmount(item.allocated_amount)}</span>
            {:else if column.key === 'unallocated_amount'}
                <span
                    class:font-medium={true}
                    class:text-amber-600={safeParseFloat(item.unallocated_amount) !== 0}
                    class:text-gray-400={safeParseFloat(item.unallocated_amount) === 0}
                >
                    {formatAmount(item.unallocated_amount)}
                </span>
            {:else if column.key === 'reference_number'}
                <span class="font-mono text-xs text-gray-600">{value || '-'}</span>
            {:else if column.key === 'attachment_name'}
                {#if item.attachment_url}
                    <a
                        href={item.attachment_url}
                        target="_blank"
                        rel="noreferrer"
                        class="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline"
                    >
                        📎 查看
                    </a>
                {:else}
                    <span class="text-gray-400">-</span>
                {/if}
            {:else if column.key === 'actions'}
                <div class="flex justify-end gap-2">
                    <button
                        type="button"
                        class="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                        onclick={() => (detailRecord = item)}
                    >
                        详情
                    </button>
                    <button
                        type="button"
                        class="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                        onclick={() => openEdit(item)}
                    >
                        编辑
                    </button>
                    <button
                        type="button"
                        class="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                        onclick={() => (deleteTarget = item)}
                    >
                        删除
                    </button>
                </div>
            {:else}
                {value || '-'}
            {/if}
        {/snippet}
    </DataTable>

    <Pagination
        {page}
        {pageSize}
        {totalCount}
        {totalPages}
        disabled={loading}
        onPageChange={(nextPage) => {
            page = nextPage;
            void loadRecords();
        }}
    />
</PageContainer>

<PaymentRecordFormModal
    open={formOpen}
    {mode}
    record={editingRecord}
    {partners}
    initialPartnerId={partnerFilter.length === 1 ? partnerFilter[0] : ''}
    onClose={() => {
        formOpen = false;
        editingRecord = null;
    }}
    onSaved={handleSaved}
/>

<PaymentRecordDetailModal
    open={Boolean(detailRecord)}
    {mode}
    record={detailRecord}
    onClose={() => (detailRecord = null)}
    onEdit={(record) => {
        detailRecord = null;
        openEdit(record);
    }}
/>

<ConfirmModal
    isOpen={Boolean(deleteTarget)}
    title={`删除${copy.noun}单`}
    message={`确定删除这张${copy.noun}单吗？其分摊记录会一并删除，相关订单状态将自动重算。`}
    itemName={
        deleteTarget
            ? `${getPartnerName(deleteTarget)} · ${deleteTarget.currency} ${formatAmount(deleteTarget.amount)} · ${deleteTarget.allocations.length} 条分摊`
            : ''
    }
    loading={deleting}
    onConfirm={() => void confirmDelete()}
    onCancel={() => {
        if (!deleting) deleteTarget = null;
    }}
/>
