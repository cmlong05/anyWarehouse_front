<!-- 表单选择器 -->
<!--
被依赖：
- `lib/components/item/AttributeManager.svelte`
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
    /**
     * 通用选择框组件
     */
    import FormField from './FormField.svelte';
    import Svelecte from 'svelecte';

    interface Option {
        value: string;
        label: string;
        disabled?: boolean;
    }
    
    interface Props {
        // 字段配置
        label: string;
        name: string;
        required?: boolean;
        error?: string;
        fullWidth?: boolean;
        class?: string;
        
        // 选项配置
        options: Option[];
        value: string;
        placeholder?: string;
        disabled?: boolean;
        
        // 事件
        onchange?: (value: string) => void;
    }
    
    let { 
        label,
        name,
        required = false,
        error = '',
        fullWidth = false,
        class: className = '',
        options,
        value,
        placeholder = '',
        disabled = false,
        onchange
    }: Props = $props();
    
    // 选项含空值项（如“全部状态”）时，空字符串是合法选中值；
    // 否则把它当作未选择，交给 placeholder 展示。
    const hasEmptyOption = $derived(options.some((option) => option.value === ''));
    const selectValue = $derived(value === '' && !hasEmptyOption ? null : value);

    function handleChange(selected: unknown) {
        onchange?.(selected == null ? '' : String(selected));
    }
</script>

<FormField {label} for={name} {required} {error} {fullWidth} class="min-w-[140px] {className}">
    <Svelecte
        inputId={name}
        {name}
        options={options}
        value={selectValue}
        valueField="value"
        labelField="label"
        disabledField="disabled"
        placeholder={placeholder || '请选择'}
        {disabled}
        emitValues
        onChange={handleChange}
    />
</FormField>