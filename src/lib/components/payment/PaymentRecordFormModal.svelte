<script lang="ts">
    import { untrack } from 'svelte';
    import { superForm } from 'sveltekit-superforms';
    import { zod4Client } from 'sveltekit-superforms/adapters';
    import Svelecte from 'svelecte';
    import { BaseModal } from '$lib/components/modal';
    import { DateInput, FormField, FormInput, FormSelect, NumberStepper } from '$lib/components/ui';
    import {
        purchaseOrderAPI,
        purchasePaymentAPI,
        salesOrderAPI,
        salesPaymentAPI
    } from '$lib/api';
    import type {
        PurchaseOrderBrief,
        PurchasePayment,
        SalesOrderBrief,
        SalesPayment
    } from '$lib';
    import {
        getAllocationTotalError,
        getPaymentAmountError,
        type PaymentManagementMode
    } from '$lib/payment/management';
    import { paymentRecordFormSchema } from '$lib/schemas';
    import { safeParseFloat } from '$lib/utils';
    import type { ModalCloseReason } from '$lib/modal/types';

    type Payment = SalesPayment | PurchasePayment;
    type AllocationRow = {
        key: number;
        orderId: string;
        amount: number | null;
    };
    type OrderOption = {
        id: number;
        order_number: string;
        currency: string;
    };
    type PartnerOption = {
        id: number;
        name: string;
        code?: string;
    };
    /** 订单页复用弹窗时锁定客户/供应商与订单，金额优先分摊到该订单。 */
    type FixedOrder = {
        partnerId: number;
        partnerName?: string;
        orderId: number;
        orderNumber?: string;
        currency?: string;
        /** 订单剩余未收/未付金额；分摊最多到此金额，超出部分保留为未分配余额。 */
        remainingAmount?: number;
    };

    interface Props {
        open: boolean;
        mode: PaymentManagementMode;
        record?: Payment | null;
        partners: PartnerOption[];
        initialPartnerId?: string;
        fixedOrder?: FixedOrder | null;
        onClose: () => void;
        onSaved: () => Promise<void>;
    }

    let {
        open,
        mode,
        record = null,
        partners,
        initialPartnerId = '',
        fixedOrder = null,
        onClose,
        onSaved
    }: Props = $props();

    const isFixedOrder = $derived(Boolean(fixedOrder));

    const copy = $derived(
        mode === 'receivable'
            ? {
                  noun: '收款',
                  partnerLabel: '客户',
                  partnerPlaceholder: '请选择客户',
                  orderLabel: '销售订单',
                  orderPlaceholder: '请选择销售订单',
                  remainingLabel: '未收'
              }
            : {
                  noun: '付款',
                  partnerLabel: '供应商',
                  partnerPlaceholder: '请选择供应商',
                  orderLabel: '采购订单',
                  orderPlaceholder: '请选择采购订单',
                  remainingLabel: '未付'
              }
    );

    function getTodayLocalDate(): string {
        const now = new Date();
        return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 10);
    }

    function getRecordPartnerId(record: Payment | null): string {
        if (!record) return initialPartnerId;
        return String('customer' in record ? record.customer : record.supplier);
    }

    function getRecordOrderId(allocation: Payment['allocations'][number]): string {
        return String(
            'sales_order' in allocation ? allocation.sales_order : allocation.purchase_order
        );
    }

    function parsePartnerId(value: unknown): string {
        if (value === null || value === undefined) return '';
        if (typeof value === 'object') {
            const nested = (value as { value?: unknown }).value;
            return nested === null || nested === undefined ? '' : String(nested);
        }
        return String(value);
    }

    let nextRowKey = 1;

    function buildInitialRows(payment: Payment | null): AllocationRow[] {
        if (!payment) return [];
        return payment.allocations.map((allocation) => ({
            key: nextRowKey++,
            orderId: getRecordOrderId(allocation),
            amount: safeParseFloat(allocation.amount)
        }));
    }

    function createInitialForm() {
        return {
            partnerId: fixedOrder
                ? String(fixedOrder.partnerId)
                : getRecordPartnerId(record),
            receivedDate: record?.received_date ?? getTodayLocalDate(),
            amount: record?.amount ?? '',
            paymentMethod: record?.payment_method ?? '',
            referenceNumber: record?.reference_number ?? '',
            notes: record?.notes ?? ''
        };
    }

    const { form, errors, reset, validateForm } = superForm(createInitialForm(), {
        validators: zod4Client(paymentRecordFormSchema),
        dataType: 'json',
        resetForm: false
    });

    let orders = $state<OrderOption[]>([]);
    let ordersPartnerId = $state('');
    let ordersLoadError = $state('');
    let rows = $state<AllocationRow[]>([]);
    let orderSearch = $state('');
    let loadingOrders = $state(false);
    let saving = $state(false);
    let submitError = $state('');
    let amountError = $state('');
    let allocationError = $state('');
    let attachment = $state<File | null>(null);

    const partnerOptions = $derived.by(() => {
        const options = partners.map((partner) => ({
            value: String(partner.id),
            label: partner.code ? `${partner.code} · ${partner.name}` : partner.name
        }));
        if (record && !partners.some((partner) => partner.id === Number(getRecordPartnerId(record)))) {
            options.unshift({
                value: getRecordPartnerId(record),
                label:
                    'customer_name' in record ? record.customer_name : record.supplier_name
            });
        }
        return options;
    });

    const allocatedTotal = $derived(
        rows.reduce((totalCents, row) => {
            const value = row.amount ?? 0;
            return Number.isFinite(value) ? totalCents + Math.round(value * 100) : totalCents;
        }, 0) / 100
    );

    const paymentAmount = $derived(Number($form.amount));
    const unallocatedTotal = $derived(paymentAmount - allocatedTotal);

    function formatAmount(value: number): string {
        return Number.isFinite(value) ? value.toFixed(2) : '-';
    }

    const ownedOrders = $derived(
        ordersPartnerId === $form.partnerId ? orders : []
    );

    // 编辑旧单据时，已分摊的订单可能不在前 100 条订单里，补进选项避免下拉框显示为空。
    const recordOrderOptions = $derived.by((): OrderOption[] => {
        if (!record || $form.partnerId !== getRecordPartnerId(record)) return [];
        const known = new Set(ownedOrders.map((order) => order.id));
        return record.allocations
            .map((allocation) => ({
                id:
                    'sales_order' in allocation
                        ? allocation.sales_order
                        : allocation.purchase_order,
                order_number: allocation.order_number,
                currency: allocation.currency || 'CNY'
            }))
            .filter((order) => !known.has(order.id));
    });

    const selectableOrders = $derived([...ownedOrders, ...recordOrderOptions]);

    function orderOptionsFor(rowKey: number) {
        const selected = new Set(
            rows.filter((row) => row.key !== rowKey && row.orderId).map((row) => row.orderId)
        );
        return selectableOrders
            .filter((order) => !selected.has(String(order.id)))
            .map((order) => ({
                value: String(order.id),
                label: `${order.order_number} · ${order.currency}`
            }));
    }

    function setField<K extends keyof ReturnType<typeof createInitialForm>>(
        key: K,
        value: ReturnType<typeof createInitialForm>[K]
    ) {
        form.update((current) => ({ ...current, [key]: value }));
    }

    function addRow() {
        allocationError = '';
        rows = [...rows, { key: nextRowKey++, orderId: '', amount: null }];
    }

    function removeRow(key: number) {
        allocationError = '';
        rows = rows.filter((row) => row.key !== key);
    }

    function updateRow(key: number, patch: Partial<Omit<AllocationRow, 'key'>>) {
        allocationError = '';
        rows = rows.map((row) => (row.key === key ? { ...row, ...patch } : row));
    }

    /** 固定订单模式：收款为正时最多分摊到订单剩余金额，超出部分保留为未分配余额。 */
    function getFixedAllocationAmount(amount: number): number {
        if (!fixedOrder || amount <= 0) return amount;
        const remaining = fixedOrder.remainingAmount;
        if (remaining === undefined || !Number.isFinite(remaining)) return amount;
        return Math.round(Math.min(amount, Math.max(remaining, 0)) * 100) / 100;
    }

    function getSelectedCurrency(): string | undefined {
        if (fixedOrder) return fixedOrder.currency || undefined;
        for (const row of rows) {
            if (!row.orderId) continue;
            const order = selectableOrders.find(
                (candidate) => candidate.id === Number(row.orderId)
            );
            if (order?.currency) return order.currency;
        }
        return undefined;
    }

    let ordersLoadSeq = 0;

    async function loadOrders(partnerId: string, search = '') {
        const seq = ++ordersLoadSeq;
        ordersLoadError = '';
        if (!partnerId) {
            orders = [];
            ordersPartnerId = '';
            loadingOrders = false;
            return;
        }

        if (ordersPartnerId !== partnerId) {
            orders = [];
            ordersPartnerId = partnerId;
        }
        loadingOrders = true;
        try {
            let result: PurchaseOrderBrief[] | SalesOrderBrief[];
            if (mode === 'receivable') {
                const response = await salesOrderAPI.listBrief({
                    customer_id: Number(partnerId),
                    order_number: search || undefined,
                    page_size: 100
                });
                result = response.results;
            } else {
                const response = await purchaseOrderAPI.listBrief({
                    supplier_id: Number(partnerId),
                    order_number: search || undefined,
                    page_size: 100
                });
                result = response.results;
            }
            if (seq !== ordersLoadSeq) return;

            // 保留当前已选中的订单，避免搜索后下拉框变空。
            const keepIds = new Set(rows.map((row) => row.orderId).filter(Boolean));
            const existingOrders = ordersPartnerId === partnerId ? orders : [];
            const merged = new Map(
                existingOrders
                    .filter((order) => keepIds.has(String(order.id)))
                    .map((order) => [order.id, order])
            );
            for (const order of result) {
                merged.set(order.id, {
                    id: order.id,
                    order_number: order.order_number,
                    currency: order.currency || 'CNY'
                });
            }
            orders = [...merged.values()];
            ordersPartnerId = partnerId;
        } catch (error) {
            if (seq !== ordersLoadSeq) return;
            orders = [];
            ordersPartnerId = partnerId;
            ordersLoadError =
                error instanceof Error ? error.message : `${copy.orderLabel}加载失败`;
        } finally {
            if (seq === ordersLoadSeq) loadingOrders = false;
        }
    }

    async function retryLoadOrders() {
        await loadOrders($form.partnerId, orderSearch.trim());
    }

    async function searchOrders() {
        await retryLoadOrders();
    }

    async function handlePartnerChange(partnerId: string) {
        submitError = '';
        allocationError = '';
        ordersLoadError = '';
        orderSearch = '';
        form.update((current) => ({ ...current, partnerId }));
        rows = [];
        orders = [];
        ordersPartnerId = '';
        await loadOrders(partnerId);
    }

    function handleAttachmentChange(event: Event) {
        const target = event.currentTarget as HTMLInputElement;
        attachment = target.files?.[0] ?? null;
    }

    function validateAllocations(): string | null {
        if (fixedOrder) return null;
        const seen = new Set<string>();
        for (const row of rows) {
            const value = row.amount;
            if (!row.orderId) return `请为每笔分摊选择${copy.orderLabel}`;
            if (!selectableOrders.some((order) => String(order.id) === row.orderId)) {
                return `所选${copy.orderLabel}已失效，请重新选择`;
            }
            if (value === null || !Number.isFinite(value) || value === 0) {
                return '分摊金额必须为非零数字';
            }
            if (Math.sign(value) !== Math.sign(paymentAmount)) {
                return `分摊金额需与${copy.noun}金额同号`;
            }
            if (seen.has(row.orderId)) return '同一订单只能有一条分摊';
            seen.add(row.orderId);
        }
        return getAllocationTotalError(paymentAmount, allocatedTotal);
    }

    async function save() {
        if (saving || loadingOrders) return;

        submitError = '';
        amountError = '';
        allocationError = '';

        const validation = await validateForm({ update: true });
        if (!validation.valid) return;

        const amount = Number($form.amount);
        const amountValidationError = getPaymentAmountError(mode, amount);
        if (amountValidationError) {
            amountError = amountValidationError;
            return;
        }

        if (rows.length > 0 && amount === 0) {
            amountError = `${copy.noun}金额不能为 0`;
            return;
        }

        const rowsValidationError = validateAllocations();
        if (rowsValidationError) {
            allocationError = rowsValidationError;
            return;
        }

        const currency = getSelectedCurrency();
        const fixedAllocationAmount = fixedOrder
            ? getFixedAllocationAmount(amount)
            : amount;
        const common = {
            received_date: $form.receivedDate,
            amount,
            payment_method: $form.paymentMethod.trim(),
            reference_number: $form.referenceNumber.trim(),
            notes: $form.notes.trim(),
            ...(attachment ? { attachment } : {}),
            ...(currency ? { currency } : {})
        };

        saving = true;
        try {
            if (mode === 'receivable') {
                const payload = {
                    customer: Number($form.partnerId),
                    ...common,
                    allocations: fixedOrder
                        ? fixedAllocationAmount === 0
                            ? []
                            : [
                                  {
                                      sales_order: fixedOrder.orderId,
                                      amount: fixedAllocationAmount
                                  }
                              ]
                        : rows.map((row) => ({
                              sales_order: Number(row.orderId),
                              amount: row.amount as number
                          }))
                };
                if (record) {
                    await salesPaymentAPI.patch(record.id, payload);
                } else {
                    await salesPaymentAPI.create(payload);
                }
            } else {
                const payload = {
                    supplier: Number($form.partnerId),
                    ...common,
                    allocations: fixedOrder
                        ? fixedAllocationAmount === 0
                            ? []
                            : [
                                  {
                                      purchase_order: fixedOrder.orderId,
                                      amount: fixedAllocationAmount
                                  }
                              ]
                        : rows.map((row) => ({
                              purchase_order: Number(row.orderId),
                              amount: row.amount as number
                          }))
                };
                if (record) {
                    await purchasePaymentAPI.patch(record.id, payload);
                } else {
                    await purchasePaymentAPI.create(payload);
                }
            }
            await onSaved();
            onClose();
        } catch (error) {
            submitError = error instanceof Error ? error.message : `保存${copy.noun}记录失败`;
        } finally {
            saving = false;
        }
    }

    $effect(() => {
        if (!open) {
            untrack(() => {
                ordersLoadSeq++;
                loadingOrders = false;
            });
            return;
        }
        untrack(() => {
            const initialForm = createInitialForm();
            reset({ data: initialForm, keepMessage: true });
            rows = buildInitialRows(record);
            orders = [];
            ordersPartnerId = '';
            ordersLoadError = '';
            loadingOrders = false;
            orderSearch = '';
            attachment = null;
            submitError = '';
            amountError = '';
            allocationError = '';
            if (fixedOrder) {
                ordersPartnerId = String(fixedOrder.partnerId);
                orders = [
                    {
                        id: fixedOrder.orderId,
                        order_number: fixedOrder.orderNumber || `#${fixedOrder.orderId}`,
                        currency: fixedOrder.currency || 'CNY'
                    }
                ];
            } else {
                void loadOrders(initialForm.partnerId);
            }
        });
    });

    function handleClose(reason: ModalCloseReason) {
        if (!saving) onClose();
    }
</script>

<BaseModal
    {open}
    title={`${record ? '编辑' : '新增'}${copy.noun}单`}
    description={isFixedOrder
        ? `本笔${copy.noun}优先关联当前订单，最多不超过订单${copy.remainingLabel}金额，超出部分保留为预${copy.noun}余额。`
        : `一张${copy.noun}单可以分摊到多张订单，未分摊部分保留为预${copy.noun}余额。`}
    size="xl"
    busy={saving}
    onClose={handleClose}
>
    <form
        class="space-y-5 px-6 py-5"
        onsubmit={(event) => {
            event.preventDefault();
            void save();
        }}
    >
        {#if submitError}
            <div class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {submitError}
            </div>
        {/if}

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            {#if fixedOrder}
                <FormField label={copy.partnerLabel} for="payment-partner" required>
                    <div
                        id="payment-partner"
                        class="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700"
                    >
                        {fixedOrder.partnerName ||
                            `${copy.partnerLabel} #${fixedOrder.partnerId}`}
                    </div>
                </FormField>
            {:else}
                <FormField
                    label={copy.partnerLabel}
                    for="payment-partner"
                    required
                    error={$errors.partnerId?.[0]}
                >
                    <Svelecte
                        inputId="payment-partner"
                        name="payment-partner"
                        options={partnerOptions}
                        value={$form.partnerId === '' ? null : Number($form.partnerId)}
                        valueField="value"
                        labelField="label"
                        emitValues={true}
                        valueAsObject={false}
                        placeholder={copy.partnerPlaceholder}
                        searchable={true}
                        clearable={false}
                        class="svelecte-control"
                        onChange={(value: unknown) => {
                            const partnerId = parsePartnerId(value);
                            if (partnerId === $form.partnerId) return;
                            void handlePartnerChange(partnerId);
                        }}
                    />
                </FormField>
            {/if}
            <DateInput
                label={`${copy.noun}日期`}
                name="payment-date"
                required
                value={$form.receivedDate}
                error={$errors.receivedDate?.[0]}
                oninput={(value) => setField('receivedDate', value)}
            />
            <FormField
                label={`${copy.noun}金额`}
                for="payment-amount"
                required
                error={amountError || $errors.amount?.[0]}
            >
                <NumberStepper
                    id="payment-amount"
                    name="payment-amount"
                    value={$form.amount === '' ? null : Number($form.amount)}
                    min={-9999999999.99}
                    max={9999999999.99}
                    step={0.01}
                    decimalPlaces={2}
                    placeholder="支持负数退款"
                    size="form"
                    class="stepper-fluid"
                    onchange={(value) => {
                        amountError = '';
                        allocationError = '';
                        setField('amount', value === null || value === undefined ? '' : String(value));
                    }}
                />
            </FormField>
            <FormInput
                label={`${copy.noun}方式`}
                name="payment-method"
                value={$form.paymentMethod}
                placeholder="银行 / 现金 / PayPal"
                error={$errors.paymentMethod?.[0]}
                oninput={(value) => setField('paymentMethod', value)}
            />
            <FormInput
                label="流水号/凭证号"
                name="payment-reference"
                value={$form.referenceNumber}
                placeholder="REF-001"
                error={$errors.referenceNumber?.[0]}
                oninput={(value) => setField('referenceNumber', value)}
            />
        </div>

        {#if fixedOrder}
            <div class="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <h4 class="text-sm font-semibold text-gray-900">分摊订单</h4>
                <p class="mt-1 text-sm text-gray-600">
                    {#if paymentAmount > 0 && fixedOrder.remainingAmount !== undefined}
                        本笔{copy.noun}最多关联订单{copy.remainingLabel}金额
                        <strong class="text-gray-900"
                            >{formatAmount(Math.max(fixedOrder.remainingAmount, 0))}
                            {fixedOrder.currency || ''}</strong
                        >
                        到订单
                        <strong class="text-gray-900"
                            >{fixedOrder.orderNumber || `#${fixedOrder.orderId}`}</strong
                        >，超出部分保留为预{copy.noun}余额。
                    {:else}
                        本笔{copy.noun}将关联到订单
                        <strong class="text-gray-900"
                            >{fixedOrder.orderNumber || `#${fixedOrder.orderId}`}</strong
                        >
                        {#if fixedOrder.currency}· {fixedOrder.currency}{/if}。
                    {/if}
                </p>
            </div>
        {:else}
        <div class="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h4 class="text-sm font-semibold text-gray-900">分摊订单</h4>
                    <p class="text-xs text-gray-500">可留空保存为预{copy.noun}；同一订单只能分摊一次。</p>
                </div>
                <button
                    type="button"
                    class="self-start rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
                    onclick={addRow}
                    disabled={!$form.partnerId || loadingOrders}
                >
                    + 添加分摊
                </button>
            </div>

            {#if ordersLoadError}
                <div class="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <span>{ordersLoadError}</span>
                    <button
                        type="button"
                        class="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                        onclick={() => void retryLoadOrders()}
                        disabled={loadingOrders}
                    >
                        {loadingOrders ? '重试中...' : '重试'}
                    </button>
                </div>
            {/if}

            <div class="mb-3 flex gap-2">
                <input
                    type="text"
                    class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    placeholder={`按${copy.orderLabel}号搜索（可查找前 100 条之外的订单）`}
                    bind:value={orderSearch}
                    disabled={!$form.partnerId || loadingOrders}
                    onkeydown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            void searchOrders();
                        }
                    }}
                />
                <button
                    type="button"
                    class="shrink-0 rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
                    onclick={() => void searchOrders()}
                    disabled={!$form.partnerId || loadingOrders}
                >
                    搜索
                </button>
            </div>

            {#if loadingOrders}
                <p class="text-sm text-gray-500">正在加载{copy.orderLabel}...</p>
            {:else if rows.length === 0}
                <p class="rounded-lg border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-sm text-gray-500">
                    暂无分摊，整笔{copy.noun}将作为预{copy.noun}余额保留。
                </p>
            {:else}
                <div class="space-y-2">
                    {#each rows as row (row.key)}
                        <div class="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_200px_auto] sm:items-end">
                            <FormSelect
                                label={copy.orderLabel}
                                name={`allocation-order-${row.key}`}
                                options={orderOptionsFor(row.key)}
                                value={row.orderId}
                                placeholder={copy.orderPlaceholder}
                                onchange={(value) => updateRow(row.key, { orderId: value })}
                            />
                            <FormField
                                label="分摊金额"
                                for={`allocation-amount-${row.key}`}
                            >
                                <NumberStepper
                                    id={`allocation-amount-${row.key}`}
                                    name={`allocation-amount-${row.key}`}
                                    bind:value={row.amount}
                                    min={-9999999999.99}
                                    max={9999999999.99}
                                    step={0.01}
                                    decimalPlaces={2}
                                    placeholder="0.00"
                                    size="form"
                                    class="stepper-fluid"
                                />
                            </FormField>
                            <button
                                type="button"
                                class="self-end rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                                onclick={() => removeRow(row.key)}
                            >
                                移除
                            </button>
                        </div>
                    {/each}
                </div>
            {/if}

            {#if allocationError}
                <p class="mt-2 text-xs text-red-600">{allocationError}</p>
            {/if}

            <div class="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-600">
                <span>{copy.noun}金额：<strong class="text-gray-900">{formatAmount(paymentAmount)}</strong></span>
                <span>已分摊：<strong class="text-gray-900">{formatAmount(allocatedTotal)}</strong></span>
                <span>
                    未分配：
                    <strong
                        class:text-red-600={Number.isFinite(unallocatedTotal) && unallocatedTotal !== 0}
                        class:text-gray-900={!Number.isFinite(unallocatedTotal) || unallocatedTotal === 0}
                    >
                        {formatAmount(unallocatedTotal)}
                    </strong>
                </span>
            </div>
        </div>
        {/if}

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
                <label
                    class="mb-1 block text-sm font-medium text-gray-700"
                    for="payment-notes"
                >
                    备注
                </label>
                <textarea
                    id="payment-notes"
                    rows="4"
                    class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    value={$form.notes}
                    oninput={(event) =>
                        setField('notes', (event.currentTarget as HTMLTextAreaElement).value)}
                    placeholder={`填写本次${copy.noun}的补充说明`}
                ></textarea>
                {#if $errors.notes?.[0]}
                    <p class="mt-1 text-xs text-red-600">{$errors.notes[0]}</p>
                {/if}
            </div>
            <div>
                <label
                    class="mb-1 block text-sm font-medium text-gray-700"
                    for="payment-attachment"
                >
                    凭证文件
                </label>
                <input
                    id="payment-attachment"
                    type="file"
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                    class="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-blue-700 hover:file:bg-blue-100"
                    onchange={handleAttachmentChange}
                />
                <p class="mt-2 text-xs text-gray-500">
                    每张单据支持一个文件；编辑时不上传新文件会保留原附件。
                </p>
                {#if attachment}
                    <p class="mt-2 truncate text-xs text-gray-700">📎 {attachment.name}</p>
                {:else if record?.attachment_name}
                    <p class="mt-2 truncate text-xs text-gray-500">
                        当前附件：{record.attachment_name}
                    </p>
                {/if}
            </div>
        </div>
    </form>

    {#snippet footer()}
        <div class="flex justify-end gap-3 px-6 py-4">
            <button
                type="button"
                class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                onclick={onClose}
                disabled={saving}
            >
                取消
            </button>
            <button
                type="button"
                class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                onclick={() => void save()}
                disabled={saving || loadingOrders}
            >
                {saving ? '保存中...' : '保存'}
            </button>
        </div>
    {/snippet}
</BaseModal>
