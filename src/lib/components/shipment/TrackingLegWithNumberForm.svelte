<!-- 新建快递单号并直接关联为包裹物流段 -->
<!--
被依赖：
- `routes/customer/package/[id]/+page.svelte`
-->
<script lang="ts">
    import Svelecte from 'svelecte';
    import type {
        LogisticsStatus,
        PackageTrackingLeg,
        TrackingLegStage,
    } from '$lib/shipmentTypes';
    import { DateInput } from '$lib/components/ui';
    import { packageTrackingLegAPI } from '$lib/api';
    import { getErrorMessage } from '$lib/utils/errors';

    interface Props {
        packageId: number;
        onsaved?: (leg: PackageTrackingLeg) => void;
        oncancel?: () => void;
    }

    let { packageId, onsaved, oncancel }: Props = $props();

    const stages: { value: TrackingLegStage; label: string }[] = [
        { value: 'first', label: '首段' },
        { value: 'middle', label: '中间段' },
        { value: 'last', label: '末段' },
    ];

    const logisticsOptions: { value: LogisticsStatus; label: string }[] = [
        { value: 'pending', label: '待揽收' },
        { value: 'collected', label: '已揽收' },
        { value: 'in_transit', label: '运输中' },
        { value: 'exception', label: '异常' },
        { value: 'delivered', label: '已签收' },
        { value: 'returned', label: '已退回' },
        { value: 'cancelled', label: '已作废' },
    ];

    function getCurrentDatetimeLocal(): string {
        const d = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    let trackingNo = $state('');
    let carrierName = $state('');
    let carrierCode = $state('');
    let handoverAt = $state(getCurrentDatetimeLocal());
    let logisticsStatus = $state<LogisticsStatus>('pending');
    let cost = $state('');
    let remark = $state('');

    let stage = $state<TrackingLegStage>('first');
    let legNoInput = $state('');
    let legNotes = $state('');

    let saving = $state(false);
    let error = $state('');

    async function submit(e: Event) {
        e.preventDefault();
        if (saving) return;
        error = '';

        if (!trackingNo.trim()) {
            error = '请输入快递单号';
            return;
        }
        if (!carrierName.trim()) {
            error = '请输入承运商名称';
            return;
        }
        if (!handoverAt) {
            error = '请选择交接时间';
            return;
        }
        const parsedLegNo = legNoInput.trim() ? Number.parseInt(legNoInput.trim(), 10) : undefined;
        if (parsedLegNo !== undefined && (!Number.isInteger(parsedLegNo) || parsedLegNo < 1)) {
            error = '段序号需为大于等于 1 的整数';
            return;
        }

        saving = true;
        try {
            const leg = await packageTrackingLegAPI.createWithTracking({
                package: packageId,
                leg_no: parsedLegNo,
                stage,
                notes: legNotes.trim() || undefined,
                tracking_number_data: {
                    tracking_no: trackingNo.trim(),
                    carrier_code: carrierCode.trim(),
                    carrier_name: carrierName.trim(),
                    logistics_status: logisticsStatus,
                    remark: remark.trim(),
                    cost: cost.trim() || undefined,
                    handover_at: handoverAt,
                },
            });
            onsaved?.(leg);
        } catch (e) {
            error = getErrorMessage(e, '保存失败');
        } finally {
            saving = false;
        }
    }
</script>

<form onsubmit={submit} class="space-y-4">
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="block">
            <span class="text-xs text-slate-600">快递单号 *</span>
            <input
                type="text"
                bind:value={trackingNo}
                disabled={saving}
                placeholder="输入快递单号"
                class="w-full rounded border px-2 py-1 text-sm"
            />
        </label>
        <label class="block">
            <span class="text-xs text-slate-600">承运商名称 *</span>
            <input
                type="text"
                bind:value={carrierName}
                disabled={saving}
                placeholder="如：顺丰速运"
                class="w-full rounded border px-2 py-1 text-sm"
            />
        </label>
        <label class="block">
            <span class="text-xs text-slate-600">承运商代码</span>
            <input
                type="text"
                bind:value={carrierCode}
                disabled={saving}
                placeholder="如：sf"
                class="w-full rounded border px-2 py-1 text-sm"
            />
        </label>
        <label class="block">
            <span class="text-xs text-slate-600">交接时间 *</span>
            <DateInput bind:value={handoverAt} type="datetime-local" disabled={saving} />
        </label>
        <label class="block">
            <span class="text-xs text-slate-600">物流状态</span>
            <Svelecte
                options={logisticsOptions}
                bind:value={logisticsStatus}
                disabled={saving}
                class="svelecte-control"
            />
        </label>
        <label class="block">
            <span class="text-xs text-slate-600">费用</span>
            <input
                type="text"
                inputmode="decimal"
                bind:value={cost}
                disabled={saving}
                placeholder="如：150.00"
                class="w-full rounded border px-2 py-1 text-sm"
            />
        </label>
    </div>

    <label class="block">
        <span class="text-xs text-slate-600">快递备注</span>
        <input
            type="text"
            bind:value={remark}
            disabled={saving}
            class="w-full rounded border px-2 py-1 text-sm"
        />
    </label>

    <div class="border-t pt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="block">
            <span class="text-xs text-slate-600">段序号</span>
            <input
                type="text"
                inputmode="numeric"
                pattern="[0-9]*"
                bind:value={legNoInput}
                disabled={saving}
                placeholder="留空自动分配"
                class="w-full rounded border px-2 py-1 text-sm"
            />
        </label>
        <label class="block">
            <span class="text-xs text-slate-600">阶段</span>
            <Svelecte options={stages} bind:value={stage} disabled={saving} class="svelecte-control" />
        </label>
    </div>

    <label class="block">
        <span class="text-xs text-slate-600">段备注</span>
        <input
            type="text"
            bind:value={legNotes}
            disabled={saving}
            class="w-full rounded border px-2 py-1 text-sm"
        />
    </label>

    {#if error}
        <p class="text-sm text-red-600">{error}</p>
    {/if}

    <div class="flex justify-end gap-2 pt-2">
        <button type="button" class="rounded border px-3 py-1 text-sm" onclick={() => oncancel?.()}>
            取消
        </button>
        <button
            type="submit"
            disabled={saving}
            class="rounded bg-blue-600 px-3 py-1 text-sm text-white disabled:opacity-50"
        >
            {saving ? '保存中…' : '保存并关联'}
        </button>
    </div>
</form>
