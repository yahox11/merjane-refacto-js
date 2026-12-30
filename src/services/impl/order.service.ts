import {type Cradle} from '@fastify/awilix';
import {type ProductService} from './product.service.js';
import {type OrderRepository} from '@/repositories/order.repository.js';

export class OrderService {
	private readonly orderRepository: OrderRepository;
	private readonly productService: ProductService;

	public constructor({orderRepository, productService}: Pick<Cradle, 'orderRepository' | 'productService'>) {
		this.orderRepository = orderRepository;
		this.productService = productService;
	}

	public async processOrder(orderId: number): Promise<void> {
		const order = await this.orderRepository.findWithProducts(orderId);
		if (!order) {
			throw new Error(`Order ${orderId} not found`);
		}

		for (const product of order.products) {
			// Products are processed one by one to keep notifications in order
			await this.productService.processOrderedProduct(product); // eslint-disable-line no-await-in-loop
		}
	}
}
