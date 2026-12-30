import {type Cradle} from '@fastify/awilix';
import {eq} from 'drizzle-orm';
import {orders, type Order, type Product} from '@/db/schema.js';
import {type Database} from '@/db/type.js';

export type OrderWithProducts = Order & {products: Product[]};

export class OrderRepository {
	private readonly db: Database;

	public constructor({db}: Pick<Cradle, 'db'>) {
		this.db = db;
	}

	public async findWithProducts(orderId: number): Promise<OrderWithProducts | undefined> {
		const order = await this.db.query.orders.findFirst({
			where: eq(orders.id, orderId),
			with: {
				products: {
					columns: {},
					with: {
						product: true,
					},
				},
			},
		});

		return order && {...order, products: order.products.map(({product}) => product)};
	}
}
