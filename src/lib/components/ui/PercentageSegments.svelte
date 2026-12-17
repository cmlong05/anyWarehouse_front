<!-- 百分比分格快捷数量选择 -->
<!--
被依赖：
- `lib/components/ui/index.ts`
- `lib/components/order/ShipReceiveModal.svelte`
- `routes/storage/receiving/+page.svelte`
-->
<script lang="ts">
    interface Props {
        value: number;
        max: number;
        onchange: (value: number) => void;
        disabled?: boolean;
        ariaLabel?: string;
        class?: string;
    }

    let {
        value,
        max,
        onchange,
        disabled = false,
        ariaLabel,
        class: className = '',
    }: Props = $props();

    const segments = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    const activeCount = $derived.by(() => {
        if (max <= 0 || !Number.isFinite(value) || value <= 0) return 0;
        return Math.min(10, Math.max(1, Math.ceil((value / max) * 10)));
    });

    function quantityForSegment(segment: number): number {
        const raw = Math.round((max * segment) / 10);
        return Math.min(max, Math.max(1, raw));
    }

    function segmentBarClass(segment: number): string {
        const lit = segment <= activeCount;
        if (disabled) return lit ? 'bg-blue-600' : 'bg-gray-200';
        return lit ? 'bg-blue-600 group-hover:bg-blue-500' : 'bg-gray-200 group-hover:bg-gray-300';
    }

    function selectSegment(segment: number) {
        if (disabled) return;
        onchange(quantityForSegment(segment));
    }
</script>

<div
    role="group"
    aria-label={ariaLabel ?? '数量百分比'}
    class="flex items-center gap-0.5 {disabled ? 'opacity-50' : ''} {className}"
>
    {#each segments as segment (segment)}
        {@const quantity = quantityForSegment(segment)}
        <button
            type="button"
            class="group min-w-0 flex-1 cursor-pointer rounded-sm py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed"
            disabled={disabled}
            title={`${segment * 10}% → 数量 ${quantity}`}
            aria-label={ariaLabel
                ? `${ariaLabel}：设为 ${segment * 10}%（数量 ${quantity}）`
                : `设为 ${segment * 10}%（数量 ${quantity}）`}
            onclick={() => selectSegment(segment)}
        >
            <span class="block h-2.5 w-full rounded-sm transition-colors {segmentBarClass(segment)}"></span>
        </button>
    {/each}
</div>
