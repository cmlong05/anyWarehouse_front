<!-- 合作方信息卡片 -->
<!--
被依赖：
- `lib/components/partner/index.ts`
- `routes/customer/[id]/+page.svelte`
- `routes/supplier/[slug]/+page.svelte`
-->
<script lang="ts">
    interface InfoItem {
        label: string;
        value: string;
        isCode?: boolean;
    }
    
    interface Props {
        title: string;
        items: InfoItem[];
        /** 默认折叠的附加信息，点击「展开更多」后显示 */
        moreItems?: InfoItem[];
        fullWidth?: boolean;
    }

    let { title, items, moreItems = [], fullWidth = false }: Props = $props();

    let expanded = $state(false);
    const visibleItems = $derived(expanded ? [...items, ...moreItems] : items);
</script>

<div class="bg-white p-5 rounded-lg border border-gray-200" class:col-span-full={fullWidth}>
    <h3 class="m-0 mb-3 text-lg text-gray-700 pb-2 border-b border-gray-200">{title}</h3>
    <div class="flex flex-col gap-3">
        {#each visibleItems as item}
            <div class="flex justify-between items-start gap-4">
                <span class="text-gray-500 text-sm flex-shrink-0">{item.label}</span>
                <span class="text-gray-800 text-right break-words" class:font-mono={item.isCode} class:text-gray-500={item.isCode}>{item.value || '-'}</span>
            </div>
        {/each}
        {#if moreItems.length > 0}
            <button
                type="button"
                class="self-start text-sm text-blue-600 hover:text-blue-800"
                onclick={() => expanded = !expanded}
            >
                {expanded ? '收起' : '展开更多'}
            </button>
        {/if}
    </div>
</div>