// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from 'bun:test';

import {
	buildPaymentRecordQuery,
	getAllocationTotalError,
	getPaymentAmountError,
} from './management';

describe('buildPaymentRecordQuery', () => {
	test('maps receivable filters to customer fields', () => {
		const query = buildPaymentRecordQuery(
			'receivable',
			{
				partnerIds: ['12'],
				search: 'SO-001',
				paymentMethod: 'bank',
				dateFrom: '2026-04-01',
				dateTo: '2026-04-30',
			},
			{ page: 2, pageSize: 20 }
		);

		expect(query).toEqual({
			customer_id: '12',
			search: 'SO-001',
			payment_method: 'bank',
			date_from: '2026-04-01',
			date_to: '2026-04-30',
			page: 2,
			page_size: 20,
		});
	});

	test('maps payable filters to supplier fields', () => {
		const query = buildPaymentRecordQuery(
			'payable',
			{ partnerIds: ['9'], search: 'PO-001' },
			{ page: 1, pageSize: 20 }
		);

		expect(query).toEqual({
			supplier_id: '9',
			search: 'PO-001',
			page: 1,
			page_size: 20,
		});
	});

	test('joins multiple partner ids into one comma-separated filter', () => {
		const query = buildPaymentRecordQuery(
			'receivable',
			{ partnerIds: ['1', '2', '3'] },
			{ page: 1, pageSize: 20 }
		);

		expect(query).toEqual({
			customer_id: '1,2,3',
			page: 1,
			page_size: 20,
		});
	});

	test('omits the partner filter when no ids are selected', () => {
		const query = buildPaymentRecordQuery(
			'receivable',
			{ partnerIds: [] },
			{ page: 1, pageSize: 20 }
		);

		expect(query).toEqual({ page: 1, page_size: 20 });
	});

	test('maps onlyUnallocated to has_unallocated', () => {
		const query = buildPaymentRecordQuery(
			'receivable',
			{ onlyUnallocated: true },
			{ page: 1, pageSize: 20 }
		);

		expect(query).toEqual({ has_unallocated: 1, page: 1, page_size: 20 });
	});
});

describe('getPaymentAmountError', () => {
	test('allows refunds on both sides while rejecting zero and non-finite values', () => {
		expect(getPaymentAmountError('receivable', -20)).toBeNull();
		expect(getPaymentAmountError('payable', -20)).toBeNull();
		expect(getPaymentAmountError('receivable', 0)).toBe('收款金额不能为 0');
		expect(getPaymentAmountError('payable', 0)).toBe('付款金额不能为 0');
		expect(getPaymentAmountError('payable', Number.NaN)).toBe('请输入有效的付款金额');
	});
});

describe('getAllocationTotalError', () => {
	test('caps allocations at the payment amount by absolute value', () => {
		expect(getAllocationTotalError(100, 100)).toBeNull();
		expect(getAllocationTotalError(-100, -100)).toBeNull();
		expect(getAllocationTotalError(100, 120)).toBe('分摊总额不能超过单据金额');
		expect(getAllocationTotalError(-100, -120)).toBe('分摊总额不能超过单据金额');
	});

	test('ignores floating point noise when comparing cents', () => {
		expect(getAllocationTotalError(0.3, 0.1 + 0.2)).toBeNull();
		expect(getAllocationTotalError(0.3, 0.31)).toBe('分摊总额不能超过单据金额');
	});
});
