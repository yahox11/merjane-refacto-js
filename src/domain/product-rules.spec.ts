import {describe, it, expect} from 'vitest';
import {decide} from './product-rules.js';
import {type Product} from '@/db/schema.js';

const NOW = new Date('2024-06-15T12:00:00.000Z');
const DAY_IN_MS = 24 * 60 * 60 * 1000;

describe('decide', () => {
	describe('NORMAL', () => {
		it('sells the last unit', () => {
			expect(decide(buildProduct({available: 1}), NOW)).toEqual({available: 0});
		});

		it('announces the delay when out of stock', () => {
			expect(decide(buildProduct({available: 0, leadTime: 15}), NOW))
				.toEqual({available: 0, notification: {kind: 'DELAY', leadTime: 15}});
		});

		it('announces nothing when out of stock without lead time', () => {
			expect(decide(buildProduct({available: 0, leadTime: 0}), NOW)).toEqual({available: 0});
		});
	});

	describe('SEASONAL', () => {
		const season = {type: 'SEASONAL', seasonStartDate: daysFromNow(-10), seasonEndDate: daysFromNow(10)};
		const upcomingSeason = {...season, seasonStartDate: daysFromNow(1)};

		it('sells one unit in season', () => {
			expect(decide(buildProduct({...season, available: 5}), NOW)).toEqual({available: 4});
		});

		it('announces the delay when the restock lands exactly at the end of the season', () => {
			expect(decide(buildProduct({...season, available: 0, leadTime: 10}), NOW))
				.toEqual({available: 0, notification: {kind: 'DELAY', leadTime: 10}});
		});

		it('is unavailable when the restock lands after the season', () => {
			expect(decide(buildProduct({...season, available: 0, leadTime: 11}), NOW))
				.toEqual({available: 0, notification: {kind: 'OUT_OF_STOCK'}});
		});

		it('is unavailable but keeps its stock before the season', () => {
			expect(decide(buildProduct({...upcomingSeason, available: 5}), NOW))
				.toEqual({available: 5, notification: {kind: 'OUT_OF_STOCK'}});
		});

		it('loses its stock before the season when the restock lands after it', () => {
			expect(decide(buildProduct({...upcomingSeason, available: 5, leadTime: 11}), NOW))
				.toEqual({available: 0, notification: {kind: 'OUT_OF_STOCK'}});
		});

		it('is not sold at the exact start of the season', () => {
			expect(decide(buildProduct({...season, seasonStartDate: NOW, available: 5}), NOW))
				.toEqual({available: 5, notification: {kind: 'DELAY', leadTime: 1}});
		});

		it('is not sold at the exact end of the season', () => {
			expect(decide(buildProduct({...season, seasonEndDate: NOW, available: 5}), NOW))
				.toEqual({available: 0, notification: {kind: 'OUT_OF_STOCK'}});
		});
	});

	describe('EXPIRABLE', () => {
		it('sells one unit before the expiry date', () => {
			expect(decide(buildProduct({type: 'EXPIRABLE', available: 5, expiryDate: daysFromNow(1)}), NOW))
				.toEqual({available: 4});
		});

		it('is expired at the exact expiry date', () => {
			expect(decide(buildProduct({type: 'EXPIRABLE', available: 5, expiryDate: NOW}), NOW))
				.toEqual({available: 0, notification: {kind: 'EXPIRED', expiryDate: NOW}});
		});

		it('announces the expiration when out of stock but not expired (existing behaviour)', () => {
			const expiryDate = daysFromNow(1);
			expect(decide(buildProduct({type: 'EXPIRABLE', available: 0, expiryDate}), NOW))
				.toEqual({available: 0, notification: {kind: 'EXPIRED', expiryDate}});
		});
	});

	it('ignores unknown types', () => {
		expect(decide(buildProduct({type: 'UNKNOWN', available: 5}), NOW)).toEqual({available: 5});
	});

	function daysFromNow(days: number): Date {
		return new Date(NOW.getTime() + (days * DAY_IN_MS));
	}

	function buildProduct(overrides: Partial<Product>): Product {
		return {
			id: 1,
			leadTime: 1,
			available: 1,
			type: 'NORMAL',
			name: 'Product',
			expiryDate: null,
			seasonStartDate: null,
			seasonEndDate: null,
			...overrides,
		};
	}
});
