<!-- 销售订单付款面板 -->
<!--
被依赖：
- `lib/components/order/OrderForm.svelte`
- `lib/components/order/index.ts`
-->
<script lang="ts">
    import { salesPaymentAPI, salesPaymentAllocationAPI } from '$lib/api';
    import type { SalesOrder, SalesPayment, SalesPaymentAllocation } from '$lib';
    import { FormField, FormSelect, NumberStepper } from '$lib/components/ui';
    import { ConfirmModal } from '$lib/components/modal';
    import PaymentRecordFormModal from '$lib/components/payment/PaymentRecordFormModal.svelte';
    import { safeParseFloat } from '$lib/utils';
    import { getSalesPaymentStatusLabel, getSalesPaymentStatusClass } from '$lib/utils/orderBadges';

    interface Props {
        order: SalesOrder;
        onOrderReload: () => Promise<void>;
    }

    let { order, onOrderReload }: Props = $props();

    let paymentModalOpen = $state(false);
    let paymentError = $state<string | null>(null);
    let paymentSuccess = $state<string | null>(null);
    let deletingPaymentId = $state<number | null>(null);
    let paymentToDelete = $state<SalesPaymentAllocation | null>(null);

    let availablePayments = $state<SalesPayment[]>([]);
    let paymentSearch = $state('');
    let selectedPaymentId = $state('');
    let allocateAmount = $state<number | null>(null);
    let allocating = $state(false);

    let paymentOptions = $derived(
        availablePayments.map((payment) => ({
            value: String(payment.id),
            label: `${payment.received_date} · ${payment.currency} ${safeParseFloat(payment.amount).toFixed(2)} · 未分配 ${safeParseFloat(payment.unallocated_amount).toFixed(2)}`
        }))
    );

    async function loadAvailablePayments() {
        try {
            const response = await salesPaymentAPI.listForManagement({
                customer_id: order.customer,
                has_unallocated: 1,
                search: paymentSearch.trim() || undefined,
                page_size: 100,
            });
            // 已分摊到本订单的收款单不再作为“可分摊”选项，避免重复分摊被后端拒绝。
            availablePayments = response.results.filter(
                (payment) =>
                    !payment.allocations?.some(
                        (allocation) => allocation.sales_order === order.id
                    )
            );
        } catch (error) {
            console.error(error);
            availablePayments = [];
        }
    }

    async function allocateExisting() {
        if (allocating) return;
        const paymentId = Number(selectedPaymentId);
        const amount = allocateAmount;
        if (!paymentId) {
            paymentError = '请选择一张未分配的收款单。';
            return;
        }
        if (amount === null || !Number.isFinite(amount) || amount === 0) {
            paymentError = '请输入非零的分摊金额。';
            return;
        }

        allocating = true;
        paymentError = null;
        paymentSuccess = null;
        try {
            await salesPaymentAllocationAPI.create({
                payment: paymentId,
                sales_order: order.id,
                amount,
            });
            paymentSuccess = '已从未分配收款单中分摊到本订单。';
            selectedPaymentId = '';
            allocateAmount = null;
            await Promise.all([onOrderReload(), loadAvailablePayments()]);
        } catch (error) {
            paymentError = error instanceof Error ? error.message : '分摊失败。';
        } finally {
            allocating = false;
        }
    }

    $effect(() => {
        const customerId = order.customer;
        if (customerId) void loadAvailablePayments();
    });

    function requestDeletePaymentRecord(record: SalesPaymentAllocation) {
        if (deletingPaymentId) return;
        paymentToDelete = record;
    }

    async function deletePaymentRecord() {
        if (!paymentToDelete || deletingPaymentId) return;

        deletingPaymentId = paymentToDelete.id;
        paymentError = null;
        paymentSuccess = null;
        try {
            await salesPaymentAllocationAPI.delete(paymentToDelete.id);
            paymentSuccess = '已从本订单移除该收款分摊，收款单本身保留。';
            paymentToDelete = null;
            await Promise.all([onOrderReload(), loadAvailablePayments()]);
        } catch (e: unknown) {
            paymentError = e instanceof Error ? e.message : '删除收款记录失败。';
        } finally {
            deletingPaymentId = null;
        }
    }
</script>

<div class="bg-white rounded-lg p-6 shadow mb-6">
    <div class="flex flex-col gap-2 mb-4 md:flex-row md:items-center md:justify-between">
        <div>
            <h3 class="text-lg font-semibold text-gray-900">收款信息</h3>
            <p class="text-sm text-gray-500">记录每笔收款、退款或备注，并上传文档或图片作为佐证。</p>
        </div>
        <span class="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium {getSalesPaymentStatusClass(order.payment_status)}">
            {getSalesPaymentStatusLabel(order.payment_status)}
        </span>
    </div>

    {#if paymentError}
        <div class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">⚠️ {paymentError}</div>
    {/if}
    {#if paymentSuccess}
        <div class="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">✅ {paymentSuccess}</div>
    {/if}

    <div class="grid grid-cols-1 gap-4 mb-4 md:grid-cols-4">
        <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div class="text-xs text-gray-500 mb-1">收款状态</div>
            <div class="text-base font-semibold text-gray-900">{getSalesPaymentStatusLabel(order.payment_status)}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div class="text-xs text-gray-500 mb-1">已收金额</div>
            <div class="text-base font-semibold text-gray-900">{order.currency || 'CNY'} {safeParseFloat(order.received_amount || '0').toFixed(2)}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div class="text-xs text-gray-500 mb-1">未收金额</div>
            <div class="text-base font-semibold text-gray-900">{order.currency || 'CNY'} {safeParseFloat(order.balance_due || order.total_amount || '0').toFixed(2)}</div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div class="text-xs text-gray-500 mb-1">收款进度</div>
            <div class="text-base font-semibold text-gray-900">{Math.round(order.payment_progress_percentage || 0)}%</div>
        </div>
    </div>

    <div class="mb-6">
        <div class="h-2 w-full overflow-hidden rounded-full bg-gray-200">
            <div
                class="h-full rounded-full bg-green-500 transition-all"
                style={`width: ${Math.max(0, Math.min(order.payment_progress_percentage || 0, 100))}%`}
            ></div>
        </div>
    </div>

    <div class="rounded-xl border border-gray-200 bg-gray-50 p-4 mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-sm text-gray-500">新建收款单会自动关联到本订单；超过订单未收金额的部分将保留为预收款余额。</p>
        <button
            type="button"
            class="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            onclick={() => {
                paymentError = null;
                paymentSuccess = null;
                paymentModalOpen = true;
            }}
        >
            新增收款记录
        </button>
    </div>

    {#if availablePayments.length > 0 || paymentSearch}
        <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 mb-6">
            <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h4 class="text-sm font-semibold text-amber-800">从未分配的收款单中分摊</h4>
                <div class="flex gap-2">
                    <input
                        type="text"
                        class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none sm:w-64"
                        placeholder="按流水号/备注搜索"
                        bind:value={paymentSearch}
                        onkeydown={(event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                void loadAvailablePayments();
                            }
                        }}
                    />
                    <button
                        type="button"
                        class="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100"
                        onclick={() => void loadAvailablePayments()}
                    >
                        搜索
                    </button>
                </div>
            </div>
            <div class="grid grid-cols-1 gap-3 md:grid-cols-[1fr_170px_auto] md:items-end">
                <FormSelect
                    label="未分配收款单"
                    name="allocate-payment"
                    options={paymentOptions}
                    value={selectedPaymentId}
                    placeholder="请选择"
                    onchange={(value) => (selectedPaymentId = value)}
                />
                <FormField label="分摊金额" for="allocate-amount">
                    <NumberStepper
                        id="allocate-amount"
                        name="allocate-amount"
                        bind:value={allocateAmount}
                        min={-9999999999.99}
                        max={9999999999.99}
                        step={0.01}
                        decimalPlaces={2}
                        placeholder="0.00"
                        size="form"
                    />
                </FormField>
                <button
                    type="button"
                    class="self-end rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                    onclick={allocateExisting}
                    disabled={allocating}
                >
                    {allocating ? '分摊中...' : '分摊到本订单'}
                </button>
            </div>
        </div>
    {/if}

    <div class="space-y-4">
        {#if order.payment_allocations && order.payment_allocations.length > 0}
            {#each order.payment_allocations as record}
                <div class="rounded-xl border border-gray-200 p-4">
                    <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div class="space-y-2">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="text-sm font-semibold text-gray-900">{record.received_date}</span>
                                <span class="inline-flex items-center rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700">{record.currency} {safeParseFloat(record.amount).toFixed(2)}</span>
                                {#if record.payment_method}
                                    <span class="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-700">{record.payment_method}</span>
                                {/if}
                                {#if record.reference_number}
                                    <span class="text-xs text-gray-500">凭证号： {record.reference_number}</span>
                                {/if}
                                <a
                                    href={`/customer/payment-records?payment=${record.payment}`}
                                    class="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                                >
                                    查看收款单
                                </a>
                            </div>
                            {#if record.notes}
                                <p class="text-sm text-gray-600 whitespace-pre-wrap">{record.notes}</p>
                            {/if}
                            {#if record.attachment_url}
                                <div class="space-y-2">
                                    <a href={record.attachment_url} target="_blank" rel="noreferrer" class="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 hover:underline">
                                        📎 {record.attachment_name || '查看附件'}
                                    </a>
                                    {#if record.attachment_is_image}
                                        <img src={record.attachment_url} alt={record.attachment_name || 'attachment'} class="max-h-40 rounded-lg border border-gray-200 object-contain" />
                                    {/if}
                                </div>
                            {/if}
                        </div>
                        <button
                            type="button"
                            class="self-start rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                            onclick={() => requestDeletePaymentRecord(record)}
                            disabled={deletingPaymentId === record.id}
                        >
                            {#if deletingPaymentId === record.id}
                                移除中...
                            {:else}
                                移除分摊
                            {/if}
                        </button>
                    </div>
                </div>
            {/each}
        {:else}
            <div class="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                暂未添加收款记录。
            </div>
        {/if}
    </div>
</div>

<ConfirmModal
    isOpen={Boolean(paymentToDelete)}
    title="移除收款分摊"
    message="确定从本订单移除该收款分摊吗？收款单本身会保留，其他订单的分摊不受影响，本订单收款状态会自动重算。"
    itemName={paymentToDelete
        ? `${paymentToDelete.received_date} · ${paymentToDelete.currency} ${safeParseFloat(paymentToDelete.amount).toFixed(2)}`
        : ''}
    loading={deletingPaymentId !== null}
    onConfirm={() => void deletePaymentRecord()}
    onCancel={() => {
        if (!deletingPaymentId) paymentToDelete = null;
    }}
/>

<PaymentRecordFormModal
    open={paymentModalOpen}
    mode="receivable"
    partners={[]}
    fixedOrder={{
        partnerId: order.customer,
        partnerName: order.customer_detail?.name,
        orderId: order.id,
        orderNumber: order.order_number,
        currency: order.currency,
        remainingAmount: safeParseFloat(order.balance_due || order.total_amount || '0')
    }}
    onClose={() => (paymentModalOpen = false)}
    onSaved={async () => {
        paymentSuccess = '收款单已添加；本订单按未收金额自动分摊，超出部分保留为预收款余额。';
        await Promise.all([onOrderReload(), loadAvailablePayments()]);
    }}
/>
