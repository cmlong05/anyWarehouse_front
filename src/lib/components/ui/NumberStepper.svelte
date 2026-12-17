<!-- 数字步进器 -->
<!--
被依赖：
- `lib/components/item/AttributeManager.svelte`
- `lib/components/ui/BulkEditTable.svelte`
- `lib/components/forms/CategoryForm.svelte`
- `lib/components/forms/ContainerForm.svelte`
- `lib/components/forms/CustomerForm.svelte`
- `lib/components/forms/ItemForm.svelte`
- `lib/components/order/OrderForm.svelte`
- `lib/components/forms/PackageForm.svelte`
- `lib/components/quotation/QuotationLinesTable.svelte`
- `lib/components/quotation/QuotationPriceCard.svelte`
- `lib/components/forms/StorageForm.svelte`
- `lib/components/forms/SupplierForm.svelte`
- `lib/components/item/VariantCreator.svelte`
- `lib/components/item/VariantQuotationManager.svelte`
- `lib/components/bom/AddComponentForm.svelte`
- `lib/components/bom/ComponentList.svelte`
- `lib/components/item/ItemInventoryTab.svelte`
- `lib/components/item/TransferConfirmModal.svelte`
- `lib/components/order/OrderFormItemsSection.svelte`
- `lib/components/order/ShipReceiveModal.svelte`
- `lib/components/partner/PartyForm.svelte`
- `lib/components/partner/QuotationsSection.svelte`
- `lib/components/shipment-form/PlanItemsList.svelte`
- `lib/components/ui/index.ts`
- `lib/index.ts`
- `routes/container/[slug]/+page.svelte`
- `routes/customer/+page.svelte`
- `routes/customer/package/+page.svelte`
- `routes/customer/sales-order/+page.svelte`
- `routes/customer/shipment/+page.svelte`
- `routes/item/+page.svelte`
- `routes/supplier/+page.svelte`
- `routes/supplier/purchase-order/+page.svelte`
-->
<script lang="ts">
    interface Props {
        id?: string;
        name?: string;
        value?: number | null | undefined;
        min?: number;
        max?: number;
        step?: number;
        decimalPlaces?: number;
        placeholder?: string;
        disabled?: boolean;
        size?: 'sm' | 'md' | 'lg' | 'form';
        ariaLabel?: string;
        class?: string;
        onchange?: (value: number | null | undefined) => void;
    }

    let {
        id,
        name,
        value = $bindable(undefined),
        min = 0,
        max,
        step = 1,
        decimalPlaces = 2,
        placeholder = '-',
        disabled = false,
        size = 'md',
        ariaLabel,
        class: className = '',
        onchange,
    }: Props = $props();
    
    const sizeClass = $derived({
        sm: 'stepper-sm',
        md: '',
        lg: 'stepper-lg',
        form: 'stepper-form',
    }[size]);
    
    // 输入框的显示值（允许临时编辑）
    let inputValue = $state('');
    // 是否正在编辑
    let isEditing = $state(false);
    
    // 外部值可能来自 DRF 的字符串十进制（如 "12.34"），统一转成有限数字
    function toFiniteNumber(val: number | string | null | undefined): number | null {
        if (val === undefined || val === null || val === '') return null;
        const num = Number(val);
        return Number.isFinite(num) ? num : null;
    }

    // 格式化值用于显示
    function formatValue(val: number | string | null | undefined): string {
        const num = toFiniteNumber(val);
        return num === null ? '' : num.toFixed(decimalPlaces);
    }

    // Sync display from value (non-editing state)
    $effect(() => {
        if (!isEditing) {
            inputValue = formatValue(value);
        }
    });
    
    // 按精度取整并夹在 min/max 之间
    function normalize(val: number | string): number {
        const num = Number(val);
        let next = decimalPlaces === 0 ? Math.round(num) : Number(num.toFixed(decimalPlaces));
        if (min !== undefined && next < min) next = min;
        if (max !== undefined && next > max) next = max;
        return next;
    }

    function handleInput(e: Event) {
        const target = e.target as HTMLInputElement;
        const rawValue = target.value;
        inputValue = rawValue;

        if (rawValue === '') {
            value = null;
            onchange?.(null);
            return;
        }
        const val = parseFloat(rawValue);
        if (!Number.isFinite(val)) return;
        value = val;
        onchange?.(val);
    }

    function handleFocus() {
        isEditing = true;
        // 聚焦时，如果有值，移除末尾的0，方便编辑
        const current = toFiniteNumber(value);
        if (current !== null) {
            inputValue = String(current);
        }
    }

    function handleBlur() {
        isEditing = false;
        // 失焦时夹紧并写回，避免输入 1.5 显示 2 但实际提交 1.5
        const current = toFiniteNumber(value);
        if (current !== null) {
            const clamped = normalize(current);
            if (clamped !== value) {
                value = clamped;
                onchange?.(clamped);
            }
        }
        inputValue = formatValue(value);
    }
    
    function handleWheel(e: WheelEvent) {
        // 只有在编辑状态（聚焦）时才响应滚轮
        if (!isEditing) return;
        e.preventDefault();
        if (disabled) return;
        if (e.deltaY < 0) {
            increment();
        } else {
            decrement();
        }
    }
    
    function decrement() {
        if (disabled) return;
        const current = toFiniteNumber(value) ?? 0;
        const newVal = current - step;
        if (newVal < min) return;
        value = newVal;
        onchange?.(newVal);
        inputValue = formatValue(newVal);
    }
    
    function increment() {
        if (disabled) return;
        const current = toFiniteNumber(value) ?? 0;
        const newVal = current + step;
        if (max !== undefined && newVal > max) return;
        value = newVal;
        onchange?.(newVal);
        inputValue = formatValue(newVal);
    }
</script>

<div class="number-stepper {sizeClass} {className}" class:disabled>
    <button 
        type="button" 
        class="stepper-btn stepper-minus"
        {disabled}
        onclick={decrement}
        aria-label="减少"
    >
        −
    </button>
    <input
        {id}
        {name}
        type="number"
        class="stepper-input"
        value={inputValue}
        {min}
        {max}
        step={step}
        {placeholder}
        aria-label={ariaLabel}
        {disabled}
        oninput={handleInput}
        onfocus={handleFocus}
        onblur={handleBlur}
        onwheel={handleWheel}
    />
    <button 
        type="button" 
        class="stepper-btn stepper-plus"
        {disabled}
        onclick={increment}
        aria-label="增加"
    >
        +
    </button>
</div>
