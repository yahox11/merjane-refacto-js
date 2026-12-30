import {
	describe, it, expect, beforeEach,
	afterEach,
} from 'vitest';
import {type FastifyInstance} from 'fastify';
import supertest from 'supertest';
import {type DeepMockProxy, mockDeep} from 'vitest-mock-extended';
import {asValue} from 'awilix';
import {type INotificationService} from '@/services/notifications.port.js';
import {
	type ProductInsert,
	products,
	orders,
	ordersToProducts,
} from '@/db/schema.js';
import {type Database} from '@/db/type.js';
import {buildFastify} from '@/fastify.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

type ExpectedNotifications = {
	delay?: [leadTime: number, productName: string];
	outOfStock?: [productName: string];
	expiration?: [productName: string, expiryDate: Date];
};

type BusinessCase = {
	title: string;
	product: ProductInsert;
	expectedAvailable: number;
	expectedNotifications: ExpectedNotifications;
};

describe('POST /orders/:orderId/processOrder', () => {
	let fastify: FastifyInstance;
	let database: Database;
	let notificationServiceMock: DeepMockProxy<INotificationService>;

	beforeEach(async () => {
		notificationServiceMock = mockDeep<INotificationService>();

		fastify = await buildFastify();
		fastify.diContainer.register({
			ns: asValue(notificationServiceMock as INotificationService),
		});
		await fastify.ready();
		database = fastify.database;
	});
	afterEach(async () => {
		await fastify.close();
	});

	const inFiveDays = daysFromNow(5);
	const twoDaysAgo = daysFromNow(-2);
	const inSeason = {seasonStartDate: daysFromNow(-2), seasonEndDate: daysFromNow(58)};
	const beforeSeason = {seasonStartDate: daysFromNow(180), seasonEndDate: daysFromNow(240)};
	const afterSeason = {seasonStartDate: daysFromNow(-60), seasonEndDate: daysFromNow(-2)};

	const businessCases: BusinessCase[] = [
		{
			title: 'NORMAL in stock: sells one unit',
			product: {
				type: 'NORMAL', name: 'USB Cable', available: 30, leadTime: 15,
			},
			expectedAvailable: 29,
			expectedNotifications: {},
		},
		{
			title: 'NORMAL out of stock: announces the delay',
			product: {
				type: 'NORMAL', name: 'USB Dongle', available: 0, leadTime: 10,
			},
			expectedAvailable: 0,
			expectedNotifications: {delay: [10, 'USB Dongle']},
		},
		{
			title: 'NORMAL out of stock without lead time: announces nothing',
			product: {
				type: 'NORMAL', name: 'USB Hub', available: 0, leadTime: 0,
			},
			expectedAvailable: 0,
			expectedNotifications: {},
		},
		{
			title: 'SEASONAL in season and in stock: sells one unit',
			product: {
				type: 'SEASONAL', name: 'Watermelon', available: 30, leadTime: 15, ...inSeason,
			},
			expectedAvailable: 29,
			expectedNotifications: {},
		},
		{
			title: 'SEASONAL out of stock, restocked before the season ends: announces the delay',
			product: {
				type: 'SEASONAL', name: 'Watermelon', available: 0, leadTime: 15, ...inSeason,
			},
			expectedAvailable: 0,
			expectedNotifications: {delay: [15, 'Watermelon']},
		},
		{
			title: 'SEASONAL out of stock, restocked after the season ends: announces the unavailability',
			product: {
				type: 'SEASONAL', name: 'Watermelon', available: 0, leadTime: 90, ...inSeason,
			},
			expectedAvailable: 0,
			expectedNotifications: {outOfStock: ['Watermelon']},
		},
		{
			title: 'SEASONAL before its season: announces the unavailability and keeps the stock',
			product: {
				type: 'SEASONAL', name: 'Grapes', available: 30, leadTime: 15, ...beforeSeason,
			},
			expectedAvailable: 30,
			expectedNotifications: {outOfStock: ['Grapes']},
		},
		{
			title: 'SEASONAL after its season: announces the unavailability and clears the stock',
			product: {
				type: 'SEASONAL', name: 'Grapes', available: 30, leadTime: 15, ...afterSeason,
			},
			expectedAvailable: 0,
			expectedNotifications: {outOfStock: ['Grapes']},
		},
		{
			title: 'EXPIRABLE in stock and not expired: sells one unit',
			product: {
				type: 'EXPIRABLE', name: 'Butter', available: 30, leadTime: 15, expiryDate: inFiveDays,
			},
			expectedAvailable: 29,
			expectedNotifications: {},
		},
		{
			title: 'EXPIRABLE expired: announces the expiration and clears the stock',
			product: {
				type: 'EXPIRABLE', name: 'Milk', available: 6, leadTime: 90, expiryDate: twoDaysAgo,
			},
			expectedAvailable: 0,
			expectedNotifications: {expiration: ['Milk', twoDaysAgo]},
		},
		{
			title: 'EXPIRABLE out of stock but not expired: announces the expiration (existing behaviour)',
			product: {
				type: 'EXPIRABLE', name: 'Butter', available: 0, leadTime: 15, expiryDate: inFiveDays,
			},
			expectedAvailable: 0,
			expectedNotifications: {expiration: ['Butter', inFiveDays]},
		},
		{
			title: 'unknown type: leaves the product untouched',
			product: {
				type: 'UNKNOWN', name: 'Mystery', available: 30, leadTime: 15,
			},
			expectedAvailable: 30,
			expectedNotifications: {},
		},
	];

	it.each(businessCases)('$title', async ({product, expectedAvailable, expectedNotifications}) => {
		const orderId = createOrder([product]);

		await processOrder(orderId).expect(200, {orderId});

		const [savedProduct] = await database.select().from(products);
		expect(savedProduct).toMatchObject({...product, available: expectedAvailable});
		expectNotifications(expectedNotifications);
	});

	it('processes every product of the order, and only those', async () => {
		const cable = {
			type: 'NORMAL', name: 'USB Cable', available: 30, leadTime: 15,
		};
		const butter = {
			type: 'EXPIRABLE', name: 'Butter', available: 10, leadTime: 15, expiryDate: inFiveDays,
		};
		const otherOrderProduct = {...cable, name: 'HDMI Cable'};
		const orderId = createOrder([cable, butter]);
		createOrder([otherOrderProduct]);

		await processOrder(orderId).expect(200, {orderId}).expect('Content-Type', /application\/json/);

		expect(await availableByName()).toEqual({'USB Cable': 29, Butter: 9, 'HDMI Cable': 30});
	});

	it('accepts an order without products', async () => {
		const orderId = createOrder([]);

		await processOrder(orderId).expect(200, {orderId});
	});

	it('responds 500 when the order does not exist (existing behaviour)', async () => {
		await processOrder(404).expect(500);
	});

	it('responds 400 when the order id is not a number', async () => {
		await processOrder('abc').expect(400);
	});

	function daysFromNow(days: number): Date {
		return new Date(Date.now() + (days * DAY_IN_MS));
	}

	function processOrder(orderId: number | string) {
		return supertest(fastify.server).post(`/orders/${orderId}/processOrder`);
	}

	function createOrder(orderProducts: ProductInsert[]): number {
		return database.transaction(tx => {
			const {orderId} = tx.insert(orders).values([{}]).returning({orderId: orders.id}).get();
			for (const product of orderProducts) {
				const {productId} = tx.insert(products).values(product).returning({productId: products.id}).get();
				tx.insert(ordersToProducts).values({orderId, productId}).run();
			}

			return orderId;
		});
	}

	async function availableByName(): Promise<Record<string, number>> {
		const savedProducts = await database.select().from(products);
		return Object.fromEntries(savedProducts.map(({name, available}) => [name, available]));
	}

	function expectNotifications({delay, outOfStock, expiration}: ExpectedNotifications) {
		expect(notificationServiceMock.sendDelayNotification.mock.calls).toEqual(delay ? [delay] : []);
		expect(notificationServiceMock.sendOutOfStockNotification.mock.calls).toEqual(outOfStock ? [outOfStock] : []);
		expect(notificationServiceMock.sendExpirationNotification.mock.calls).toEqual(expiration ? [expiration] : []);
	}
});
