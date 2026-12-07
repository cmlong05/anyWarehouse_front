<!-- 收款/付款单详情 -->
<script lang="ts">
    import { BaseModal } from '$lib/components/modal';
    import type { PurchasePayment, SalesPayment } from '$lib';
    import type { PaymentManagementMode } from '$lib/payment/management';
    import { safeParseFloat } from '$lib/utils';

    type Payment = SalesPayment | PurchasePayment;

    interface Props {
        open: boolean;
        mode: PaymentManagementMode;
        record: Payment | null;
        onClose: () => void;
        onEdit?: (record: Payment) => void;
    }

    let { open, mode, record, onClose, onEdit }: Props = $props();

    const copy = $derived(
        mode === 'receivable'
            ? {
                  noun: '收款',
                  partnerLabel: '客户',
                  orderLabel: '销售订单',
                  orderHref: (id: number) => `/customer/sales-order/${id}`
              }
            : {
                  noun: '付款',
                  partnerLabel: '供应商',
                  orderLabel: '采购订单',
                  orderHref: (id: number) => `/supplier/purchase-order/${id}`
              }
    );

    const partnerName = $derived(
        record ? ('customer_name' in record ? record.customer_name : record.supplier_name) : ''
    );

    function getOrderId(allocation: Payment['allocations'][number]): number {
        return 'sales_order' in allocation ? allocation.sales_order : allocation.purchase_order;
    }

    function formatAmount(value: string | number): string {
        return safeParseFloat(value).toFixed(2);
    }
</script>

{#snippet field(label: string, value: string)}
    <div>
        <div class="text-xs text-gray-500">{label}</div>
        <div class="mt-1 break-words text-sm font-medium text-gray-900">{value || '-'}</div>
    </div>
{/snippet}

<BaseModal
    {open}
    title={`${copy.noun}单详情`}
    description={record ? `${partnerName} · ${record.received_date}` : undefined}
    size="lg"
    {onClose}
>
    {#if record}
        <div class="space-y-5 px-6 py-5">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {@render field(copy.partnerLabel, partnerName)}
                {@render field(`${copy.noun}日期`, record.received_date)}
                <div>
                    <div class="text-xs text-gray-500">{copy.noun}金额</div>
                    <div
                        class="mt-1 text-sm font-semibold"
                        class:text-red-600={safeParseFloat(record.amount) < 0}
                        class:text-gray-900={safeParseFloat(record.amount) >= 0}
                    >
                        {record.currency} {formatAmount(record.amount)}
                    </div>
                </div>
                {@render field(`${copy.noun}方式`, record.payment_method)}
                {@render field('已分摊', formatAmount(record.allocated_amount))}
                {@render field('未分配', formatAmount(record.unallocated_amount))}
                {@render field('流水号/凭证号', record.reference_number)}
            </div>

            <div>
                <div class="text-xs text-gray-500">备注</div>
                <p class="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">
                    {record.notes || '-'}
                </p>
            </div>

            <div>
                <div class="text-xs text-gray-500">附件</div>
                {#if record.attachment_url}
                    <a
                        href={record.attachment_url}
                        target="_blank"
                        rel="noreferrer"
                        class="mt-1 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 hover:underline"
                    >
                        📎 {record.attachment_name || '查看附件'}
                    </a>
                    {#if record.attachment_is_image}
                        <img
                            src={record.attachment_url}
                            alt={record.attachment_name || 'attachment'}
                            class="mt-2 max-h-48 rounded-lg border border-gray-200 object-contain"
                        />
                    {/if}
                {:else}
                    <p class="mt-1 text-sm text-gray-500">无</p>
                {/if}
            </div>

            <div>
                <h4 class="text-sm font-semibold text-gray-900">分摊{copy.orderLabel}</h4>
                {#if record.allocations.length === 0}
                    <p
                        class="mt-2 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-4 text-center text-sm text-gray-500"
                    >
                        未分摊，整笔作为预{copy.noun}余额。
                    </p>
                {:else}
                    <div class="mt-2 divide-y divide-gray-200 rounded-lg border border-gray-200">
                        {#each record.allocations as allocation}
                            <a
                                href={copy.orderHref(getOrderId(allocation))}
                                class="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-gray-50"
                            >
                                <span class="font-mono text-xs font-medium text-blue-600">
                                    {allocation.order_number}
                                </span>
                                <span class="text-sm text-gray-700">
                                    {allocation.currency} {formatAmount(allocation.amount)}
                                </span>
                            </a>
                        {/each}
                    </div>
                {/if}
            </div>
        </div>
    {/if}

    {#snippet footer()}
        <div class="flex justify-end gap-3 px-6 py-4">
            <button
                type="button"
                class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                onclick={() => onClose()}
            >
                关闭
            </button>
            {#if record && onEdit}
                <button
                    type="button"
                    class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                    onclick={() => onEdit(record)}
                >
                    编辑
                </button>
            {/if}
        </div>
    {/snippet}
</BaseModal>
