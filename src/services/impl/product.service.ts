import {type Cradle} from '@fastify/awilix';
import {type INotificationService} from '../notifications.port.js';
import {type Product} from '@/db/schema.js';
import {decide, type ProductNotification} from '@/domain/product-rules.js';
import {type ProductRepository} from '@/repositories/product.repository.js';

export class ProductService {
	private readonly notificationService: INotificationService;
	private readonly productRepository: ProductRepository;

	public constructor({ns, productRepository}: Pick<Cradle, 'ns' | 'productRepository'>) {
		this.notificationService = ns;
		this.productRepository = productRepository;
	}

	public async processOrderedProduct(product: Product): Promise<void> {
		const {available, notification} = decide(product, new Date());

		// Notify before saving, as the original code did
		if (notification) {
			this.notify(product.name, notification);
		}

		if (available !== product.available) {
			await this.productRepository.updateAvailable(product.id, available);
		}
	}

	private notify(productName: string, notification: ProductNotification): void {
		switch (notification.kind) {
			case 'DELAY': {
				this.notificationService.sendDelayNotification(notification.leadTime, productName);
				break;
			}

			case 'OUT_OF_STOCK': {
				this.notificationService.sendOutOfStockNotification(productName);
				break;
			}

			case 'EXPIRED': {
				this.notificationService.sendExpirationNotification(productName, notification.expiryDate);
				break;
			}
		}
	}
}
