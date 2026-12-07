export type PaymentManagementMode = 'receivable' | 'payable';

export interface PaymentRecordFilters {
	partnerIds?: string[];
	search?: string;
	paymentMethod?: string;
	dateFrom?: string;
	dateTo?: string;
	onlyUnallocated?: boolean;
}

export interface PaymentRecordPagination {
	page: number;
	pageSize: number;
}

export function buildPaymentRecordQuery(
	mode: PaymentManagementMode,
	filters: PaymentRecordFilters,
	pagination: PaymentRecordPagination
): Record<string, string | number> {
	const query: Record<string, string | number> = {
		page: pagination.page,
		page_size: pagination.pageSize,
	};

	if (filters.partnerIds && filters.partnerIds.length > 0) {
		query[mode === 'receivable' ? 'customer_id' : 'supplier_id'] =
			filters.partnerIds.join(',');
	}
	if (filters.search) query.search = filters.search;
	if (filters.paymentMethod) query.payment_method = filters.paymentMethod;
	if (filters.dateFrom) query.date_from = filters.dateFrom;
	if (filters.dateTo) query.date_to = filters.dateTo;
	if (filters.onlyUnallocated) query.has_unallocated = 1;

	return query;
}

export function getPaymentAmountError(
	mode: PaymentManagementMode,
	amount: number
): string | null {
	if (!Number.isFinite(amount)) {
		return mode === 'receivable' ? '请输入有效的收款金额' : '请输入有效的付款金额';
	}
	if (amount === 0) {
		return mode === 'receivable' ? '收款金额不能为 0' : '付款金额不能为 0';
	}
	return null;
}

/** 分摊合计不能超过单据金额（两者都可为负数，按绝对值比较）。 */
export function getAllocationTotalError(
	paymentAmount: number,
	allocatedTotal: number
): string | null {
	if (!Number.isFinite(paymentAmount) || !Number.isFinite(allocatedTotal)) {
		return '请输入有效金额';
	}
	// 按分比较，避免 0.1 + 0.2 这类浮点误差造成误判。
	const paymentCents = Math.round(paymentAmount * 100);
	const allocatedCents = Math.round(allocatedTotal * 100);
	if (Math.abs(allocatedCents) > Math.abs(paymentCents)) {
		return '分摊总额不能超过单据金额';
	}
	return null;
}
