import {
	describe, it, expect, beforeEach,
} from 'vitest';
import {mockDeep, type DeepMockProxy} from 'vitest-mock-extended';
import {type INotificationService} from '../notifications.port.js';
import {ProductService} from './product.service.js';
import {type Product} from '@/db/schema.js';
import {type ProductRepository} from '@/repositories/product.repository.js';

// The rules are tested in product-rules.spec.ts: here we only check that decisions are applied
describe('ProductService', () => {
	const expiredMilk: Product = {
		id: 1,
		leadTime: 15,
		available: 6,
		type: 'EXPIRABLE',
		name: 'Milk',
		expiryDate: new Date('2020-01-01'),
		seasonStartDate: null,
		seasonEndDate: null,
	};

	let notificationService: DeepMockProxy<INotificationService>;
	let productRepository: DeepMockProxy<ProductRepository>;
	let productService: ProductService;

	beforeEach(() => {
		notificationService = mockDeep<INotificationService>();
		productRepository = mockDeep<ProductRepository>();
		productService = new ProductService({ns: notificationService, productRepository});
	});

	it('sends the notification, then saves the stock', async () => {
		await productService.processOrderedProduct(expiredMilk);

		expect(notificationService.sendExpirationNotification.mock.calls).toEqual([['Milk', expiredMilk.expiryDate]]);
		expect(productRepository.updateAvailable.mock.calls).toEqual([[1, 0]]);
		const [notifiedAt] = notificationService.sendExpirationNotification.mock.invocationCallOrder;
		const [savedAt] = productRepository.updateAvailable.mock.invocationCallOrder;
		expect(notifiedAt).toBeLessThan(savedAt!);
	});

	it('does not save when the stock does not change', async () => {
		await productService.processOrderedProduct({...expiredMilk, type: 'NORMAL', available: 0});

		expect(notificationService.sendDelayNotification.mock.calls).toEqual([[15, 'Milk']]);
		expect(productRepository.updateAvailable).not.toHaveBeenCalled();
	});
});
