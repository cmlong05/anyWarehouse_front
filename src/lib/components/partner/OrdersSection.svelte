<!-- 订单区块 -->
<!--
被依赖：
- `lib/components/partner/index.ts`
- `routes/customer/[id]/+page.svelte`
- `routes/supplier/[slug]/+page.svelte`
-->
<script lang="ts">
    import { Loading } from '$lib/components';
    import { getCurrencySymbol } from '$lib/utils/formatters';
    import { safeParseFloat } from '$lib/utils';

    interface Order {
        id: number;
        order_number?: string;
        order_date?: string;
        status?: string;
        payment_status?: string;
        total_amount?: string;
        currency?: string;
    }
    
    interface Props {
        title: string;
        orders: Order[];
        loading: boolean;
        error?: string | null;
        emptyText: string;
        viewAllHref: string;
        getStatusLabel: (status: string) => string;
        getStatusClass: (status: string) => string;
        getPaymentStatusLabel?: (status: string) => string;
        paymentStatusTitle?: string;
        rowHref?: (id: number) => string;
        onRowClick: (id: number) => void;
        onRetry?: () => void;
    }

    let { title, orders, loading, error = '', emptyText, viewAllHref, getStatusLabel, getStatusClass, getPaymentStatusLabel, paymentStatusTitle = '付款状态', rowHref, onRowClick, onRetry }: Props = $props();
    
    const showPaymentStatus = $derived(orders.some(o => o.payment_status));
</script>

<div class="py-6 border-t border-gray-200">
    <div class="flex justify-between items-center mb-6">
        <h2 class="m-0 text-xl text-gray-800">{title}</h2>
        <a 
            href={viewAllHref} 
            class="inline-flex items-center px-2.5 py-1 text-sm font-medium text-white bg-green-300 hover:bg-green-400 rounded-md transition-colors shadow-sm"
        >
            查看全部
        </a>
    </div>
    
    {#if error}
        <div class="mb-2 flex items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error}</span>
            {#if onRetry}
                <button
                    type="button"
                    class="shrink-0 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                    onclick={onRetry}
                >
                    重试
                </button>
            {/if}
        </div>
    {/if}

    {#if loading && orders.length === 0}
        <Loading text="加载中..." />
    {:else if orders.length === 0}
        {#if !error}
            <div class="text-center py-6 text-gray-500 text-sm">
                <p>{emptyText}</p>
            </div>
        {/if}
    {:else}
        {#if error}
            <div class="mb-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-700">
                以下为上次成功加载的数据，可能不是最新。
            </div>
        {/if}
        <div class="overflow-x-auto">
            <table class="w-full border-collapse text-sm">
                <thead>
                    <tr>
                        <th class="p-3 px-4 text-left border-b border-gray-200 font-semibold text-gray-700 bg-gray-50">订单号</th>
                        <th class="p-3 px-4 text-left border-b border-gray-200 font-semibold text-gray-700 bg-gray-50">下单日期</th>
                        <th class="p-3 px-4 text-left border-b border-gray-200 font-semibold text-gray-700 bg-gray-50">状态</th>
                        {#if showPaymentStatus}
                            <th class="p-3 px-4 text-left border-b border-gray-200 font-semibold text-gray-700 bg-gray-50">{paymentStatusTitle}</th>
                        {/if}
                        <th class="p-3 px-4 text-left border-b border-gray-200 font-semibold text-gray-700 bg-gray-50">金额</th>
                    </tr>
                </thead>
                <tbody>
                    {#each orders as order}
                        <tr class="cursor-pointer hover:bg-gray-100" onclick={() => onRowClick(order.id)}>
                            <td class="p-3 px-4 text-left border-b border-gray-200 text-gray-600 font-mono">
                                {#if rowHref}
                                    <a href={rowHref(order.id)} onclick={(e) => e.stopPropagation()} class="text-blue-600 hover:text-blue-800 hover:underline">
                                        {order.order_number}
                                    </a>
                                {:else}
                                    {order.order_number}
                                {/if}
                            </td>
                            <td class="p-3 px-4 text-left border-b border-gray-200 text-gray-600">{order.order_date}</td>
                            <td class="p-3 px-4 text-left border-b border-gray-200 text-gray-600">
                                <span class="inline-block px-2 py-0.5 rounded text-xs font-medium {getStatusClass(order.status || '')}">
                                    {getStatusLabel(order.status || '')}
                                </span>
                            </td>
                            {#if showPaymentStatus}
                                <td class="p-3 px-4 text-center border-b border-gray-200">
                                    {#if order.payment_status && getPaymentStatusLabel}
                                        <span
                                            class="inline-flex h-4 w-4 rounded-full"
                                            class:bg-[radial-gradient(circle,_rgba(34,197,94,1)_5%,_rgba(34,197,94,0)_90%)]={order.payment_status === 'paid'}
                                            class:bg-[radial-gradient(circle,_rgba(250,204,21,1)_5%,_rgba(250,204,21,0)_90%)]={order.payment_status === 'partial'}
                                            class:bg-[radial-gradient(circle,_rgba(148,163,184,1)_5%,_rgba(148,163,184,0)_90%)]={order.payment_status !== 'paid' && order.payment_status !== 'partial'}
                                            title={getPaymentStatusLabel(order.payment_status)}
                                        ></span>
                                    {:else}
                                        <span class="text-gray-400">-</span>
                                    {/if}
                                </td>
                            {/if}
                            <td class="p-3 px-4 text-right border-b border-gray-200 text-gray-600 font-mono">
                                {getCurrencySymbol(order.currency || 'CNY')}{safeParseFloat(order.total_amount).toFixed(2)}
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {/if}
</div>