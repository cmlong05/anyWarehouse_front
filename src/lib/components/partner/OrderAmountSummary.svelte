<!-- 客户订单金额汇总卡片 -->
<!--
被依赖：
- `lib/components/partner/index.ts`
- `routes/customer/[id]/+page.svelte`
-->
<script lang="ts">
    import { Loading } from '$lib/components';
    import { formatMoney, getCurrencySymbol } from '$lib/utils/formatters';
    import type { PartnerOrderAmountSummary } from '$lib';

    interface Props {
        summary: PartnerOrderAmountSummary | null;
        loading: boolean;
        title?: string;
        totalLabel?: string;
    }

    let { summary, loading, title = '订单金额汇总', totalLabel = '总订单金额' }: Props = $props();

    const symbol = $derived(getCurrencySymbol(summary?.currency));
    const items = $derived([
        { label: totalLabel, value: summary?.total_amount, highlight: false },
        { label: '近1年金额', value: summary?.last_year_amount, highlight: false },
        { label: '近3个月金额', value: summary?.last_3_months_amount, highlight: false },
        { label: '待付款金额', value: summary?.pending_amount, highlight: true },
    ]);
</script>

<div class="bg-white p-5 rounded-lg border border-gray-200 mb-8">
    <h3 class="m-0 mb-3 text-lg text-gray-700 pb-2 border-b border-gray-200">{title}</h3>
    {#if loading}
        <Loading text="加载中..." />
    {:else}
        <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
            {#each items as item}
                <div class="flex flex-col gap-1">
                    <span class="text-gray-500 text-sm">{item.label}</span>
                    <span
                        class="text-xl font-semibold font-mono"
                        class:text-gray-800={!item.highlight}
                        class:text-amber-600={item.highlight}
                    >
                        {formatMoney(item.value, 2, symbol)}
                    </span>
                </div>
            {/each}
        </div>
    {/if}
</div>
