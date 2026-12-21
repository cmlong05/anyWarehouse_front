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
        onOrderReload: () => Promise<boolean>;
    }

    let { order, onOrderReload }: Props = $props();

    let paymentModalOpen = $state(false);
    let paymentError = $state<string | null>(null);
    let paymentSuccess = $state<string | null>(null);
    let deletingPaymentId = $state<number | null>(null);
    let paymentToDelete = $state<SalesPaymentAllocation | null>(null);

    let availablePayments = $state<SalesPayment[]>([]);
    let selectedPaymentId = $state('');
    let allocateAmount = $state<number | null>(null);
    let allocating = $state(false);

    let paymentOptions = $derived(
        availablePayments.map((payment) => ({
            value: String(payment.id),
            label: `${payment.received_date} · ${payment.currency} ${safeParseFloat(payment.amount).toFixed(2)} · 未分配 ${safeParseFloat(payment.unallocated_amount).toFixed(2)}`
        }))
    );

    const selectedPayment = $derived(
        availablePayments.find((payment) => String(payment.id) === selectedPaymentId) ?? null
    );

    const selectedUnallocated = $derived(
        selectedPayment ? safeParseFloat(selectedPayment.unallocated_amount) : 0
    );

    const orderBalanceDue = $derived(
        safeParseFloat(order.balance_due ?? order.total_amount ?? '0')
    );

    function normalizeCurrency(value: string | null | undefined): string {
        return (value ?? '').trim().toUpperCase();
    }

    // 完整分摊金额：取收款单未分配余额与订单剩余未收金额的较小值，且不超过订单未收金额
    const maxAllocatableAmount = $derived(
        selectedPayment &&
            normalizeCurrency(selectedPayment.currency) ===
                normalizeCurrency(order.currency) &&
            selectedUnallocated > 0 &&
            orderBalanceDue > 0
            ? Math.min(selectedUnallocated, orderBalanceDue)
            : 0
    );

    function fillMaxAllocatable() {
        if (maxAllocatableAmount <= 0) return;
        allocateAmount = Math.floor((maxAllocatableAmount + 1e-9) * 100) / 100;
    }

    const MAX_PAYMENT_PAGES = 50;
    const TARGET_ELIGIBLE_PAYMENTS = 100;
    let lastLoadKey = '';
    let loadSeq = 0;

    async function loadAvailablePayments() {
        const seq = ++loadSeq;
        const customerId = order.customer;
        const orderId = order.id;
        const orderCurrency = normalizeCurrency(order.currency);
        lastLoadKey = `${customerId ?? ''}|${orderCurrency}|${orderId ?? ''}`;
        try {
            const eligible: SalesPayment[] = [];
            for (let page = 1; page <= MAX_PAYMENT_PAGES; page++) {
                const response = await salesPaymentAPI.listForManagement({
                    customer_id: customerId,
                    has_unallocated: 1,
                    page,
                    page_size: 100,
                });
                if (seq !== loadSeq) return;
                // 已分摊到本订单的收款单不再作为“可分摊”选项，避免重复分摊被后端拒绝；
                // 币种与订单不一致的收款单后端也会拒绝，故一并过滤。
                for (const payment of response.results) {
                    if (
                        !payment.allocations?.some(
                            (allocation) => allocation.sales_order === orderId
                        ) &&
                        normalizeCurrency(payment.currency) === orderCurrency
                    ) {
                        eligible.push(payment);
                        if (eligible.length >= TARGET_ELIGIBLE_PAYMENTS) break;
                    }
                }
                if (
                    eligible.length >= TARGET_ELIGIBLE_PAYMENTS ||
                    !response.next ||
                    page * 100 >= response.count
                ) {
                    break;
                }
            }
            if (seq !== loadSeq) return;
            availablePayments = eligible;
        } catch (error) {
            if (seq !== loadSeq) return;
            console.error(error);
            availablePayments = [];
        }
    }

    async function allocateExisting() {
        if (allocating) return;
        const payment = selectedPayment;
        if (!payment) {
            paymentError = '请选择一张未分配的收款单。';
            return;
        }
        const paymentId = payment.id;
        const amount = allocateAmount;
        if (amount === null || !Number.isFinite(amount) || amount === 0) {
            paymentError = '请输入非零的分摊金额。';
            return;
        }
        if (normalizeCurrency(payment.currency) !== normalizeCurrency(order.currency)) {
            paymentError = '所选收款单币种与订单币种不一致。';
            return;
        }
        if (amount > 0) {
            if (amount > selectedUnallocated + 1e-9) {
                paymentError = '分摊金额不能超过收款单未分配余额。';
                return;
            }
            if (amount > orderBalanceDue + 1e-9) {
                paymentError = '分摊金额不能超过订单剩余未收金额。';
                return;
            }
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
            selectedPaymentId = '';
            allocateAmount = null;
            const [reloaded] = await Promise.all([onOrderReload(), loadAvailablePayments()]);
            if (reloaded) {
                paymentSuccess = '已从未分配收款单中分摊到本订单。';
            } else {
                paymentError = '分摊成功，但刷新订单信息失败，请重试。';
            }
        } catch (error) {
            paymentError = error instanceof Error ? error.message : '分摊失败。';
        } finally {
            allocating = false;
        }
    }

    $effect(() => {
        const customerId = order.customer;
        const orderId = order.id;
        const orderCurrency = normalizeCurrency(order.currency);
        if (!customerId) return;
        const key = `${customerId}|${orderCurrency}|${orderId ?? ''}`;
        if (key === lastLoadKey) return;
        void loadAvailablePayments();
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
            paymentToDelete = null;
            const [reloaded] = await Promise.all([onOrderReload(), loadAvailablePayments()]);
            if (reloaded) {
                paymentSuccess = '已从本订单移除该收款分摊，收款单本身保留。';
            } else {
                paymentError = '已移除分摊，但刷新订单信息失败，请重试。';
            }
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

    {#if availablePayments.length > 0}
        <div class="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div class="mb-4">
                <h4 class="text-sm font-semibold text-amber-800">从未分配的收款单中分摊</h4>
                <p class="mt-0.5 text-xs text-amber-600">选择一笔收款单，将未分配金额分摊到本订单。</p>
            </div>

            <div class="rounded-lg border border-amber-200 bg-white p-4">
                <FormSelect
                    label="未分配收款单"
                    name="allocate-payment"
                    options={paymentOptions}
                    value={selectedPaymentId}
                    placeholder="请选择"
                    onchange={(value) => (selectedPaymentId = value)}
                />

                <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <FormField label="分摊金额" for="allocate-amount">
                        <div class="flex items-stretch gap-2">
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
                                class="stepper-wide"
                            />
                            <button
                                type="button"
                                class="inline-flex h-[45px] shrink-0 items-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-medium text-amber-700 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                                onclick={fillMaxAllocatable}
                                disabled={maxAllocatableAmount <= 0 || allocating}
                                title="取收款单未分配余额与订单剩余未收金额的较小值"
                            >
                                全部可分摊
                            </button>
                        </div>
                    </FormField>
                    <button
                        type="button"
                        class="inline-flex h-[45px] items-center justify-center rounded-lg bg-amber-600 px-5 text-sm font-medium text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                        onclick={allocateExisting}
                        disabled={allocating}
                    >
                        {allocating ? '分摊中...' : '分摊到本订单'}
                    </button>
                </div>

                {#if selectedPayment}
                    <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-amber-100 pt-3 text-xs text-gray-500">
                        <span>收款余额 <span class="font-medium text-gray-700">{selectedPayment.currency || order.currency || 'CNY'} {selectedUnallocated.toFixed(2)}</span></span>
                        <span>订单未收 <span class="font-medium text-gray-700">{order.currency || 'CNY'} {orderBalanceDue.toFixed(2)}</span></span>
                        <span class="text-amber-700">最多可分摊 <span class="font-semibold">{order.currency || 'CNY'} {maxAllocatableAmount.toFixed(2)}</span></span>
                    </div>
                {:else}
                    <p class="mt-3 border-t border-amber-100 pt-3 text-xs text-gray-500">选择收款单后，可查看本单最多可分摊的金额。</p>
                {/if}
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
        const [reloaded] = await Promise.all([onOrderReload(), loadAvailablePayments()]);
        if (reloaded) {
            paymentSuccess = '收款单已添加；本订单按未收金额自动分摊，超出部分保留为预收款余额。';
        } else {
            paymentError = '收款单已添加，但刷新订单信息失败，请重试。';
        }
    }}
/>
