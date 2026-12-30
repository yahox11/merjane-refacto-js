import {
	describe, it, expect, beforeEach,
	afterEach, vi,
} from 'vitest';
import {mockDeep, type DeepMockProxy} from 'vitest-mock-extended';
import {type INotificationService} from '../notifications.port.js';
import {ProductService} from './product.service.js';
import {type Product} from '@/db/schema.js';
import {type ProductRepository} from '@/repositories/product.repository.js';

const NOW = new Date('2024-06-15T12:00:00.000Z');
const DAY_IN_MS = 24 * 60 * 60 * 1000;

type ExpectedNotifications = {
	delay?: Array<[leadTime: number, productName: string]>;
	outOfStock?: Array<[productName: string]>;
	expiration?: Array<[productName: string, expiryDate: Date]>;
};

describe('ProductService', () => {
	let notificationService: DeepMockProxy<INotificationService>;
	let productRepository: DeepMockProxy<ProductRepository>;
	let productService: ProductService;

	beforeEach(() => {
		vi.useFakeTimers({now: NOW});
		notificationService = mockDeep<INotificationService>();
		productRepository = mockDeep<ProductRepository>();
		productService = new ProductService({ns: notificationService, productRepository});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe('NORMAL', () => {
		it('sells the last unit', async () => {
			await productService.processOrderedProduct(buildProduct({type: 'NORMAL', available: 1}));

			expectStockUpdatedTo(0);
			expectOnlyNotifications({});
		});

		it('announces the delay when out of stock', async () => {
			await productService.processOrderedProduct(buildProduct({type: 'NORMAL', available: 0, leadTime: 15}));

			expectStockUnchanged();
			expectOnlyNotifications({delay: [[15, 'Product']]});
		});

		it('announces nothing when out of stock without lead time', async () => {
			await productService.processOrderedProduct(buildProduct({type: 'NORMAL', available: 0, leadTime: 0}));

			expectStockUnchanged();
			expectOnlyNotifications({});
		});
	});

	describe('SEASONAL', () => {
		const season = {type: 'SEASONAL', seasonStartDate: daysFromNow(-10), seasonEndDate: daysFromNow(10)};

		it('sells one unit in season', async () => {
			await productService.processOrderedProduct(buildProduct({...season, available: 5}));

			expectStockUpdatedTo(4);
			expectOnlyNotifications({});
		});

		it('announces the delay when the restock lands exactly at the end of the season', async () => {
			await productService.processOrderedProduct(buildProduct({...season, available: 0, leadTime: 10}));

			expectStockUnchanged();
			expectOnlyNotifications({delay: [[10, 'Product']]});
		});

		it('announces the unavailability when the restock lands after the season', async () => {
			await productService.processOrderedProduct(buildProduct({...season, available: 0, leadTime: 11}));

			expectStockUpdatedTo(0);
			expectOnlyNotifications({outOfStock: [['Product']]});
		});

		it('keeps the stock when the season has not started', async () => {
			await productService.processOrderedProduct(buildProduct({...season, seasonStartDate: daysFromNow(1), available: 5}));

			expectStockUnchanged();
			expectOnlyNotifications({outOfStock: [['Product']]});
		});

		it('clears the stock when the season has not started and the restock lands after it', async () => {
			await productService.processOrderedProduct(buildProduct({
				...season, seasonStartDate: daysFromNow(1), available: 5, leadTime: 11,
			}));

			expectStockUpdatedTo(0);
			expectOnlyNotifications({outOfStock: [['Product']]});
		});

		it('does not sell at the exact start of the season', async () => {
			await productService.processOrderedProduct(buildProduct({...season, seasonStartDate: NOW, available: 5}));

			expectStockUnchanged();
			expectOnlyNotifications({delay: [[1, 'Product']]});
		});
	});

	describe('EXPIRABLE', () => {
		it('sells one unit before the expiry date', async () => {
			await productService.processOrderedProduct(buildProduct({type: 'EXPIRABLE', available: 5, expiryDate: daysFromNow(1)}));

			expectStockUpdatedTo(4);
			expectOnlyNotifications({});
		});

		it('is expired at the exact expiry date', async () => {
			await productService.processOrderedProduct(buildProduct({type: 'EXPIRABLE', available: 5, expiryDate: NOW}));

			expectStockUpdatedTo(0);
			expectOnlyNotifications({expiration: [['Product', NOW]]});
		});
	});

	it('ignores unknown types', async () => {
		await productService.processOrderedProduct(buildProduct({type: 'UNKNOWN'}));

		expectStockUnchanged();
		expectOnlyNotifications({});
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

	function expectStockUpdatedTo(available: number) {
		expect(productRepository.updateAvailable.mock.calls).toEqual([[1, available]]);
	}

	function expectStockUnchanged() {
		expect(productRepository.updateAvailable).not.toHaveBeenCalled();
	}

	function expectOnlyNotifications({delay = [], outOfStock = [], expiration = []}: ExpectedNotifications) {
		expect(notificationService.sendDelayNotification.mock.calls).toEqual(delay);
		expect(notificationService.sendOutOfStockNotification.mock.calls).toEqual(outOfStock);
		expect(notificationService.sendExpirationNotification.mock.calls).toEqual(expiration);
	}
});
