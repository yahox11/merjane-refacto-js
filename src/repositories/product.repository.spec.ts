import {
	describe, it, expect, beforeEach,
	afterEach,
} from 'vitest';
import {createDatabaseMock, cleanUp} from '../utils/test-utils/database-tools.ts.js';
import {ProductRepository} from './product.repository.js';
import {products} from '@/db/schema.js';
import {type Database} from '@/db/type.js';

describe('ProductRepository', () => {
	let database: Database;
	let databaseName: string;
	let closeDatabase: () => void;

	beforeEach(async () => {
		({databaseMock: database, databaseName, close: closeDatabase} = await createDatabaseMock());
	});

	afterEach(async () => {
		closeDatabase();
		await cleanUp(databaseName);
	});

	it('updates the stock of the given product only', async () => {
		const cable = {
			id: 1, type: 'NORMAL', name: 'Cable', available: 5, leadTime: 15,
		};
		const dongle = {...cable, id: 2, name: 'Dongle'};
		await database.insert(products).values([cable, dongle]);

		await new ProductRepository({db: database}).updateAvailable(cable.id, 4);

		expect(await database.select().from(products)).toMatchObject([{...cable, available: 4}, dongle]);
	});
});
