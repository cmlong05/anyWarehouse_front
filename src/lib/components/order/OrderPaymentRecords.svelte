<!-- 订单付款记录 -->
<!--
被依赖：
- `routes/supplier/purchase-order/[id]/+page.svelte`
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import {
    purchaseOrderAPI,
    purchasePaymentAPI,
    purchasePaymentAllocationAPI
  } from '$lib/api';
  import type { PurchaseOrder, PurchasePayment, PurchasePaymentAllocation } from '$lib';
  import { Loading } from '$lib/components';
  import { ConfirmModal } from '$lib/components/modal';
  import PaymentRecordFormModal from '$lib/components/payment/PaymentRecordFormModal.svelte';
  import { FormField, FormSelect, NumberStepper } from '$lib/components/ui';
  import { safeParseFloat } from '$lib/utils';
  import {
    getPurchasePaymentStatusLabel,
    getPurchasePaymentStatusClass
  } from '$lib/utils/orderBadges';

  interface Props {
    orderId: number;
    currency?: string;
  }

  let { orderId, currency = 'CNY' }: Props = $props();

  let loading = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let paymentModalOpen = $state(false);
  let deletingId = $state<number | null>(null);
  let paymentToDelete = $state<PurchasePaymentAllocation | null>(null);

  let order = $state<PurchaseOrder | null>(null);
  let displayCurrency = $derived(order?.currency || currency);
  let records = $derived(order?.payment_allocations ?? []);

  let availablePayments = $state<PurchasePayment[]>([]);
  let paymentSearch = $state('');
  let selectedPaymentId = $state('');
  let allocateAmount = $state<number | null>(null);
  let allocating = $state(false);

  let paymentOptions = $derived(
    availablePayments.map((payment) => ({
      value: String(payment.id),
      label: `${payment.received_date} · ${payment.currency} ${formatAmount(payment.amount)} · 未分配 ${formatAmount(payment.unallocated_amount)}`
    }))
  );

  const selectedPayment = $derived(
    availablePayments.find((payment) => String(payment.id) === selectedPaymentId) ?? null
  );

  const selectedUnallocated = $derived(
    selectedPayment ? safeParseFloat(selectedPayment.unallocated_amount) : 0
  );

  const orderBalanceDue = $derived(
    safeParseFloat(order?.balance_due ?? order?.total_amount ?? '0')
  );

  function normalizeCurrency(value: string | null | undefined): string {
    return (value ?? '').trim().toUpperCase();
  }

  // 为完整分摊金额，取付款单未分配余额与订单剩余未付金额的较小值，且不超过订单未付金额
  const maxAllocatableAmount = $derived(
    selectedPayment &&
      normalizeCurrency(selectedPayment.currency) ===
        normalizeCurrency(order?.currency ?? currency) &&
      selectedUnallocated > 0 &&
      orderBalanceDue > 0
      ? Math.min(selectedUnallocated, orderBalanceDue)
      : 0
  );

  function fillMaxAllocatable() {
    if (maxAllocatableAmount <= 0) return;
    allocateAmount = Math.floor((maxAllocatableAmount + 1e-9) * 100) / 100;
  }

  function formatAmount(value: string | number): string {
    return safeParseFloat(value).toFixed(2);
  }

  const MAX_PAYMENT_PAGES = 50;
  const TARGET_ELIGIBLE_PAYMENTS = 100;
  let lastLoadKey = '';
  let loadSeq = 0;

  async function loadAvailablePayments(supplierId: number) {
    const seq = ++loadSeq;
    const orderCurrency = normalizeCurrency(order?.currency ?? currency);
    const search = paymentSearch.trim();
    lastLoadKey = `${supplierId}|${orderCurrency}`;
    try {
      const eligible: PurchasePayment[] = [];
      for (let page = 1; page <= MAX_PAYMENT_PAGES; page++) {
        const response = await purchasePaymentAPI.listForManagement({
          supplier_id: supplierId,
          has_unallocated: 1,
          search: search || undefined,
          page,
          page_size: 100,
        });
        if (seq !== loadSeq) return;
        // 已分摊到本订单的付款单不再作为“可分摊”选项，避免重复分摊被后端拒绝；
        // 币种与订单不一致的付款单后端也会拒绝，故一并过滤。
        for (const payment of response.results) {
          if (
            !payment.allocations?.some(
              (allocation) => allocation.purchase_order === orderId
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
    } catch (e) {
      if (seq !== loadSeq) return;
      console.error(e);
      availablePayments = [];
    }
  }

  async function reload() {
    const orderRes = await purchaseOrderAPI.get(orderId);
    order = orderRes;
    await loadAvailablePayments(orderRes.supplier);
  }

  async function load() {
    if (!orderId) return;
    loading = true;
    error = null;
    try {
      await reload();
    } catch (e) {
      console.error(e);
      error = '加载付款记录失败';
    } finally {
      loading = false;
    }
  }

  async function allocateExisting() {
    if (!order || allocating) return;
    const payment = selectedPayment;
    if (!payment) {
      error = '请选择一张未分配的付款单';
      return;
    }
    const paymentId = payment.id;
    const amount = allocateAmount;
    if (amount === null || !Number.isFinite(amount) || amount === 0) {
      error = '请输入非零的分摊金额';
      return;
    }
    if (
      normalizeCurrency(payment.currency) !==
      normalizeCurrency(order.currency ?? currency)
    ) {
      error = '所选付款单币种与订单币种不一致';
      return;
    }
    if (amount > 0) {
      if (amount > selectedUnallocated + 1e-9) {
        error = '分摊金额不能超过付款单未分配余额';
        return;
      }
      if (amount > orderBalanceDue + 1e-9) {
        error = '分摊金额不能超过订单剩余未付金额';
        return;
      }
    }
    allocating = true;
    error = null;
    success = null;
    try {
      await purchasePaymentAllocationAPI.create({
        payment: paymentId,
        purchase_order: order.id,
        amount,
      });
      success = '已从未分配付款单中分摊到本订单。';
      selectedPaymentId = '';
      allocateAmount = null;
      await reload();
    } catch (e) {
      console.error(e);
      error = e instanceof Error ? e.message : '分摊失败';
    } finally {
      allocating = false;
    }
  }

  function requestDeleteRecord(record: PurchasePaymentAllocation) {
    if (deletingId) return;
    paymentToDelete = record;
  }

  async function removeRecord() {
    if (!paymentToDelete || deletingId) return;
    deletingId = paymentToDelete.id;
    error = null;
    success = null;
    try {
      await purchasePaymentAllocationAPI.delete(paymentToDelete.id);
      success = '已从本订单移除该付款分摊，付款单本身保留。';
      paymentToDelete = null;
      await reload();
    } catch (e) {
      console.error(e);
      error = '删除失败';
    } finally {
      deletingId = null;
    }
  }

  $effect(() => {
    const supplierId = order?.supplier;
    const orderCurrency = normalizeCurrency(order?.currency ?? currency);
    if (!supplierId) return;
    const key = `${supplierId}|${orderCurrency}`;
    if (key === lastLoadKey) return;
    void loadAvailablePayments(supplierId);
  });

  onMount(() => load());
</script>

<div class="bg-white rounded-lg p-6 shadow mb-6">
  <div class="flex flex-col gap-2 mb-4 md:flex-row md:items-center md:justify-between">
    <div>
      <h3 class="text-lg font-semibold text-gray-900">付款信息</h3>
      <p class="text-sm text-gray-500">记录每笔付款，并分摊到本订单；也可从未分配的付款单中分摊。</p>
    </div>
    <span class="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium {getPurchasePaymentStatusClass(order?.payment_status ?? 'unpaid')}">
      {getPurchasePaymentStatusLabel(order?.payment_status ?? 'unpaid')}
    </span>
  </div>

  {#if loading}
    <Loading />
  {:else}
    {#if error}
      <div class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">⚠️ {error}</div>
    {/if}
    {#if success}
      <div class="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">✅ {success}</div>
    {/if}

    <div class="grid grid-cols-1 gap-4 mb-4 md:grid-cols-4">
      <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div class="text-xs text-gray-500 mb-1">付款状态</div>
        <div class="text-base font-semibold text-gray-900">{getPurchasePaymentStatusLabel(order?.payment_status ?? 'unpaid')}</div>
      </div>
      <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div class="text-xs text-gray-500 mb-1">已付金额</div>
        <div class="text-base font-semibold text-gray-900">{order?.currency || displayCurrency} {formatAmount(order?.received_amount || '0')}</div>
      </div>
      <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div class="text-xs text-gray-500 mb-1">未付金额</div>
        <div class="text-base font-semibold text-gray-900">{order?.currency || displayCurrency} {formatAmount(order?.balance_due || order?.total_amount || '0')}</div>
      </div>
      <div class="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div class="text-xs text-gray-500 mb-1">付款进度</div>
        <div class="text-base font-semibold text-gray-900">{Math.round(order?.payment_progress_percentage || 0)}%</div>
      </div>
    </div>

    <div class="mb-6">
      <div class="h-2 w-full overflow-hidden rounded-full bg-gray-200">
        <div
          class="h-full rounded-full bg-green-500 transition-all"
          style={`width: ${Math.max(0, Math.min(order?.payment_progress_percentage || 0, 100))}%`}
        ></div>
      </div>
    </div>

    <div class="rounded-xl border border-gray-200 bg-gray-50 p-4 mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p class="text-sm text-gray-500">新建付款单会自动关联到本订单；超过订单未付金额的部分将保留为预付款余额。</p>
      <button
        type="button"
        class="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        onclick={() => {
          error = null;
          success = null;
          paymentModalOpen = true;
        }}
        disabled={!order}
      >
        新增付款记录
      </button>
    </div>

    {#if availablePayments.length > 0 || paymentSearch}
      <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 mb-6">
        <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h4 class="text-sm font-semibold text-amber-800">从未分配的付款单中分摊</h4>
          <div class="flex gap-2">
            <input
              type="text"
              class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none sm:w-64"
              placeholder="按流水号/备注搜索"
              bind:value={paymentSearch}
              onkeydown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (order) void loadAvailablePayments(order.supplier);
                }
              }}
            />
            <button
              type="button"
              class="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100"
              onclick={() => {
                if (order) void loadAvailablePayments(order.supplier);
              }}
            >
              搜索
            </button>
          </div>
        </div>
        <div class="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end">
          <FormSelect
            label="未分配付款单"
            name="allocate-payment"
            options={paymentOptions}
            value={selectedPaymentId}
            placeholder="请选择"
            onchange={(value) => (selectedPaymentId = value)}
          />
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
                class="inline-flex h-[40px] shrink-0 items-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-medium text-amber-700 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                onclick={fillMaxAllocatable}
                disabled={maxAllocatableAmount <= 0 || allocating}
                title="取付款单未分配余额与订单剩余未付金额的较小值"
              >
                全部可分摊
              </button>
            </div>
          </FormField>
          <button
            type="button"
            class="inline-flex h-[40px] items-center justify-center self-end rounded-lg bg-amber-600 px-4 text-sm font-medium text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            onclick={allocateExisting}
            disabled={allocating}
          >
            {allocating ? '分摊中...' : '分摊到本订单'}
          </button>
        </div>
        {#if selectedPayment}
          <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-amber-200/70 pt-3 text-xs text-gray-500">
            <span>付款余额 <span class="font-medium text-gray-700">{selectedPayment.currency || order?.currency || displayCurrency} {selectedUnallocated.toFixed(2)}</span></span>
            <span>订单未付 <span class="font-medium text-gray-700">{order?.currency || displayCurrency} {orderBalanceDue.toFixed(2)}</span></span>
            <span class="text-amber-700">最多可分摊 <span class="font-semibold">{order?.currency || displayCurrency} {maxAllocatableAmount.toFixed(2)}</span></span>
          </div>
        {:else}
          <p class="mt-3 border-t border-amber-200/70 pt-3 text-xs text-gray-500">选择付款单后，可查看本单最多可分摊的金额。</p>
        {/if}
      </div>
    {/if}

    <div class="space-y-4">
      {#if records.length > 0}
        {#each records as record}
          <div class="rounded-xl border border-gray-200 p-4">
            <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div class="space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-semibold text-gray-900">{record.received_date}</span>
                  <span class="inline-flex items-center rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700">本单分摊 {record.currency} {formatAmount(record.amount)}</span>
                  {#if record.payment_method}
                    <span class="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-700">{record.payment_method}</span>
                  {/if}
                  {#if record.reference_number}
                    <span class="text-xs text-gray-500">凭证号： {record.reference_number}</span>
                  {/if}
                  <a
                    href={`/supplier/payment-records?payment=${record.payment}`}
                    class="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                  >
                    查看付款单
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
                onclick={() => requestDeleteRecord(record)}
                disabled={deletingId === record.id}
              >
                {deletingId === record.id ? '移除中...' : '移除分摊'}
              </button>
            </div>
          </div>
        {/each}
      {:else}
        <div class="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
          暂未添加付款记录。
        </div>
      {/if}
    </div>
  {/if}
</div>

<ConfirmModal
  isOpen={Boolean(paymentToDelete)}
  title="移除付款分摊"
  message="确定从本订单移除该付款分摊吗？付款单本身会保留，其他订单的分摊不受影响，本订单付款状态会自动重算。"
  itemName={paymentToDelete
    ? `${paymentToDelete.received_date} · ${paymentToDelete.currency} ${formatAmount(paymentToDelete.amount)}`
    : ''}
  loading={deletingId !== null}
  onConfirm={() => void removeRecord()}
  onCancel={() => {
    if (!deletingId) paymentToDelete = null;
  }}
/>

<PaymentRecordFormModal
  open={paymentModalOpen}
  mode="payable"
  partners={[]}
  fixedOrder={order
    ? {
        partnerId: order.supplier,
        partnerName: order.supplier_detail?.name,
        orderId: order.id,
        orderNumber: order.order_number,
        currency: order.currency || displayCurrency,
        remainingAmount: safeParseFloat(order.balance_due || order.total_amount || '0')
      }
    : null}
  onClose={() => (paymentModalOpen = false)}
  onSaved={async () => {
    success = '付款单已添加；本订单按未付金额自动分摊，超出部分保留为预付款余额。';
    await reload();
  }}
/>
